import { Account, formatInr, invoicePaid, istDate, stockOf, WsData } from '../engines/workspace.engine';
import { lowStockProducts, pendingDues, staffWorkload } from '../mcp/tools';
import type { ForecastInput, ForecastReport } from '../ml/forecast';
import { compute } from '../ml/pool';
import type { RiskInput, RiskReport } from '../ml/risk';
import type { VrpPlan } from '../optim/vrp';
import { ConflictError, NotFoundError, ValidationError } from '../repositories/errors';

/* ------------------------------- Forecast ------------------------------- */

export function forecastInput(data: WsData, today: string): ForecastInput {
  const lead = new Map(data.manufacturers.map((m) => [m.id, m.leadDays]));
  const onOrder = new Map<string, number>();
  for (const po of data.purchaseOrders) {
    if (po.status === 'received' || po.status === 'cancelled') continue;
    for (const i of po.items) onOrder.set(i.productId, (onOrder.get(i.productId) || 0) + i.qty);
  }
  // Orders not yet approved have already spoken for stock.
  const promised = new Map<string, number>();
  for (const o of data.orders) if (o.status === 'placed') for (const i of o.items) promised.set(i.productId, (promised.get(i.productId) || 0) + i.qty);
  return {
    today,
    products: data.products.filter((p) => p.active).map((p) => ({ id: p.id, stock: Math.max(0, stockOf(data, p.id) - (promised.get(p.id) || 0)), onOrder: onOrder.get(p.id) || 0, leadDays: (p.manufacturerId && lead.get(p.manufacturerId)) || 7, reorderLevel: p.reorderLevel })),
    sales: data.orders.filter((o) => o.status !== 'cancelled').flatMap((o) => o.items.map((i) => ({ productId: i.productId, date: istDate(o.createdAt), qty: i.qty }))),
  };
}
export const forecastFor = (data: WsData, nowIso: string): Promise<ForecastReport> => compute('forecast', forecastInput(data, istDate(nowIso)));

/* --------------------------------- Risk --------------------------------- */

export function riskInput(data: WsData, today: string): RiskInput {
  const name = new Map(data.products.map((p) => [p.id, p.name]));
  const cost = new Map(data.products.map((p) => [p.id, p.costPrice]));
  const shop = new Map(data.retailers.map((r) => [r.id, r.shopName]));
  const paidUp = new Map<string, { paid: number; settledOn: string | null }>();
  const amountOf = new Map(data.invoices.map((i) => [i.id, i.amount]));
  for (const p of [...data.payments].sort((a, b) => a.date.localeCompare(b.date))) {
    for (const a of p.allocations) {
      const cur = paidUp.get(a.invoiceId) || { paid: 0, settledOn: null };
      cur.paid += a.amount;
      if (!cur.settledOn && cur.paid >= (amountOf.get(a.invoiceId) ?? Infinity)) cur.settledOn = p.date;
      paidUp.set(a.invoiceId, cur);
    }
  }
  return {
    today,
    shops: data.retailers.map((r) => ({ id: r.id, name: r.shopName, creditLimit: r.creditLimit })),
    orders: data.orders.map((o) => ({ id: o.id, number: o.number, shopId: o.retailerId, date: istDate(o.createdAt), total: o.total, units: o.items.reduce((t, i) => t + i.qty, 0), lines: o.items.map((i) => ({ product: name.get(i.productId) || 'item', qty: i.qty })), status: o.status })),
    // Sales, transfers, receipts and cancellations explain themselves; only manual changes are of interest.
    adjustments: data.stockMoves.filter((m) => m.delta < 0 && !/^(Order|Transfer|Cancelled|Received) /.test(m.reason)).map((m) => ({ id: m.id, at: m.at, by: m.by, product: name.get(m.productId) || 'item', delta: m.delta, value: -m.delta * (cost.get(m.productId) || 0), reason: m.reason })),
    cash: data.payments.filter((p) => p.status === 'with_staff').map((p) => ({ by: p.collectedByName, shop: shop.get(p.retailerId) || '', amount: p.amount, date: p.date })),
    bills: data.invoices.map((i) => ({ id: i.id, number: i.number, shopId: i.retailerId, date: i.date, dueDate: i.dueDate, amount: i.amount, outstanding: Math.max(0, i.amount - invoicePaid(data, i.id)), settledOn: paidUp.get(i.id)?.settledOn ?? null })),
  };
}
export const riskFor = (data: WsData, nowIso: string): Promise<RiskReport> => compute('risk', riskInput(data, istDate(nowIso)));

/* -------------------------------- Routes -------------------------------- */

export interface RoutePlan extends Omit<VrpPlan, 'routes'> {
  depot: { name: string; lat: number; lng: number };
  routes: { staffId: string; staffName: string; km: number; units: number; stops: { orderId: string; number: string; shopName: string; area: string; lat: number; lng: number; units: number }[] }[];
  missingLocation: { retailerId: string; shopName: string }[];
}

