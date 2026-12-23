/**
 * Offline fallbacks for the insights screens. When the backend is asleep or in
 * memory mode, the same shared engine runs in the browser over the demo data.
 */
import type { Invoice, Product, PurchaseOrder, Retailer } from '../context/DistributorContext';
import type { ApiPurchaseOrder, ApiReceivables, ApiReorderLine, ApiSkuForecast } from './api';
import {
  buildClearanceOffers,
  buildReceivablesReport,
  buildReminderMessage,
  buildUpiLink,
  forecastSku,
  StockBatchInput,
  suggestReorder,
} from './insights.engine';

const DAY = 86_400_000;
export const DEMO_DISTRIBUTOR = 'Shree Ganesh Distributors';
export const DEMO_UPI_VPA = 'demo-distributor@example';

function isoDaysFromNow(days: number): string {
  return new Date(Date.now() + days * DAY).toISOString().slice(0, 10);
}

/** Two batches per SKU with a deliberate mix of fresh, aging and near-expiry stock. */
const BATCH_PROFILES: { ageDays: number; shelfLifeDays: number; share: number }[][] = [
  [{ ageDays: 72, shelfLifeDays: 300, share: 0.6 }, { ageDays: 8, shelfLifeDays: 360, share: 0.4 }],
  [{ ageDays: 40, shelfLifeDays: 365, share: 0.7 }, { ageDays: 3, shelfLifeDays: 365, share: 0.3 }],
  [{ ageDays: 21, shelfLifeDays: 45, share: 0.5 }, { ageDays: 2, shelfLifeDays: 540, share: 0.5 }],
  [{ ageDays: 110, shelfLifeDays: 400, share: 0.8 }, { ageDays: 12, shelfLifeDays: 400, share: 0.2 }],
];

export function demoBatches(products: Product[]): StockBatchInput[] {
  const batches: StockBatchInput[] = [];
  products.forEach((p, idx) => {
    const profile = BATCH_PROFILES[idx % BATCH_PROFILES.length];
    let remaining = p.onHand;
    profile.forEach((b, j) => {
      const qty = j === profile.length - 1 ? remaining : Math.round(p.onHand * b.share);
      remaining -= qty;
      if (qty <= 0) return;
      batches.push({
        id: `DB-${p.sku}-${j + 1}`,
        sku: p.sku,
        quantity: qty,
        receivedDate: isoDaysFromNow(-b.ageDays),
        expiryDate: isoDaysFromNow(b.shelfLifeDays - b.ageDays),
      });
    });
  });
  return batches;
}

export function demoForecasts(products: Product[]): ApiSkuForecast[] {
  return products.map((p) => ({
    ...forecastSku({ sku: p.sku, events: [], fallbackWeeklyBaseline: Math.max(10, Math.round(p.reorder / 2)) }),
    productName: p.name,
    currentStock: p.onHand,
  }));
}

export function demoReorderPlan(
  products: Product[],
  pos: PurchaseOrder[],
  localPos: ApiPurchaseOrder[]
): { lines: ApiReorderLine[]; drafts: ApiPurchaseOrder[] } {
  const forecasts = demoForecasts(products);
  const lines = products.map((p) => {
    const ctxOnOrder = pos.filter((po) => po.sku === p.sku && po.status !== 'received').reduce((s, po) => s + po.orderedQty, 0);
    const localOpen = localPos.filter((po) => po.sku === p.sku && po.status !== 'verified');
    const onOrder = ctxOnOrder + localOpen.reduce((s, po) => s + po.orderedQty, 0);
    const fc = forecasts.find((f) => f.sku === p.sku);
    const safetyStock = Math.round(p.reorder * 0.25);
    const suggestion = suggestReorder({
      sku: p.sku,
      currentStock: p.onHand,
      onOrder,
      reorderPoint: p.reorder,
      safetyStock,
      leadTimeDays: 7,
      avgWeeklyForecast: fc?.avgWeeklyForecast ?? 0,
    });
    const draft = localOpen.find((po) => po.status === 'drafted');
    return {
      ...suggestion,
      productName: p.name,
      manufacturerId: p.manufacturer,
      manufacturerName: p.manufacturer,
      currentStock: p.onHand,
      onOrder,
      reorderPoint: p.reorder,
      safetyStock,
      leadTimeDays: 7,
      avgWeeklyForecast: fc?.avgWeeklyForecast ?? 0,
      forecastSource: 'synthetic-demo' as const,
      openDraftPoId: draft ? draft.id : null,
    };
  });
  lines.sort((a, b) => Number(b.needsReorder) - Number(a.needsReorder) || a.sku.localeCompare(b.sku));
  return { lines, drafts: localPos.filter((po) => po.status === 'drafted') };
}

export function demoClearance(products: Product[]) {
  const result = buildClearanceOffers(
    products.map((p) => ({ sku: p.sku, unitPrice: p.price })),
    demoBatches(products)
  );
  return {
    offers: result.offers.map((o) => ({ ...o, productName: products.find((p) => p.sku === o.sku)?.name || o.sku })),
    batches: result.batches,
  };
}

function parseLooseDate(value: string): string {
  const t = new Date(value).getTime();
  return Number.isFinite(t) ? new Date(t).toISOString().slice(0, 10) : isoDaysFromNow(15);
}

/**
 * Demo receivables: open invoices from this session plus an opening balance for
 * every credit retailer, aged so each bucket has something in it.
 */
export function demoReceivables(retailers: Retailer[], invoices: Invoice[]): ApiReceivables {
  const openingAges = [-5, 12, 38, 75, 104];
  // What a credit shop owes already contains its bills below, so they are taken out of its opening balance.
  const billed = (r: Retailer) => (r.mode === 'credit' ? invoices.filter((i) => i.retailerId === r.id && i.status !== 'paid').reduce((t, i) => t + i.amount, 0) : 0);
  const opening = retailers
    .map((r) => ({ ...r, outstanding: r.outstanding - billed(r) }))
    .filter((r) => r.outstanding > 0)
    .map((r, i) => ({
      id: `OB-${r.id}`,
      retailerId: r.id,
      retailerName: r.name,
      amount: r.outstanding,
      status: 'pending',
      dueDate: isoDaysFromNow(-openingAges[i % openingAges.length]),
    }));
  const session = invoices.map((inv) => ({
    id: inv.id,
    retailerId: inv.retailerId,
    retailerName: retailers.find((r) => r.id === inv.retailerId)?.name || inv.retailerId,
    amount: inv.amount,
    status: inv.status === 'paid' ? 'paid' : 'pending',
    dueDate: parseLooseDate(inv.dueDate),
  }));
  const report = buildReceivablesReport([...opening, ...session]);
  return {
    ...report,
    upiDemo: true,
    invoices: report.invoices.map((inv) => {
      const upiLink = buildUpiLink({ payeeVpa: DEMO_UPI_VPA, payeeName: DEMO_DISTRIBUTOR, amount: inv.amount, invoiceId: inv.id });
      return {
        ...inv,
        upiLink,
        reminderPreview: inv.reminderTier === 'none' ? null : buildReminderMessage(inv, DEMO_DISTRIBUTOR, upiLink),
      };
    }),
  };
}
