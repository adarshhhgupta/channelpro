import { describe, expect, it } from 'vitest';
import {
  Account,
  applyWsChanges,
  emptyWsData,
  istDate,
  runWsCommand,
  Tenant,
  viewFor,
  WsCommand,
  WsData,
  WsError,
  workspaceCode,
} from '../engines/workspace.engine';
import { SAMPLE_OWNER, sampleCompany } from '../engines/workspace.sample';

const NOW = '2026-12-17T06:00:00.000Z';
let n = 0;

function fresh(plan: Tenant['plan'] = 'growth', trialEndsAt = '2026-12-31') {
  const tenant: Tenant = {
    id: 't1', code: 'TEST-1000', companyName: 'Test Traders', ownerName: 'Owner', phone: '9800000000', city: 'Mysuru', state: 'Karnataka',
    gstin: null, plan, status: 'trial', trialEndsAt, isDemo: false, createdAt: NOW,
  };
  const owner: Account = { id: 'own', tenantId: 't1', role: 'owner', name: 'Owner', email: 'o@x.in', phone: '9800000000', secretHash: 'h', staffCategory: null, refId: null, active: true, createdAt: NOW };
  return emptyWsData(tenant, owner);
}

function make(dataRef: { d: WsData }) {
  return (actorId: string, name: WsCommand, input: Record<string, unknown> = {}, now = NOW) => {
    const actor = dataRef.d.accounts.find((a) => a.id === actorId)!;
    const res = runWsCommand(name, dataRef.d, { now, actor, newId: (p) => `${p}_${++n}`, hashSecret: (s) => `hash:${s}`, newPin: () => '424242' }, input);
    dataRef.d = applyWsChanges(dataRef.d, res.changes);
    return res.result as any;
  };
}

function setup() {
  const ref = { d: fresh() };
  const run = make(ref);
  const wh = run('own', 'saveWarehouse', { name: 'Main', capacity: 500 }).id;
  const mfr = run('own', 'saveManufacturer', { name: 'Acme Foods', phone: '9811111111' }).id;
  const prod = run('own', 'saveProduct', { sku: 'rice-5', name: 'Rice 5kg', sellingPrice: 50000, costPrice: 42000, manufacturerId: mfr, reorderLevel: 20 }).id;
  run('own', 'stockIn', { productId: prod, warehouseId: wh, qty: 100 });
  const del = run('own', 'addStaff', { name: 'Dev', category: 'delivery', phone: '9822222222' }).account.id;
  const col = run('own', 'addStaff', { name: 'Kiran', category: 'collection', phone: '9833333333' }).account.id;
  const bank = run('own', 'addStaff', { name: 'Bala', category: 'banking', phone: '9844444444' }).account.id;
  const sales = run('own', 'addStaff', { name: 'Sana', category: 'sales', phone: '9855555555' }).account.id;
  const shop = run('own', 'saveRetailer', { shopName: 'Lakshmi Stores', phone: '9866666666', creditLimit: 3000000, creditDays: 10, collectorId: col }).id;
  const shopLogin = run('own', 'grantLogin', { role: 'retailer', refId: shop }).account.id;
  const mfrLogin = run('own', 'grantLogin', { role: 'manufacturer', refId: mfr }).account.id;
  return { ref, run, wh, mfr, prod, del, col, bank, sales, shop, shopLogin, mfrLogin };
}