export async function planDeliveries(data: WsData, input: Record<string, unknown>): Promise<RoutePlan> {
  const strings = (v: unknown) => (Array.isArray(v) ? [...new Set(v.map(String))] : []);
  const w = data.warehouses.find((x) => x.id === input.warehouseId);
  if (!w) throw new NotFoundError('Choose the godown the vans leave from');
  if (w.lat == null || w.lng == null) throw new ValidationError(`Set the map location of ${w.name} first (Products & godowns)`);
  const staff = strings(input.staffIds).map((id) => data.accounts.find((a) => a.id === id && a.role === 'staff' && a.active && a.staffCategory === 'delivery'));
  if (!staff.length || staff.some((s) => !s)) throw new ValidationError('Choose at least one delivery agent');
  const ids = strings(input.orderIds);
  if (!ids.length) throw new ValidationError('Choose the orders to deliver');
  if (ids.length > 150) throw new ValidationError('Plan up to 150 stops at a time');
  const capacity = Number(input.capacity) || 0;
  if (!Number.isInteger(capacity) || capacity < 0) throw new ValidationError('Van capacity must be a whole number of units');
  const missing = new Map<string, string>();
  const stops = ids.flatMap((id) => {
    const o = data.orders.find((x) => x.id === id);
    if (!o) throw new NotFoundError('Order not found');
    if (o.status !== 'approved' && o.status !== 'out_for_delivery') throw new ConflictError(`${o.number} is not ready for delivery`);
    const r = data.retailers.find((x) => x.id === o.retailerId);
    if (!r || r.lat == null || r.lng == null) {
      if (r) missing.set(r.id, r.shopName);
      return [];
    }
    return [{ orderId: o.id, number: o.number, shopName: r.shopName, area: r.area, lat: r.lat, lng: r.lng, units: o.items.reduce((t, i) => t + i.qty, 0) }];
  });
  const plan = await compute('routes', { depot: { lat: w.lat, lng: w.lng }, stops: stops.map((s) => ({ id: s.orderId, lat: s.lat, lng: s.lng, units: s.units })), vehicles: staff.length, capacity });
  const byId = new Map(stops.map((s) => [s.orderId, s]));
  return {
    ...plan,
    depot: { name: w.name, lat: w.lat, lng: w.lng },
    unassigned: plan.unassigned.map((id) => byId.get(id)?.number || id),
    missingLocation: [...missing].map(([retailerId, shopName]) => ({ retailerId, shopName })),
    routes: plan.routes.map((r, i) => ({ staffId: (staff[i] as Account).id, staffName: (staff[i] as Account).name, km: r.km, units: r.units, stops: r.stops.map((id) => byId.get(id)!) })),
  };
}

/* ---------------------------- Direct answers ---------------------------- */

export interface Answer {
  answer: string;
  columns?: string[];
  rows?: (string | number)[][];
}

/** Answers the everyday questions from live data, with no language model involved. */
export async function answerDirectly(kind: 'stock' | 'dues' | 'staff' | 'forecast', data: WsData, nowIso: string): Promise<Answer> {
  if (kind === 'stock') {
    const r = lowStockProducts(data, 20);
    return r.count ? { answer: `${r.count} product${r.count > 1 ? 's are' : ' is'} at or below the reorder level.`, columns: ['Product', 'In stock', 'Reorder at'], rows: r.products.map((p) => [p.name, p.stock, p.reorderLevel]) } : { answer: 'Nothing is low on stock right now.' };
  }
  if (kind === 'dues') {
    const r = pendingDues(data, nowIso, { limit: 20 });
    return r.shopsWithDues ? { answer: `${r.shopsWithDues} shop${r.shopsWithDues > 1 ? 's owe' : ' owes'} you ${r.totalOutstanding} in total.`, columns: ['Shop', 'Owes', 'Overdue', 'Days late'], rows: r.shops.map((s) => [s.shop, s.outstanding, formatInr(s.overduePaise), s.maxDaysOverdue]) } : { answer: 'No shop owes you anything right now.' };
  }
  if (kind === 'staff') {
    const r = staffWorkload(data, nowIso);
    const present = r.staff.filter((s) => s.checkedInToday).length;
    return { answer: `${present} of ${r.staff.length} team members have checked in today.`, columns: ['Name', 'Checked in', 'Open tasks', 'Overdue', 'Out for delivery'], rows: r.staff.map((s) => [s.name, s.checkedInToday ? 'Yes' : 'No', s.openTasks, s.overdueTasks, s.ordersOutForDelivery]) };
  }
  const f = await forecastFor(data, nowIso);
  const name = new Map(data.products.map((p) => [p.id, p.name]));
  const need = f.products.filter((p) => p.suggestedQty > 0).sort((a, b) => (a.daysOfCover ?? 999) - (b.daysOfCover ?? 999));
  return need.length ? { answer: `${need.length} product${need.length > 1 ? 's need' : ' needs'} ordering soon, based on expected demand and supplier delivery time.`, columns: ['Product', 'Order', 'Sells per week', 'Days of stock left'], rows: need.slice(0, 20).map((p) => [name.get(p.productId) || '', p.suggestedQty, Math.round(p.dailyDemand * 7), p.daysOfCover ?? '-']) } : { answer: 'You have enough of everything for the coming weeks.' };
}
