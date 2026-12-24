/** Sample stock batches and open bills for the clearance and payment reminder tools. */
import type { Invoice, Product, Retailer } from '../context/DistributorContext';
import { buildClearanceOffers, buildReceivablesReport, buildReminderMessage, buildUpiLink, StockBatchInput } from './insights.engine';

const DAY = 86_400_000;
const DEMO_DISTRIBUTOR = 'Shree Ganesh Distributors';
const DEMO_UPI_VPA = 'demo-distributor@example';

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

function demoBatches(products: Product[]): StockBatchInput[] {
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
export function demoReceivables(retailers: Retailer[], invoices: Invoice[]) {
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
