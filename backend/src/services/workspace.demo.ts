import bcrypt from 'bcryptjs';
import {
  Account,
  addDays,
  applyWsChanges,
  DEMO,
  emptyWsData,
  istDate,
  runWsCommand,
  Tenant,
  WsCommand,
  WsData,
} from '../engines/workspace.engine';
import { rng } from '../ml/math';
import { activeWsStore, WsStore } from '../repositories/workspace.store';

/** The demo company is always this many days old, so its creation date tells which day it was made for. */
const DEMO_AGE = 200;

let seq = 0;
const id = (p: string) => `${p}_demo${String(++seq).padStart(4, '0')}`;

/** Builds the demo by replaying real commands, so the demo always obeys the same rules. */
export function buildDemoWorkspace(nowIso: string): WsData {
  seq = 0;
  const pinHash = bcrypt.hashSync(DEMO.pin, 8);
  const today = istDate(nowIso);
  const now = Date.parse(nowIso);
  const midnight = Date.parse(`${today}T00:00:00+05:30`);
  const at = (daysAgo: number, hour = 11) => {
    const t = Date.parse(`${addDays(today, -daysAgo)}T${String(hour - 5).padStart(2, '0')}:30:00Z`);
    // Nothing may happen later than now, so early in the day this morning's events move to just before now, in the same order.
    return new Date(t <= now ? t : Math.max(midnight + hour * 1000, now - (24 - hour) * 60_000)).toISOString();
  };
  const tenant: Tenant = {
    id: 'tnt_demo',
    code: DEMO.code,
    companyName: 'Shree Ganesh Distributors',
    ownerName: 'Ganesh Rao',
    phone: '9876500000',
    city: 'Bengaluru',
    state: 'Karnataka',
    gstin: '29AAKFS1234M1ZT',
    plan: 'growth',
    status: 'trial',
    trialEndsAt: addDays(today, 3650),
    isDemo: false, // switched on after seeding; seeding itself uses commands the demo locks
    createdAt: at(DEMO_AGE),
  };
  const owner: Account = {
    id: 'acc_demo_owner',
    tenantId: tenant.id,
    role: 'owner',
    name: 'Ganesh Rao',
    email: DEMO.ownerEmail,
    phone: '9876500000',
    secretHash: bcrypt.hashSync(DEMO.ownerPassword, 8),
    staffCategory: null,
    refId: null,
    active: true,
    createdAt: at(DEMO_AGE),
  };
  let data = emptyWsData(tenant, owner);

  const run = (actorId: string, name: WsCommand, input: Record<string, unknown>, when = at(0)) => {
    const actor = data.accounts.find((a) => a.id === actorId) as Account;
    const res = runWsCommand(name, data, { now: when, actor, newId: id, hashSecret: () => pinHash, newPin: () => DEMO.pin }, input);
    data = applyWsChanges(data, res.changes);
    return res.result as { id: string; account?: { id: string } };
  };
  const O = owner.id;

  const wh1 = run(O, 'saveWarehouse', { name: 'Main Godown', location: 'Peenya Industrial Area, Bengaluru', capacity: 6000, lat: 13.0285, lng: 77.5195 }, at(39)).id;
  const wh2 = run(O, 'saveWarehouse', { name: 'Hubballi Depot', location: 'Gokul Road, Hubballi', capacity: 1500, lat: 15.3528, lng: 75.0955 }, at(39)).id;
  const godrej = run(O, 'saveManufacturer', { name: 'Godrej Consumer Products', contactName: 'Anil Shetty', phone: '9876500021', email: 'supply@godrej.example', leadDays: 5 }, at(39)).id;
  const cipla = run(O, 'saveManufacturer', { name: 'Cipla Health', contactName: 'Meera Nair', phone: '9876500022', leadDays: 4 }, at(39)).id;
  const dabur = run(O, 'saveManufacturer', { name: 'Dabur India', contactName: 'Rohit Jain', phone: '9876500023', leadDays: 6 }, at(39)).id;

  const product = (sku: string, name: string, unit: string, sell: number, cost: number, mfr: string, reorder: number, gst: number, hsn: string) =>
    run(O, 'saveProduct', { sku, name, unit, sellingPrice: sell * 100, costPrice: cost * 100, manufacturerId: mfr, reorderLevel: reorder, gstRate: gst, hsn }, at(39)).id;
  const soap = product('GC-SOAP-75', 'Cinthol Soap 75g (pack of 4)', 'Pack', 140, 112, godrej, 120, 18, '3401');
  const hit = product('GC-HIT-400', 'Good Knight HIT Spray 400ml', 'Can', 230, 184, godrej, 80, 18, '3808');
  const ors = product('CP-ORS-200', 'Cipla ORS Apple 200ml', 'Tetra', 35, 26, cipla, 250, 12, '3004');
  const nico = product('CP-NICO-4', 'Nicotex Gum 4mg (9s)', 'Strip', 110, 85, cipla, 40, 18, '2404');
  const honey = product('DB-HONEY-500', 'Dabur Honey 500g', 'Jar', 245, 196, dabur, 60, 5, '0409');
  const chyawan = product('DB-CHYA-1K', 'Dabur Chyawanprash 1kg', 'Jar', 395, 318, dabur, 30, 12, '3004');

  for (const [p, q, w] of [
    [soap, 1400, wh1], [hit, 450, wh1], [ors, 1500, wh1], [nico, 60, wh1], [honey, 520, wh1], [chyawan, 22, wh1], [ors, 300, wh2], [soap, 100, wh2],
  ] as [string, number, string][]) {
    run(O, 'stockIn', { productId: p, warehouseId: w, qty: q, reason: 'Opening stock' }, at(38));
  }

  const staff = (name: string, category: string, phone: string) => run(O, 'addStaff', { name, category, phone }, at(37)).account!.id;
  const ravi = staff('Ravi Kumar', 'delivery', '9876500001');
  const imran = staff('Imran Pasha', 'collection', '9876500002');
  const priya = staff('Priya Hegde', 'sales', '9876500003');
  const suresh = staff('Suresh Babu', 'banking', '9876500004');
  const manju = staff('Manjunath', 'labour', '9876500005');

  const shop = (shopName: string, ownerName: string, phone: string, area: string, address: string, limit: number, days: number, lat: number, lng: number) =>
    run(O, 'saveRetailer', { shopName, ownerName, phone, area, address, creditLimit: limit * 100, creditDays: days, salesStaffId: priya, collectorId: imran, lat, lng }, at(36)).id;
  const krishna = shop('Sri Krishna Stores', 'Krishna Kumar', '9876500011', 'Chickpet', '12 Avenue Road, Chickpet', 80000, 15, 12.9698, 77.5762);
  const milan = shop('New Milan Traders', 'Sunil Milan', '9876500012', 'Commercial Street', '45 Commercial Street', 30000, 7, 12.9822, 77.6083);
  const raghav = shop('Raghav Agencies', 'Raghavendra Rao', '9876500013', 'KR Market', '7 KR Market Road', 50000, 15, 12.9625, 77.5775);
  const venkatesh = shop('Venkatesh Enterprises', 'Venkatesh Babu', '9876500014', 'Malleshwaram', '22 Sampige Road, Malleshwaram', 120000, 21, 13.0031, 77.5702);
  const annapurna = shop('Annapurna Bazaar', 'Annapurna Devi', '9876500015', 'Jayanagar', '3 Jayanagar 4th Block', 0, 0, 12.9293, 77.5838);

  run(O, 'grantLogin', { role: 'retailer', refId: krishna }, at(36));
  run(O, 'grantLogin', { role: 'manufacturer', refId: godrej }, at(36));

  data = withPastTrade(data, {
    today, at, owner: O, seller: priya, driver: ravi, collector: imran, warehouse: wh1,
    // weekly units, growth over the period, and how late each shop usually pays
    products: [[soap, 330, 0.35], [hit, 170, 0.1], [ors, 480, -0.2], [nico, 24, 0], [honey, 150, 0.25], [chyawan, 18, 0.6]],
    shops: [[krishna, 1.3, 0.1], [milan, 0.8, 0.45], [raghav, 0.9, 0.75], [venkatesh, 1.5, 0.15], [annapurna, 0.6, 0.05]],
  });

  // History: an old overdue bill, a part payment, a delivered order.
  const old = run(priya, 'createOrder', { retailerId: raghav, items: [{ productId: honey, qty: 60 }, { productId: soap, qty: 40 }] }, at(28)).id;
  run(O, 'approveOrder', { id: old }, at(28));
  run(O, 'assignDelivery', { id: old, staffId: ravi }, at(28));
  run(ravi, 'markDelivered', { id: old }, at(27, 15));
  run(imran, 'recordPayment', { retailerId: raghav, amount: 800000, mode: 'cash' }, at(12));
  run(suresh, 'depositPayments', { paymentIds: data.payments.filter((p) => p.status === 'with_staff').map((p) => p.id), reference: 'SBI slip 44871' }, at(11));

  // A steady month of trade: delivered orders, most of them paid.
  const shops = [krishna, venkatesh, milan, annapurna, krishna, venkatesh];
  const mixes = [
    [{ productId: soap, qty: 120 }, { productId: ors, qty: 150 }],
    [{ productId: hit, qty: 50 }, { productId: honey, qty: 40 }],
    [{ productId: soap, qty: 80 }, { productId: honey, qty: 30 }],
    [{ productId: ors, qty: 100 }],
    [{ productId: honey, qty: 60 }, { productId: soap, qty: 100 }],
    [{ productId: hit, qty: 60 }, { productId: ors, qty: 200 }],
  ];
  const daysAgo = [16, 14, 12, 10, 8, 7];
  shops.forEach((shopId, i) => {
    const o = run(priya, 'createOrder', { retailerId: shopId, items: mixes[i] }, at(daysAgo[i], 10)).id;
    run(O, 'approveOrder', { id: o, override: true }, at(daysAgo[i], 12));
    run(O, 'assignDelivery', { id: o, staffId: ravi }, at(daysAgo[i], 13));
    run(ravi, 'markDelivered', { id: o }, at(daysAgo[i] - 1, 11));
    const order = data.orders.find((x) => x.id === o)!;
    if (i !== 2) {
      run(i % 2 ? imran : ravi, 'recordPayment', { retailerId: shopId, amount: order.total, mode: i % 3 === 0 ? 'upi' : 'cash', reference: 'UPI ref' }, at(daysAgo[i] - 2, 16));
    }
  });
  run(suresh, 'depositPayments', { paymentIds: data.payments.filter((p) => p.status === 'with_staff').map((p) => p.id), reference: 'SBI slip 44902' }, at(3, 11));

  const mid = run(O, 'createOrder', { retailerId: venkatesh, items: [{ productId: hit, qty: 40 }, { productId: ors, qty: 200 }] }, at(6)).id;
  run(O, 'approveOrder', { id: mid }, at(6));
  run(O, 'assignDelivery', { id: mid, staffId: ravi }, at(6));
  run(ravi, 'markDelivered', { id: mid }, at(5, 14));
  run(imran, 'recordPayment', { retailerId: venkatesh, amount: 500000, mode: 'upi', reference: 'UPI 6128830042' }, at(2));

  // This morning: an order approved, delivered and paid for, so the first screen has a sale on it.
  const early = run(priya, 'createOrder', { retailerId: venkatesh, items: [{ productId: soap, qty: 90 }, { productId: honey, qty: 24 }] }, at(1, 10)).id;
  run(ravi, 'checkIn', {}, at(0, 8));
  run(O, 'approveOrder', { id: early, override: true }, at(0, 8));
  run(O, 'assignDelivery', { id: early, staffId: ravi }, at(0, 8));
  run(ravi, 'markDelivered', { id: early }, at(0, 10));
  run(ravi, 'recordPayment', { retailerId: venkatesh, amount: 1200000, mode: 'upi', reference: 'UPI 6129004417' }, at(0, 10));

  const recent = run(priya, 'createOrder', { retailerId: krishna, items: [{ productId: soap, qty: 60 }, { productId: honey, qty: 12 }] }, at(1)).id;
  run(O, 'approveOrder', { id: recent }, at(1));
  run(O, 'assignDelivery', { id: recent, staffId: ravi }, at(0, 9));
  run(priya, 'createOrder', { retailerId: milan, items: [{ productId: ors, qty: 120 }, { productId: nico, qty: 20 }] }, at(0, 10));
  run(data.accounts.find((a) => a.role === 'retailer')!.id, 'createOrder', { retailerId: krishna, items: [{ productId: chyawan, qty: 6 }], note: 'Please send with the soap order' }, at(0, 10));
  run(imran, 'recordPayment', { retailerId: annapurna, amount: 150000, mode: 'cash', note: 'Advance for next order' }, at(0, 10));

  // One order with an extra zero, for the risk alerts to catch.
  run(priya, 'createOrder', { retailerId: annapurna, items: [{ productId: honey, qty: 400 }], note: 'Booked on the phone' }, at(0, 10));

  run(O, 'createPurchaseOrder', { manufacturerId: godrej, warehouseId: wh1, items: [{ productId: hit, qty: 120 }] }, at(3));
  run(O, 'createPurchaseOrder', { manufacturerId: cipla, warehouseId: wh1, items: [{ productId: nico, qty: 100 }] }, at(2));
  const ciplaPo = data.purchaseOrders.find((p) => p.manufacturerId === cipla)!.id;
  const ciplaAcc = run(O, 'grantLogin', { role: 'manufacturer', refId: cipla }, at(2)).account!.id;
  run(ciplaAcc, 'updatePurchaseOrder', { id: ciplaPo, status: 'accepted' }, at(2, 15));
  run(ciplaAcc, 'updatePurchaseOrder', { id: ciplaPo, status: 'dispatched', expectedDate: addDays(today, 1) }, at(1, 12));
  run(O, 'revokeLogin', { id: ciplaAcc }, at(1, 13));

  run(O, 'assignTask', { staffId: manju, title: 'Unload the Dabur truck and count jars', details: 'Check for broken jars, note batch numbers' }, at(0, 8));
  run(O, 'assignTask', { staffId: imran, title: 'Collect overdue from Raghav Agencies', retailerId: raghav, details: 'Bill is past due; get at least ₹10,000' }, at(0, 8));
  run(O, 'assignTask', { staffId: suresh, title: "Deposit yesterday's cash at SBI Gandhinagar" }, at(0, 8));
  run(O, 'assignTask', { staffId: priya, title: 'Visit Jayanagar shops for the Chyawanprash scheme', details: 'Book at least 3 orders' }, at(0, 8));

  run(imran, 'checkIn', {}, at(0, 9));
  run(manju, 'checkIn', {}, at(0, 8));
  run(O, 'addExpense', { category: 'Godown rent', amount: 1200000, date: addDays(today, -15), note: 'Peenya godown' }, at(0, 8));
  run(O, 'addExpense', { category: 'Fuel', amount: 420000, date: addDays(today, -1), note: 'Delivery van diesel' }, at(1));
  run(O, 'addExpense', { category: 'Loading charges', amount: 180000, date: addDays(today, -6), note: 'Hamali for 2 trucks' }, at(0, 8));
  void annapurna;
  void dabur;
  return { ...data, tenant: { ...data.tenant, isDemo: true } };
}

