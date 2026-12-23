import { Client } from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { type Account, emptyWsData, istDate, type Tenant, viewFor, type WsCommand } from '../engines/workspace.engine';
import { TakeTurns, LruCache } from '../lib/resilience';
import { firstBroken } from '../ops/audit';
import { MemoryWsStore, PgWsStore, type WsStore } from '../repositories/workspace.store';
import { runAction, type WsClaims } from '../services/workspace.service';
import { buildDemoWorkspace, ensureDemoWorkspace } from '../services/workspace.demo';

/**
 * The parts of saving that go wrong only in real life: two servers at once, a tap that arrives twice,
 * a copy that has gone stale. Each PgWsStore below stands for a separate server with its own copies.
 */
const hasPg = Boolean(process.env.DATABASE_URL?.trim());
const tag = Math.random().toString(36).slice(2, 8);
let n = 0;

async function company(store: WsStore): Promise<{ id: string; owner: WsClaims }> {
  const id = `tnt_${tag}${++n}`;
  const at = new Date().toISOString();
  const tenant: Tenant = { id, code: `T${tag}${n}`.toUpperCase(), companyName: 'Store Test', ownerName: 'Owner', phone: '9876500000', city: 'Mysuru', state: '', gstin: null, plan: 'growth', status: 'active', trialEndsAt: '2030-01-01', isDemo: false, createdAt: at };
  const owner: Account = { id: `acc_${tag}${n}`, tenantId: id, role: 'owner', name: 'Owner', email: `${id}@x.in`, phone: null, secretHash: 'x', staffCategory: null, refId: null, active: true, createdAt: at };
  await store.createWorkspace(emptyWsData(tenant, owner));
  return { id, owner: { ws: 1, tid: id, aid: owner.id, role: 'owner' } };
}
const act = async (store: WsStore, who: WsClaims, name: WsCommand, input: object, key?: string) => (await runAction(who, name, input, store, key)).result as any;

describe('waiting in line', () => {
  it('runs one job per key at a time, in order, and other keys meanwhile', async () => {
    const t = new TakeTurns();
    const log: string[] = [];
    const job = (name: string, ms: number, fail = false) => async () => {
      log.push(`+${name}`);
      await new Promise((r) => setTimeout(r, ms));
      log.push(`-${name}`);
      if (fail) throw new Error(name);
      return name;
    };
    const all = await Promise.allSettled([t.run('x', job('a', 30, true)), t.run('x', job('b', 1)), t.run('y', job('c', 1))]);
    expect(all.map((r) => r.status)).toEqual(['rejected', 'fulfilled', 'fulfilled']);
    expect(log.indexOf('+b')).toBeGreaterThan(log.indexOf('-a')); // waits its turn, even after a failure
    expect(log.indexOf('-c')).toBeLessThan(log.indexOf('-a')); // somebody else's line
    expect(t.waiting('x')).toBe(0);
  });
  it('keeps copies within a memory limit, and never one that is too big by itself', () => {
    const c = new LruCache<string>(100, 1000);
    c.set('a', 'a', 60);
    c.set('b', 'b', 30);
    c.set('a', 'a2', 50); // replaced, not counted twice
    expect([c.get('a'), c.get('b')]).toEqual(['a2', 'b']);
    c.set('c', 'c', 40);
    expect([c.get('a'), c.get('b'), c.get('c')]).toEqual([undefined, 'b', 'c']);
    c.set('huge', 'h', 500);
    expect(c.size).toBe(0);
  });
});

