/**
 * In-browser books for demo mode. Runs the same accounting engine as the
 * backend (accounts.engine.ts is a byte-for-byte mirror) over sample data that
 * matches the backend seed, so every Accounts screen works without a server.
 * Changes last until the page is reloaded.
 */
import {
  addDays,
  applyMutations,
  BooksCommandName,
  BooksEffect,
  BooksReportName,
  BooksSource,
  BooksState,
  createSeedBooks,
  runCommand,
  runReport,
} from './accounts.engine';

const istToday = () => new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10);

function seedSource(today: string): BooksSource {
  const d = (days: number) => addDays(today, days);
  return {
    today,
    retailers: [
      { id: 'ret_01', name: 'Sri Krishna Stores', city: 'Bengaluru', phone: '+91 98450 12345', paymentMode: 'credit-limit', creditLimit: 8000000 },
      { id: 'ret_02', name: 'New Milan Traders', city: 'Mysuru', phone: '+91 98450 23456', paymentMode: 'prepaid-only', creditLimit: 0 },
      { id: 'ret_03', name: 'Raghav Agencies', city: 'Bengaluru', phone: '+91 98450 34567', paymentMode: 'credit-limit', creditLimit: 5000000 },
      { id: 'ret_04', name: 'Venkatesh Enterprises', city: 'Hubballi', phone: '+91 98450 45678', paymentMode: 'credit-limit', creditLimit: 12000000 },
      { id: 'ret_05', name: 'Annapurna Bazaar', city: 'Belagavi', phone: '+91 98450 56789', paymentMode: 'cash-on-delivery', creditLimit: 0 },
    ],
    products: [
      { sku: 'GC-SOAP-75G', name: 'Cinthol Original Soap 75g (Pack of 4)', category: 'Personal Care', manufacturerId: 'mfg_01', unitPrice: 14000, costPrice: 11200, unitOfMeasure: 'Packs', currentStock: 180 },
      { sku: 'GC-HIT-400ML', name: 'Godrej Kala HIT Mosquito Spray 400ml', category: 'Household', manufacturerId: 'mfg_01', unitPrice: 23000, costPrice: 18400, unitOfMeasure: 'Cans', currentStock: 45 },
      { sku: 'CH-ORSL-200ML', name: 'Cipla ORS Apple Flavor 200ml Liquid', category: 'Health and Wellness', manufacturerId: 'mfg_02', unitPrice: 3500, costPrice: 2650, unitOfMeasure: 'Tetrapacks', currentStock: 320 },
      { sku: 'CH-NICO-4MG', name: 'Nicotex Mint Chewing Gum 4mg (9s)', category: 'Health and Wellness', manufacturerId: 'mfg_02', unitPrice: 11000, costPrice: 8500, unitOfMeasure: 'Strips', currentStock: 125 },
      { sku: 'DB-HONEY-500G', name: 'Dabur 100% Pure Honey 500g Squeeze Bottle', category: 'Packaged Foods', manufacturerId: 'mfg_03', unitPrice: 24500, costPrice: 19600, unitOfMeasure: 'Jars', currentStock: 95 },
    ],
    manufacturers: [
      { id: 'mfg_01', name: 'Godrej Consumer Products Ltd' },
      { id: 'mfg_02', name: 'Cipla Health Ltd' },
      { id: 'mfg_03', name: 'Dabur India Ltd' },
    ],
    orders: [
      { id: 'PO-2214', retailerId: 'ret_01', date: d(-2), status: 'approved', total: 1240000, items: [{ sku: 'GC-SOAP-75G', qty: 80, unitPrice: 14000 }] },
      { id: 'PO-2210', retailerId: 'ret_04', date: d(-12), status: 'delivered', total: 3460000, items: [{ sku: 'GC-HIT-400ML', qty: 140, unitPrice: 23000 }] },
      { id: 'PO-2218', retailerId: 'ret_05', date: d(0), status: 'approved', total: 630000, items: [{ sku: 'CH-ORSL-200ML', qty: 180, unitPrice: 3500 }] },
      { id: 'PO-2216', retailerId: 'ret_03', date: d(0), status: 'held', total: 1960000, items: [{ sku: 'DB-HONEY-500G', qty: 80, unitPrice: 24500 }] },
      { id: 'PO-2200', retailerId: 'ret_03', date: d(-65), status: 'delivered', total: 2150000, items: [] },
      { id: 'PO-2150', retailerId: 'ret_03', date: d(-100), status: 'delivered', total: 2100000, items: [] },
    ],
    invoices: [
      { id: 'INV-8801', orderId: 'PO-2214', retailerId: 'ret_01', amount: 1240000, status: 'pending', date: d(-2), dueDate: d(15) },
      { id: 'INV-8790', orderId: 'PO-2210', retailerId: 'ret_04', amount: 3460000, status: 'pending', date: d(-12), dueDate: d(3) },
      { id: 'INV-8802', orderId: 'PO-2218', retailerId: 'ret_05', amount: 630000, status: 'paid', date: d(0), dueDate: d(0) },
      { id: 'INV-8750', orderId: 'PO-2200', retailerId: 'ret_03', amount: 2150000, status: 'overdue', date: d(-65), dueDate: d(-35) },
      { id: 'INV-8610', orderId: 'PO-2150', retailerId: 'ret_03', amount: 2100000, status: 'bad_debt', date: d(-100), dueDate: d(-70) },
    ],
    goodsReceipts: [{ id: 'gr_1001', poId: 'PO-MFG-901', sku: 'CH-NICO-4MG', manufacturerId: 'mfg_02', qty: 100, status: 'verified', date: d(-1) }],
  };
}