interface PastTrade {
  today: string;
  at: (daysAgo: number, hour?: number) => string;
  owner: string;
  seller: string;
  driver: string;
  collector: string;
  warehouse: string;
  products: [id: string, weekly: number, growth: number][];
  shops: [id: string, size: number, lateness: number][];
}

/** Six months of finished, fully paid weekly orders, so forecasts and payment risk have something to learn from. */
function withPastTrade(data: WsData, t: PastTrade): WsData {
  const rand = rng(2026);
  const WEEKS = 27;
  const orders = [...data.orders];
  const invoices = [...data.invoices];
  const payments = [...data.payments];
  const no = (prefix: string, n: number) => `${prefix}-${String(n).padStart(4, '0')}`;
  for (let w = 0; w < WEEKS; w++) {
    t.shops.forEach(([retailerId, size, lateness], si) => {
      const shop = data.retailers.find((r) => r.id === retailerId)!;
      const ago = 2 + (WEEKS - 1 - w) * 7 + si;
      const items = t.products.flatMap(([productId, weekly, growth], pi) => {
        // Small, slow items are bought only some weeks.
        if (rand() > (weekly < 30 ? 0.35 : 0.92)) return [];
        const season = 1 + 0.18 * Math.sin((2 * Math.PI * (w + pi * 3)) / 13);
        const qty = Math.max(1, Math.round((weekly / 4) * size * (1 + (growth * w) / WEEKS) * season * (0.85 + rand() * 0.3) * (ago < 30 ? 0.7 : 1)));
        const p = data.products.find((x) => x.id === productId)!;
        return [{ productId, qty, price: p.sellingPrice, cost: p.costPrice }];
      });
      if (!items.length) return;
      const n = orders.length + 1;
      const oid = id('ord');
      const iid = id('inv');
      const total = items.reduce((x, i) => x + i.qty * i.price, 0);
      const date = addDays(t.today, -ago);
      const dueDate = addDays(date, shop.creditDays);
      const late = rand() < lateness;
      const planned = addDays(dueDate, late ? 5 + Math.floor(rand() * 15) : -Math.floor(rand() * Math.min(3, shop.creditDays + 1)));
      // Bills not due yet were paid early, on different days of the past week.
      const paidOn = planned < t.today ? planned : addDays(t.today, -Math.min(ago - 1, 1 + (n % 7)));
      const paidAt = `${paidOn}T10:30:00.000Z`;
      orders.push({ id: oid, number: no('ORD', n), retailerId, items, total, status: 'delivered', createdBy: t.seller, createdByName: 'Priya Hegde', createdAt: t.at(ago), approvedAt: t.at(ago, 12), warehouseId: t.warehouse, deliveryStaffId: t.driver, deliveredAt: t.at(ago - 1), invoiceId: iid, note: '' });
      invoices.push({ id: iid, number: no('INV', n), orderId: oid, retailerId, amount: total, date, dueDate });
      payments.push({ id: id('pay'), number: no('RCP', n), retailerId, amount: total, mode: n % 3 ? 'upi' : 'cash', allocations: [{ invoiceId: iid, amount: total }], collectedBy: t.collector, collectedByName: 'Imran Pasha', at: paidAt, date: paidOn, status: 'deposited', depositedAt: paidAt, depositRef: 'SBI', depositedBy: t.owner, note: '' });
    });
  }
  return { ...data, orders, invoices, payments };
}

/** Makes the demo, and once a day makes it again: otherwise "today" slowly empties and visitors' entries pile up. */
export async function ensureDemoWorkspace(store: WsStore = activeWsStore, nowIso = new Date().toISOString()): Promise<void> {
  if (process.env.WS_DEMO === 'false') return;
  const there = await store.findTenantByCode(DEMO.code);
  if (!there) return store.createWorkspace(buildDemoWorkspace(nowIso));
  if (addDays(istDate(there.createdAt), DEMO_AGE) < istDate(nowIso)) await store.restartDemo(buildDemoWorkspace(nowIso));
}