describe('demo workspace', () => {
  it('starts over each day, keeps logins working, and never touches anybody else', async () => {
    const store = new MemoryWsStore();
    const other = await company(store);
    await ensureDemoWorkspace(store, '2026-12-24T03:00:00.000Z');
    const first = await store.read('tnt_demo');
    const owner: WsClaims = { ws: 1, tid: 'tnt_demo', aid: 'acc_demo_owner', role: 'owner' };
    await act(store, owner, 'readNotifications', {});
    await ensureDemoWorkspace(store, '2026-12-24T18:00:00.000Z'); // same day in India: visitors keep their changes
    expect((await store.read('tnt_demo')).version).toBe(first.version + 1);

    await ensureDemoWorkspace(store, '2026-12-24T18:31:00.000Z'); // past midnight in India
    const next = await store.read('tnt_demo');
    const view = viewFor(next.data, next.data.accounts.find((a) => a.id === owner.aid)!, '2026-12-24T18:31:00.000Z') as any;
    expect(view.dashboard.today).toBe('2026-12-25');
    expect(view.dashboard.salesToday).toBeGreaterThan(0);
    expect(view.dashboard.collectedToday).toBeGreaterThan(0);
    expect(view.dashboard.staffToday.filter((s: any) => s.checkIn).length).toBeGreaterThanOrEqual(3);
    expect(next.data.accounts.map((a) => a.id).sort()).toEqual(first.data.accounts.map((a) => a.id).sort());

    const mine = (await store.read(other.id)).data;
    await store.restartDemo(mine);
    expect((await store.read(other.id)).data).toBe(mine); // refused: not a demo
  });
  it('never shows something that has not happened yet, whatever the hour', () => {
    for (const now of ['2026-12-23T18:50:00.000Z', '2026-12-24T01:00:00.000Z', '2026-12-24T05:10:00.000Z', '2026-12-24T17:00:00.000Z']) {
      const d = buildDemoWorkspace(now);
      const late = (JSON.stringify(d).match(/20\d\d-\d\d-\d\dT[\d:.]+Z/g) || []).filter((t) => t > now);
      expect(late).toEqual([]);
      expect(d.attendance.every((a) => a.date === istDate(now))).toBe(true);
    }
  });
});

