import {
  type Account, addDays, applyWsChanges, emptyWsData, istDate, runWsCommand, type Tenant, type WsChange, type WsCommand, type WsData, WsError,
} from './workspace.engine';

/**
 * The sample company of the live demo. A visit is a moment and a list of steps: the browser plays it with
 * the same rules as the real app, and the server can play it again for the few pages that need a server.
 * Nothing here is stored in the database. The frontend has the same file (CI compares them).
 */

/** One thing a visitor did, and as whom. */
export interface DemoStep {
  who: string;
  at: string;
  name: WsCommand;
  body: unknown;
}

/** All of it. `id` is made up by the browser. */
export interface DemoVisit {
  id: string;
  from: string;
  steps: DemoStep[];
}

/** A visitor's company has an id of its own kind, so that nothing mistakes it for a real business. */
export const visitCompany = (id: string) => `demo_${id}`;
export const isVisit = (tenantId: string) => tenantId.startsWith('demo_');

/** Does step number `n` of a visit. The same steps give the same company everywhere, down to the ids. */
export function playStep(data: WsData, step: DemoStep, n: number): { data: WsData; result: unknown; changes: WsChange[]; actor: Account } {
  const actor = data.accounts.find((a) => a.id === step.who);
  if (!actor) throw new WsError('not_found', 'Nobody by that name works here');
  let made = 0;
  const { result, changes } = runWsCommand(step.name, data, { now: step.at, actor, newId: (p) => `${p}_v${n}_${++made}`, hashSecret: () => '', newPin: () => '123456' }, step.body);
  return { data: applyWsChanges(data, changes), result, changes, actor };
}

export const SAMPLE_OWNER = 'acc_demo_owner';