describe('workspace engine', () => {
  it('runs the order → bill → delivery → collection → deposit flow', () => {
    const { ref, run, prod, del, col, bank, sales, shop } = setup();
    const order = run(sales, 'createOrder', { retailerId: shop, items: [{ productId: prod, qty: 10 }] });
    expect(order.total).toBe(500000);
    expect(() => run(sales, 'approveOrder', { id: order.id })).toThrow(WsError);

    const approved = run('own', 'approveOrder', { id: order.id });
    expect(approved.status).toBe('approved');
    expect(ref.d.stock[0].qty).toBe(90);
    expect(ref.d.invoices[0]).toMatchObject({ amount: 500000, dueDate: '2026-12-27' });

    run('own', 'assignDelivery', { id: order.id, staffId: del });
    expect(ref.d.tasks.find((t) => t.orderId === order.id)?.staffId).toBe(del);
    expect(() => run(col, 'markDelivered', { id: order.id })).toThrow(/access/);
    run(del, 'markDelivered', { id: order.id });
    expect(ref.d.tasks.find((t) => t.orderId === order.id)?.status).toBe('done');

    const pay = run(col, 'recordPayment', { retailerId: shop, amount: 300000, mode: 'cash' });
    expect(pay.status).toBe('with_staff');
    expect(pay.allocations).toEqual([{ invoiceId: ref.d.invoices[0].id, amount: 300000 }]);
    run(bank, 'depositPayments', { paymentIds: [pay.id], reference: 'SLIP-9' });
    expect(ref.d.payments[0].status).toBe('deposited');

    const view = viewFor(ref.d, ref.d.accounts.find((a) => a.id === 'own')!, NOW) as any;
    expect(view.dashboard.outstanding).toBe(200000);
    expect(view.dashboard.month.grossProfit).toBe(500000 - 420000);
  });

  it('never shows prices, costs or profit to staff', () => {
    const { ref, sales, col, bank } = setup();
    for (const id of [sales, col, bank]) {
      const view = viewFor(ref.d, ref.d.accounts.find((a) => a.id === id)!, NOW);
      const json = JSON.stringify(view);
      expect(json).not.toMatch(/sellingPrice|costPrice|grossProfit|netProfit|"price"|"cost"/);
      expect(json).not.toContain('secretHash');
    }
    const bankView = viewFor(ref.d, ref.d.accounts.find((a) => a.id === bank)!, NOW) as any;
    expect(bankView.retailers[0].outstanding).toBeUndefined();
    const colView = viewFor(ref.d, ref.d.accounts.find((a) => a.id === col)!, NOW) as any;
    expect(colView.retailers[0].outstanding).toBe(0);
  });

  it('keeps retailers and manufacturers to their own records', () => {
    const { ref, run, prod, shop, shopLogin, mfrLogin, mfr } = setup();
    const other = run('own', 'saveRetailer', { shopName: 'Other Shop', phone: '9877777777' }).id;
    run('own', 'createOrder', { retailerId: other, items: [{ productId: prod, qty: 1 }] });
    // A retailer can only order for their own shop, whatever they send.
    const mine = run(shopLogin, 'createOrder', { retailerId: other, items: [{ productId: prod, qty: 2 }] });
    expect(mine.retailerId).toBe(shop);
    const rv = viewFor(ref.d, ref.d.accounts.find((a) => a.id === shopLogin)!, NOW) as any;
    expect(rv.orders).toHaveLength(1);
    expect(JSON.stringify(rv)).not.toMatch(/costPrice|"cost"/);
    expect(rv.catalog[0].price).toBe(50000);

    const po = run('own', 'createPurchaseOrder', { manufacturerId: mfr, items: [{ productId: prod, qty: 50 }] });
    const mv = viewFor(ref.d, ref.d.accounts.find((a) => a.id === mfrLogin)!, NOW) as any;
    expect(mv.purchaseOrders.map((p: any) => p.id)).toEqual([po.id]);
    expect(JSON.stringify(mv)).not.toMatch(/sellingPrice|Lakshmi/);
    run(mfrLogin, 'updatePurchaseOrder', { id: po.id, status: 'accepted' });
    run(mfrLogin, 'updatePurchaseOrder', { id: po.id, status: 'dispatched' });
    expect(() => run(mfrLogin, 'updatePurchaseOrder', { id: po.id, status: 'received' })).toThrow();
    run('own', 'updatePurchaseOrder', { id: po.id, status: 'received' });
    expect(ref.d.stock[0].qty).toBe(150);
  });

  it('enforces warehouse capacity, stock and credit limits', () => {
    const { run, wh, prod, shop } = setup();
    expect(() => run('own', 'stockIn', { productId: prod, warehouseId: wh, qty: 401 })).toThrow(/capacity of 500/);
    const big = run('own', 'createOrder', { retailerId: shop, items: [{ productId: prod, qty: 99 }] });
    expect(() => run('own', 'approveOrder', { id: big.id })).toThrow(/credit limit/);
    const huge = run('own', 'createOrder', { retailerId: shop, items: [{ productId: prod, qty: 101 }] });
    expect(() => run('own', 'approveOrder', { id: huge.id, override: true })).toThrow(/Not enough stock/);
    expect(run('own', 'approveOrder', { id: big.id, override: true }).status).toBe('approved');
  });

  it('builds the end-of-day report and notifies the owner', () => {
    const { ref, run, col, shop, prod } = setup();
    const o = run('own', 'createOrder', { retailerId: shop, items: [{ productId: prod, qty: 4 }] });
    run('own', 'approveOrder', { id: o.id });
    run(col, 'checkIn', {});
    expect(() => run(col, 'checkIn', {})).toThrow(/already/);
    run('own', 'assignTask', { staffId: col, title: 'Collect from Lakshmi', retailerId: shop });
    run(col, 'recordPayment', { retailerId: shop, amount: 100000, mode: 'cash' });
    const t = ref.d.tasks.find((x) => x.staffId === col)!;
    run(col, 'updateTask', { id: t.id, status: 'done', note: 'Got 1000 cash' });
    const rep = run(col, 'submitReport', { notes: 'Shop asked for more time' }, '2026-12-17T12:30:00.000Z');
    expect(rep.summary.collections).toEqual([{ shopName: 'Lakshmi Stores', mode: 'cash', amount: 100000, number: 'RCP-0001' }]);
    expect(rep.summary.cashInHand).toBe(100000);
    expect(rep.summary.outstandingAtShops[0]).toEqual({ shopName: 'Lakshmi Stores', outstanding: 100000 });
    expect(rep.summary.tasksDone).toHaveLength(1);
    expect(ref.d.notifications.some((x) => x.to === 'own' && x.text.includes('day report'))).toBe(true);
    expect(ref.d.attendance[0].checkOut).toBeTruthy();
  });

  it('applies plan limits and blocks new work after the trial ends', () => {
    const ref = { d: fresh('starter') };
    const run = make(ref);
    run('own', 'saveWarehouse', { name: 'A', capacity: 10 });
    expect(() => run('own', 'saveWarehouse', { name: 'B', capacity: 10 })).toThrow(/Starter plan allows 1/);
    const expired = { d: fresh('growth', '2026-12-01') };
    const run2 = make(expired);
    expect(() => run2('own', 'saveWarehouse', { name: 'A', capacity: 10 })).toThrow(/trial ended/);
    expect(run2('own', 'choosePlan', { plan: 'starter' }).plan).toBe('starter');
  });

  it('validates phone numbers, duplicates and workspace codes', () => {
    const { run } = setup();
    expect(() => run('own', 'addStaff', { name: 'X', category: 'labour', phone: '12345' })).toThrow(/10-digit/);
    expect(() => run('own', 'addStaff', { name: 'X', category: 'labour', phone: '+91 98222 22222' })).toThrow(/already uses/);
    expect(() => run('own', 'saveProduct', { sku: 'RICE-5', name: 'Dup', sellingPrice: 1 })).toThrow(/already used/);
    expect(workspaceCode('Shree Ganesh Distributors', '4821')).toBe('SHREE-4821');
  });

  it('builds the sample company from real commands, with something to decide in every place', () => {
    const d = sampleCompany(NOW);
    const owner = viewFor(d, d.accounts.find((a) => a.id === SAMPLE_OWNER)!, NOW) as any;
    expect(owner.dashboard).toMatchObject({ ordersToApprove: 4, today: '2026-12-17' });
    expect(owner.dashboard.outstanding).toBeGreaterThan(0);
    expect(owner.dashboard.overdue).toBeGreaterThan(0);
    expect(owner.dashboard.salesToday).toBeGreaterThan(0);
    expect(owner.dashboard.collectedToday).toBeGreaterThan(0);
    expect(owner.dashboard.lowStock.map((p: any) => p.name)).toEqual(['Dabur Chyawanprash 1kg']);
    expect(owner.dashboard.staffToday.filter((s: any) => s.checkIn).length).toBeGreaterThanOrEqual(3);
    expect(owner.purchaseOrders.map((p: any) => [p.status, p.expectedDate])).toEqual(expect.arrayContaining([['dispatched', '2026-12-17']]));
    expect(['approved', 'out_for_delivery'].map((s) => owner.orders.filter((o: any) => o.status === s).length)).toEqual([1, 1]);
  });
  it('never shows something in the sample that has not happened yet, and everything in the same order, whatever the hour', () => {
    for (let minute = 1; minute < 1440; minute += 29) {
      const now = new Date(Date.parse('2026-12-24T00:00:00+05:30') + minute * 60_000).toISOString();
      const d = sampleCompany(now);
      expect((JSON.stringify(d).match(/20\d\d-\d\d-\d\dT[\d:.]+Z/g) || []).filter((t) => t > now)).toEqual([]);
      expect(d.attendance.every((a) => a.date === istDate(now))).toBe(true);
      const waiting = d.orders.filter((o) => o.status === 'placed').sort((x, y) => x.createdAt.localeCompare(y.createdAt));
      expect(waiting.map((o) => o.number), now).toEqual(['ORD-0147', 'ORD-0148', 'ORD-0149', 'ORD-0150']);
    }
  });
});