describe.skipIf(!hasPg)('workspace storage (PostgreSQL)', () => {
  beforeAll(async () => (await import('../db/migrate')).runMigrations());
  afterAll(async () => (await import('../lib/pg')).closePool());

  /** Trips to the database made by `job`. */
  async function trips<T>(job: () => Promise<T>): Promise<number> {
    const spy = vi.spyOn(Client.prototype, 'query');
    try {
      await job();
      return spy.mock.calls.length;
    } finally {
      spy.mockRestore();
    }
  }

  it('reads in one trip and saves in two, however much changes', async () => {
    const store = new PgWsStore();
    const { id, owner } = await company(store);
    await act(store, owner, 'saveWarehouse', { name: 'Main', capacity: 1000 });
    expect(await trips(() => store.read(id))).toBe(1);
    expect(await trips(() => act(store, owner, 'addExpense', { category: 'Tea', amount: 5000 }, `one-${tag}-expense`))).toBe(2);
    const { runMigrations } = await import('../db/migrate');
    expect(await trips(runMigrations)).toBe(1);
  });

  it('holds exactly what the database holds, after every kind of change', async () => {
    const store = new PgWsStore();
    const { id, owner } = await company(store);
    const same = async (after: string) => {
      const mine = await store.read(id);
      const real = await new PgWsStore().read(id);
      expect(mine, after).toEqual(real);
    };
    const wh = await act(store, owner, 'saveWarehouse', { name: 'Main', capacity: 5000 });
    const wh2 = await act(store, owner, 'saveWarehouse', { name: 'Second', capacity: 5000 });
    const mfr = await act(store, owner, 'saveManufacturer', { name: 'Godrej' });
    await same('setting up');
    const products: any[] = [];
    for (const sku of ['Z', 'A', 'M', 'moved']) products.push(await act(store, owner, 'saveProduct', { sku, name: `Product ${sku}`, sellingPrice: 14000, costPrice: 11200, manufacturerId: mfr.id }));
    await act(store, owner, 'saveProduct', { id: products[0].id, sku: 'Z', name: 'Product "Z" ✓ \\ renamed', sellingPrice: 15000, costPrice: 11200, manufacturerId: mfr.id });
    await same('editing a product');
    for (const p of products) await act(store, owner, 'stockIn', { productId: p.id, warehouseId: wh.id, qty: 200 });
    await act(store, owner, 'transferStock', { productId: products.pop().id, fromId: wh.id, toId: wh2.id, qty: 200 }); // empties, so deletes, a stock line
    await same('moving stock');
    const shop = await act(store, owner, 'saveRetailer', { shopName: 'Krishna', phone: '9876500011', creditLimit: 10_000_000, creditDays: 15 });
    const van = (await act(store, owner, 'addStaff', { name: 'Ravi', category: 'delivery', phone: '9876500012' })).account;
    await same('adding a login');
    for (let i = 0; i < 4; i++) {
      const o = await act(store, owner, 'createOrder', { retailerId: shop.id, items: products.map((p) => ({ productId: p.id, qty: 5 + i })) });
      if (i === 3) await act(store, owner, 'cancelOrder', { id: o.id });
      else {
        await act(store, owner, 'approveOrder', { id: o.id });
        await act(store, owner, 'assignDelivery', { id: o.id, staffId: van.id });
        await act(store, owner, 'markDelivered', { id: o.id });
      }
      await same(`order ${i}`);
    }
    await act(store, owner, 'recordPayment', { retailerId: shop.id, amount: 100000, mode: 'cash' });
    await act(store, owner, 'readNotifications', {});
    await act(store, owner, 'updateCompany', { companyName: 'Renamed Traders', city: 'Hubballi', phone: '9876500000', ownerName: 'Owner' });
    await act(store, owner, 'revokeLogin', { id: van.id });
    await same('company and logins');
    const trail = await (await import('../ops/ops.store')).activeOps.listAudit(id, { limit: 500, ascending: true });
    expect(trail.length).toBeGreaterThan(20);
    expect(firstBroken(trail)).toBeNull();
  });

  it('two servers saving at once lose nothing and never sell the same stock twice', async () => {
    const a = new PgWsStore();
    const b = new PgWsStore();
    const { id, owner } = await company(a);
    const wh = await act(a, owner, 'saveWarehouse', { name: 'Main', capacity: 5000 });
    const p = await act(a, owner, 'saveProduct', { sku: 'S', name: 'Soap', sellingPrice: 100, costPrice: 80 });
    await act(a, owner, 'stockIn', { productId: p.id, warehouseId: wh.id, qty: 40 });
    const shop = await act(a, owner, 'saveRetailer', { shopName: 'Shop', phone: '9876500011', creditLimit: 10_000_000, creditDays: 15 });
    const orders: any[] = [];
    for (let i = 0; i < 8; i++) orders.push(await act(a, owner, 'createOrder', { retailerId: shop.id, items: [{ productId: p.id, qty: 10 }] }));
    await b.read(id); // both now hold a copy

    const both = [
      ...orders.map((o, i) => act(i % 2 ? a : b, owner, 'approveOrder', { id: o.id })),
      ...Array.from({ length: 12 }, (_, i) => act(i % 2 ? a : b, owner, 'addExpense', { category: `E${i}`, amount: 100 })),
    ];
    const done = await Promise.allSettled(both);
    expect(done.slice(0, 8).filter((r) => r.status === 'fulfilled')).toHaveLength(4); // stock for 4 of the 8
    expect(done.slice(8).every((r) => r.status === 'fulfilled')).toBe(true);

    const real = (await new PgWsStore().read(id)).data;
    expect(real.stock.reduce((t, s) => t + s.qty, 0)).toBe(0);
    expect(new Set(real.expenses.map((e) => e.category)).size).toBe(12);
    expect((await a.read(id)).data).toEqual(real);
    expect((await b.read(id)).data).toEqual(real);
    const trail = await (await import('../ops/ops.store')).activeOps.listAudit(id, { limit: 500, ascending: true });
    expect(firstBroken(trail)).toBeNull();
    expect(trail.filter((e) => e.action === 'addExpense')).toHaveLength(12);
  });

  it('never saves over a change it has not seen, even one that leaves no history entry', async () => {
    const stores = [new PgWsStore(), new PgWsStore(), new PgWsStore()];
    const { id } = await company(stores[0]);
    const addOne = (s: PgWsStore) => s.transact(id, (d) => {
      const count = ((d.settings as any[]).find((x) => x.id === 'count')?.value ?? 0) + 1;
      return { changes: [{ op: 'put', col: 'settings', rec: { id: 'count', value: count } as any }], value: count };
    });
    const got = await Promise.all(Array.from({ length: 18 }, (_, i) => addOne(stores[i % 3])));
    expect(got.map((g) => g.value).sort((x, y) => x - y)).toEqual(Array.from({ length: 18 }, (_, i) => i + 1));
  });

  it('recovers when something was written without raising the version, by hand or by an older server', async () => {
    const store = new PgWsStore();
    const { id, owner } = await company(store);
    await act(store, owner, 'addExpense', { category: 'Tea', amount: 500 });
    const { query } = await import('../lib/pg');
    const { chain } = await import('../ops/audit');
    const last = (await query('SELECT seq, hash FROM ws_audit WHERE tenant_id = $1 ORDER BY seq DESC LIMIT 1', [id])).rows[0];
    const e = chain(id, { seq: Number(last.seq), hash: last.hash }, { at: new Date().toISOString(), actorId: 'x', actorName: 'x', actorRole: 'owner', action: 'byHand', detail: {} });
    await query('INSERT INTO ws_audit (tenant_id, seq, at, actor_id, actor_name, actor_role, action, detail, prev_hash, hash) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)', [id, e.seq, e.at, e.actorId, e.actorName, e.actorRole, e.action, '{}', e.prevHash, e.hash]);
    await act(store, owner, 'addExpense', { category: 'Milk', amount: 300 });
    const trail = await (await import('../ops/ops.store')).activeOps.listAudit(id, { limit: 50, ascending: true });
    expect(trail.map((t) => t.action)).toEqual(['addExpense', 'byHand', 'addExpense']);
    expect(firstBroken(trail)).toBeNull();
  });

  it('notices edits made by hand within ten minutes, even in a workspace that is busy all the time', async () => {
    const store = new PgWsStore();
    const { id, owner } = await company(store);
    const e = await act(store, owner, 'addExpense', { category: 'Tea', amount: 500 });
    const { query } = await import('../lib/pg');
    await query(`UPDATE ws_records SET data = jsonb_set(data, '{amount}', '777') WHERE tenant_id = $1 AND id = $2`, [id, e.id]);
    const amount = async () => (await store.read(id)).data.expenses.find((x) => x.id === e.id)!.amount;
    const start = Date.now();
    const clock = vi.spyOn(Date, 'now');
    try {
      for (const minute of [3, 6, 9]) {
        clock.mockReturnValue(start + minute * 60_000);
        await act(store, owner, 'addExpense', { category: `At ${minute}`, amount: 100 });
      }
      expect(await amount()).toBe(500);
      clock.mockReturnValue(start + 11 * 60_000);
      expect(await amount()).toBe(777);
    } finally {
      clock.mockRestore();
    }
  });

  it('does a tap once even when it reaches two servers in the same instant', async () => {
    const stores = [new PgWsStore(), new PgWsStore()];
    const { id, owner } = await company(stores[0]);
    for (const s of stores) await s.read(id);
    const got = await Promise.all([0, 1, 0, 1, 0, 1].map((i) => act(stores[i], owner, 'addExpense', { category: 'Tea', amount: 500 }, `same-tap-${tag}`)));
    expect(new Set(got.map((g) => g.id)).size).toBe(1);
    expect((await new PgWsStore().read(id)).data.expenses).toHaveLength(1);
    await expect(act(stores[0], owner, 'saveManufacturer', { name: 'X' }, `same-tap-${tag}`)).rejects.toThrow('already used for something else');
  });

  it('refuses a duplicate phone or email, and saves nothing of that change', async () => {
    const store = new PgWsStore();
    const { id, owner } = await company(store);
    await act(store, owner, 'addStaff', { name: 'One', category: 'sales', phone: '9876511111' });
    const before = await store.read(id);
    // Past the engine's own check, straight at the database's rule.
    const twin = { ...before.data.accounts.find((a) => a.phone === '9876511111')!, id: `acc_twin${tag}` };
    await expect(store.transact(id, () => ({ changes: [{ op: 'account', rec: twin }, { op: 'put', col: 'expenses', rec: { id: 'exp_no' } }], value: 0 }))).rejects.toThrow('already uses that phone number');
    expect(await new PgWsStore().read(id)).toEqual(before);
    const again = emptyWsData({ ...before.data.tenant, id: `${id}b`, code: `${before.data.tenant.code}B` }, { ...before.data.accounts.find((a) => a.role === 'owner')!, id: `acc_b${tag}`, tenantId: `${id}b` });
    await expect(store.createWorkspace(again)).rejects.toThrow('already exists');
    await expect(store.createWorkspace({ ...again, tenant: { ...again.tenant, code: before.data.tenant.code } })).rejects.toThrow('workspace code');
    await expect(store.read(`${id}b`)).rejects.toThrow('Workspace not found');
  });

  it('renews the demo in the database once, while someone is using it', async () => {
    const [a, b] = [new PgWsStore(), new PgWsStore()];
    await ensureDemoWorkspace(a);
    const { query } = await import('../lib/pg');
    await query(`UPDATE ws_tenants SET created_at = created_at - INTERVAL '3 days' WHERE id = 'tnt_demo'`); // made three days ago
    const tenants = Number((await query('SELECT count(*) AS n FROM ws_tenants')).rows[0].n);
    const old = await a.read('tnt_demo');
    const owner: WsClaims = { ws: 1, tid: 'tnt_demo', aid: 'acc_demo_owner', role: 'owner' };
    await Promise.all([ensureDemoWorkspace(a), ensureDemoWorkspace(b), act(a, owner, 'readNotifications', {})]);
    const now = await b.read('tnt_demo');
    expect(now.version).toBeGreaterThan(old.version);
    expect(now.version).toBeLessThanOrEqual(old.version + 2); // renewed once, plus the visitor's change
    expect(now.data.orders.some((o) => istDate(o.createdAt) === istDate(new Date().toISOString()))).toBe(true);
    expect((await a.read('tnt_demo')).data).toEqual(now.data);
    expect(Number((await query('SELECT count(*) AS n FROM ws_tenants')).rows[0].n)).toBe(tenants);
  });
});