/** Built by replaying real commands, so the sample obeys the same rules as everybody's data. */
export function sampleCompany(from: string, tenantId = 'demo'): WsData {
  const today = istDate(from);
  const now = Date.parse(from);
  const midnight = Date.parse(`${today}T00:00:00+05:30`);
  const at = (daysAgo: number, hour = 11) => {
    const t = Date.parse(`${addDays(today, -daysAgo)}T${String(hour - 5).padStart(2, '0')}:30:00Z`);
    // Nothing may happen later than now, so early in the day this morning's events lie just before now, in the same order.
    return new Date(daysAgo ? t : Math.max(midnight + hour * 1000, Math.min(t, now - (24 - hour) * 60_000))).toISOString();
  };
  const tenant: Tenant = {
    id: tenantId, code: 'DEMO-2026', companyName: 'Shree Ganesh Distributors', ownerName: 'Ganesh Rao', phone: '9876500000', city: 'Bengaluru', state: 'Karnataka',
    gstin: '29AAKFS1234M1ZT', plan: 'growth', status: 'trial', trialEndsAt: addDays(today, 3650), isDemo: true, createdAt: at(200),
  };
  const owner: Account = {
    id: SAMPLE_OWNER, tenantId, role: 'owner', name: 'Ganesh Rao', email: 'owner@demo.channelpro.in', phone: '9876500000', secretHash: '', staffCategory: null, refId: null, active: true, createdAt: at(200),
  };
  let data = emptyWsData(tenant, owner);
  let made = 0;
  const id = (p: string) => `${p}_demo${String(++made).padStart(4, '0')}`;
  const run = (actorId: string, name: WsCommand, input: Record<string, unknown>, when = at(0)) => {
    const actor = data.accounts.find((a) => a.id === actorId) as Account;
    const res = runWsCommand(name, data, { now: when, actor, newId: id, hashSecret: () => '', newPin: () => '123456' }, input);
    data = applyWsChanges(data, res.changes);
    return res.result as { id: string; account?: { id: string } };
  };
  const O = owner.id;

  const wh1 = run(O, 'saveWarehouse', { name: 'Main Godown', location: 'Peenya Industrial Area, Bengaluru', capacity: 6000, lat: 13.0285, lng: 77.5195 }, at(39)).id;
  const wh2 = run(O, 'saveWarehouse', { name: 'Hubballi Depot', location: 'Gokul Road, Hubballi', capacity: 1500, lat: 15.3528, lng: 75.0955 }, at(39)).id;
  const maker = (name: string, contactName: string, phone: string, leadDays: number) => {
    const m = run(O, 'saveManufacturer', { name, contactName, phone, email: '', leadDays }, at(39)).id;
    return { id: m, login: run(O, 'grantLogin', { role: 'manufacturer', refId: m }, at(36)).account!.id };
  };
  const godrej = maker('Godrej Consumer Products', 'Anil Shetty', '9876500021', 5);
  const cipla = maker('Cipla Health', 'Meera Nair', '9876500022', 4);
  const dabur = maker('Dabur India', 'Rohit Jain', '9876500023', 6);

  const product = (sku: string, name: string, unit: string, sell: number, cost: number, mfr: string, reorder: number, gst: number, hsn: string) =>
    run(O, 'saveProduct', { sku, name, unit, sellingPrice: sell * 100, costPrice: cost * 100, manufacturerId: mfr, reorderLevel: reorder, gstRate: gst, hsn }, at(39)).id;
  const soap = product('GC-SOAP-75', 'Cinthol Soap 75g (pack of 4)', 'Pack', 140, 112, godrej.id, 120, 18, '3401');
  const hit = product('GC-HIT-400', 'Good Knight HIT Spray 400ml', 'Can', 230, 184, godrej.id, 80, 18, '3808');
  const ors = product('CP-ORS-200', 'Cipla ORS Apple 200ml', 'Tetra', 35, 26, cipla.id, 250, 12, '3004');
  const nico = product('CP-NICO-4', 'Nicotex Gum 4mg (9s)', 'Strip', 110, 85, cipla.id, 40, 18, '2404');
  const honey = product('DB-HONEY-500', 'Dabur Honey 500g', 'Jar', 245, 196, dabur.id, 60, 5, '0409');
  const chyawan = product('DB-CHYA-1K', 'Dabur Chyawanprash 1kg', 'Jar', 395, 318, dabur.id, 30, 12, '3004');

  for (const [p, q, w] of [
    [soap, 760, wh1], [hit, 450, wh1], [ors, 1500, wh1], [nico, 60, wh1], [honey, 520, wh1], [chyawan, 22, wh1], [ors, 300, wh2], [soap, 100, wh2],
  ] as [string, number, string][]) {
    run(O, 'stockIn', { productId: p, warehouseId: w, qty: q, reason: 'Opening stock' }, at(38));
  }

  const staff = (name: string, category: string, phone: string) => run(O, 'addStaff', { name, category, phone }, at(37)).account!.id;
  const ravi = staff('Ravi Kumar', 'delivery', '9876500001');
  const kiran = staff('Kiran Gowda', 'delivery', '9876500006');
  const imran = staff('Imran Pasha', 'collection', '9876500002');
  const priya = staff('Priya Hegde', 'sales', '9876500003');
  const suresh = staff('Suresh Babu', 'banking', '9876500004');
  const manju = staff('Manjunath', 'labour', '9876500005');

  const shop = (shopName: string, ownerName: string, phone: string, area: string, address: string, limit: number, days: number, lat: number, lng: number) =>
    run(O, 'saveRetailer', { shopName, ownerName, phone, area, address, creditLimit: limit * 100, creditDays: days, salesStaffId: priya, collectorId: imran, lat, lng }, at(36)).id;
  const krishna = shop('Sri Krishna Stores', 'Krishna Kumar', '9876500011', 'Chickpet', '12 Avenue Road, Chickpet', 80000, 15, 12.9698, 77.5762);
  const milan = shop('New Milan Traders', 'Sunil Milan', '9876500012', 'Commercial Street', '45 Commercial Street', 30000, 7, 12.9822, 77.6083);
  const raghav = shop('Raghav Agencies', 'Raghavendra Rao', '9876500013', 'KR Market', '7 KR Market Road', 50000, 15, 12.9625, 77.5775);
  const venkatesh = shop('Venkatesh Enterprises', 'Venkatesh Babu', '9876500014', 'Malleshwaram', '22 Sampige Road, Malleshwaram', 60000, 21, 13.0031, 77.5702);
  const annapurna = shop('Annapurna Bazaar', 'Annapurna Devi', '9876500015', 'Jayanagar', '3 Jayanagar 4th Block', 0, 0, 12.9293, 77.5838);
  const krishnaLogin = run(O, 'grantLogin', { role: 'retailer', refId: krishna }, at(36)).account!.id;

  data = withPastTrade(data, {
    today, at, id, owner: O, seller: priya, driver: ravi, collector: imran, warehouse: wh1,
    // weekly units, growth over the period, and how late each shop usually pays
    products: [[soap, 330, 0.35], [hit, 170, 0.1], [ors, 480, -0.2], [nico, 24, 0], [honey, 150, 0.25], [chyawan, 18, 0.6]],
    shops: [[krishna, 1.3, 0.1], [milan, 0.8, 0.45], [raghav, 0.9, 0.75], [venkatesh, 1.5, 0.15], [annapurna, 0.6, 0.05]],
  });

  // An old overdue bill, partly paid.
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
    run(O, 'assignDelivery', { id: o, staffId: i % 2 ? kiran : ravi }, at(daysAgo[i], 13));
    run(i % 2 ? kiran : ravi, 'markDelivered', { id: o }, at(daysAgo[i] - 1, 11));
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

  // This morning. One order is delivered and paid for, so the first screen has a sale on it.
  const early = run(priya, 'createOrder', { retailerId: venkatesh, items: [{ productId: soap, qty: 90 }, { productId: honey, qty: 24 }] }, at(1, 10)).id;
  run(ravi, 'checkIn', {}, at(0, 8));
  run(kiran, 'checkIn', {}, at(0, 8));
  run(manju, 'checkIn', {}, at(0, 8));
  run(imran, 'checkIn', {}, at(0, 9));
  run(O, 'approveOrder', { id: early, override: true }, at(0, 8));
  run(O, 'assignDelivery', { id: early, staffId: ravi }, at(0, 8));
  run(ravi, 'markDelivered', { id: early }, at(0, 10));
  run(ravi, 'recordPayment', { retailerId: venkatesh, amount: 1200000, mode: 'upi', reference: 'UPI 6129004417' }, at(0, 10));
  // One is on Ravi's van, one waits at the loading bay.
  const recent = run(priya, 'createOrder', { retailerId: krishna, items: [{ productId: soap, qty: 60 }, { productId: honey, qty: 12 }] }, at(1)).id;
  run(O, 'approveOrder', { id: recent }, at(1));
  run(O, 'assignDelivery', { id: recent, staffId: ravi }, at(0, 10));
  const waiting = run(priya, 'createOrder', { retailerId: annapurna, items: [{ productId: ors, qty: 80 }] }, at(1, 16)).id;
  run(O, 'approveOrder', { id: waiting }, at(0, 9));
  run(imran, 'recordPayment', { retailerId: annapurna, amount: 430000, mode: 'cash', note: 'Advance for next order' }, at(0, 10));
  // Four wait for the owner: one that is fine, one from a shop that pays late, one over its limit, one with an extra zero.
  run(krishnaLogin, 'createOrder', { retailerId: krishna, items: [{ productId: chyawan, qty: 6 }], note: 'Please send with the soap order' }, at(0, 7));
  run(priya, 'createOrder', { retailerId: milan, items: [{ productId: ors, qty: 120 }, { productId: nico, qty: 20 }] }, at(0, 8));
  run(priya, 'createOrder', { retailerId: venkatesh, items: [{ productId: hit, qty: 180 }, { productId: soap, qty: 60 }], note: 'Festival stock, please send this week' }, at(0, 9));
  run(priya, 'createOrder', { retailerId: annapurna, items: [{ productId: honey, qty: 400 }], note: 'Booked on the phone' }, at(0, 10));

  // Cipla's truck is due today. Godrej has not looked at its order yet.
  run(O, 'createPurchaseOrder', { manufacturerId: godrej.id, warehouseId: wh1, items: [{ productId: hit, qty: 120 }] }, at(1));
  const due = run(O, 'createPurchaseOrder', { manufacturerId: cipla.id, warehouseId: wh1, items: [{ productId: nico, qty: 100 }] }, at(3)).id;
  run(cipla.login, 'updatePurchaseOrder', { id: due, status: 'accepted' }, at(2, 15));
  run(cipla.login, 'updatePurchaseOrder', { id: due, status: 'dispatched', expectedDate: today }, at(1, 12));

  run(O, 'assignTask', { staffId: manju, title: 'Unload the Cipla truck and count strips', details: 'Check for open boxes, note batch numbers' }, at(0, 8));
  run(O, 'assignTask', { staffId: imran, title: 'Collect overdue from Raghav Agencies', retailerId: raghav, details: 'Bill is past due; get at least ₹10,000' }, at(0, 8));
  run(O, 'assignTask', { staffId: suresh, title: "Deposit yesterday's cash at SBI Gandhinagar" }, at(0, 8));
  run(O, 'assignTask', { staffId: priya, title: 'Visit Jayanagar shops for the Chyawanprash scheme', details: 'Book at least 3 orders' }, at(0, 8));
  run(O, 'addExpense', { category: 'Godown rent', amount: 1200000, date: addDays(today, -15), note: 'Peenya godown' }, at(0, 8));
  run(O, 'addExpense', { category: 'Fuel', amount: 420000, date: addDays(today, -1), note: 'Delivery van diesel' }, at(1));
  run(O, 'addExpense', { category: 'Loading charges', amount: 180000, date: addDays(today, -6), note: 'Hamali for 2 trucks' }, at(0, 8));
  return data;
}