let state: BooksState | null = null;
let source: BooksSource | null = null;
let idSeq = 0;
let owner = '';

function ensure(): { state: BooksState; source: BooksSource } {
  const today = istToday();
  if (!state || !source) {
    state = createSeedBooks(today);
    source = seedSource(today);
  }
  source.today = today;
  return { state, source };
}

function applyEffects(effects: BooksEffect[]): void {
  const src = ensure().source;
  for (const e of effects) {
    if (e.kind === 'invoice.paid') {
      const inv = src.invoices.find((i) => i.id === e.invoiceId);
      if (inv) inv.status = 'paid';
    } else if (e.kind === 'stock.adjust') {
      const p = src.products.find((x) => x.sku === e.sku);
      if (!p) throw new Error(`Product ${e.sku} not found`);
      if (p.currentStock + e.delta < 0) throw new Error(`Insufficient stock for ${e.sku}`);
      p.currentStock += e.delta;
    } else if (e.kind === 'products.upsert') {
      for (const np of e.products) {
        const p = src.products.find((x) => x.sku === np.sku);
        if (p) Object.assign(p, np);
        else src.products.push({ ...np, currentStock: 0 });
      }
    } else if (e.kind === 'retailers.upsert') {
      for (const nr of e.retailers) {
        const r = src.retailers.find((x) => x.id === nr.id);
        if (r) Object.assign(r, nr);
        else src.retailers.push({ ...nr });
      }
    }
  }
}

export const demoBooks = {
  report<T>(name: BooksReportName, params: Record<string, unknown> = {}): T {
    const { state: s, source: src } = ensure();
    return runReport(name, s, src, params) as T;
  },

  command<T>(name: BooksCommandName, body: unknown): { result: T; effects: string[] } {
    const { state: s, source: src } = ensure();
    const res = runCommand(
      name,
      s,
      src,
      { now: new Date().toISOString(), actor: 'demo@channelpro (Distributor)', newId: (p) => `${p}_demo${++idSeq}` },
      body
    );
    applyEffects(res.effects.filter((e) => e.kind !== 'invoice.paid'));
    state = applyMutations(s, res.mutations);
    applyEffects(res.effects.filter((e) => e.kind === 'invoice.paid'));
    return { result: res.result as T, effects: res.effects.map((e) => e.kind) };
  },

  /** Another visit to the demo starts with new books. */
  begin(visit: string): void {
    if (visit === owner) return;
    [owner, state, source] = [visit, null, null];
  },
};