describe('workspace engine mirror', () => {
  it('stays identical to the frontend copy, and so does the sample company', async () => {
    const fs = await import('node:fs');
    const path = await import('node:path');
    const read = (file: string) => fs.readFileSync(path.resolve(__dirname, file), 'utf8');
    expect(read('../../../frontend/src/workspace/engine.ts')).toBe(read('../engines/workspace.engine.ts'));
    expect(read('../../../frontend/src/workspace/plans.ts')).toBe(read('../engines/plans.ts'));
    expect(read('../../../frontend/src/workspace/sample.ts')).toBe(read('../engines/workspace.sample.ts').replace("'./workspace.engine'", "'./engine'"));
  });
});

describe('sign-up', () => {
  it('picks another workspace code when the first ones are taken', async () => {
    const { MemoryWsStore, CodeTakenError } = await import('../repositories/workspace.store');
    const { signup } = await import('../services/workspace.service');
    const store = new MemoryWsStore();
    const real = store.createWorkspace.bind(store);
    const codes: string[] = [];
    store.createWorkspace = async (d) => {
      codes.push(d.tenant.code);
      if (codes.length <= 5) throw new CodeTakenError();
      return real(d);
    };
    const s = await signup({ companyName: 'Shree Traders', ownerName: 'A', email: 'a@b.in', password: 'Secret123', phone: '9876500099', city: 'Mysuru' }, store);
    expect(codes).toHaveLength(6);
    expect(s.view.tenant.code).toBe(codes[5]);
    expect(codes[5]).toMatch(/^SHREE-\d{6}$/);
  });
});