interface PastTrade {
  today: string;
  at: (daysAgo: number, hour?: number) => string;
  id: (prefix: string) => string;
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
  let state = 2026;
  const rand = () => (state = (state * 48271) % 2147483647) / 2147483647;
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
      const oid = t.id('ord');
      const iid = t.id('inv');
      const total = items.reduce((x, i) => x + i.qty * i.price, 0);
      const date = addDays(t.today, -ago);
      const dueDate = addDays(date, shop.creditDays);
      const late = rand() < lateness;
      const planned = addDays(dueDate, late ? 5 + Math.floor(rand() * 15) : -Math.floor(rand() * Math.min(3, shop.creditDays + 1)));
      // Bills not due yet were paid early, on different days of the past week.
      const paidOn = planned < t.today ? planned : addDays(t.today, -Math.min(ago - 1, 1 + ((n * 3) % 7)));
      const paidAt = `${paidOn}T10:30:00.000Z`;
      orders.push({ id: oid, number: no('ORD', n), retailerId, items, total, status: 'delivered', createdBy: t.seller, createdByName: 'Priya Hegde', createdAt: t.at(ago), approvedAt: t.at(ago, 12), warehouseId: t.warehouse, deliveryStaffId: t.driver, deliveredAt: t.at(ago - 1), invoiceId: iid, note: '' });
      invoices.push({ id: iid, number: no('INV', n), orderId: oid, retailerId, amount: total, date, dueDate });
      payments.push({ id: t.id('pay'), number: no('RCP', n), retailerId, amount: total, mode: n % 3 ? 'upi' : 'cash', allocations: [{ invoiceId: iid, amount: total }], collectedBy: t.collector, collectedByName: 'Imran Pasha', at: paidAt, date: paidOn, status: 'deposited', depositedAt: paidAt, depositRef: 'SBI', depositedBy: t.owner, note: '' });
    });
  }
  return { ...data, orders, invoices, payments };
}