describe(`checking for news (${hasPg ? 'PostgreSQL' : 'Memory'})`, () => {
  it('answers "nothing new" until something changes, and stops at once for a login that was switched off', async () => {
    if (hasPg) await (await import('../db/migrate')).runMigrations();
    const { app } = await import('../server');
    const phone = `97${String(Date.now()).slice(-8)}`;
    const up = await request(app).post('/api/ws/signup').send({ companyName: 'News Traders', ownerName: 'Owner', email: `news-${tag}@example.com`, password: 'Secret123', phone, city: 'Mysuru', plan: 'growth' });
    const boss = { Authorization: `Bearer ${up.body.token}` };
    const staff = await request(app).post('/api/ws/actions/addStaff').set(boss).send({ name: 'Ravi', category: 'delivery', phone: `96${phone.slice(2)}` });
    const login = await request(app).post('/api/ws/pin-login').send({ code: up.body.view.tenant.code, phone: `96${phone.slice(2)}`, pin: staff.body.result.pin });
    const ravi = { Authorization: `Bearer ${login.body.token}` };

    const first = await request(app).get('/api/ws/state').set(boss);
    expect(first.headers.etag).toBe(staff.headers.etag); // a save already tells the app what it is showing
    // A browser adds no-cache by itself when an app sends If-None-Match.
    const ask = (who: { Authorization: string }, etag: string) => request(app).get('/api/ws/state').set(who).set('If-None-Match', etag).set('Cache-Control', 'no-cache');
    const quiet = await ask(boss, first.headers.etag);
    expect([quiet.status, quiet.text]).toEqual([304, '']);
    expect((await ask(ravi, first.headers.etag)).status).toBe(200); // the owner's tag is not the driver's

    await request(app).post('/api/ws/actions/checkIn').set(ravi).send({});
    const news = await ask(boss, first.headers.etag);
    expect(news.status).toBe(200);
    expect(news.body.attendance).toHaveLength(1);

    const raviNow = (await request(app).get('/api/ws/state').set(ravi)).headers.etag;
    await request(app).post('/api/ws/actions/revokeLogin').set(boss).send({ id: staff.body.result.account.id });
    expect((await ask(ravi, raviNow)).status).toBe(401);
    expect((await request(app).post('/api/ws/actions/checkOut').set(ravi).send({})).status).toBe(401);
  });
});
