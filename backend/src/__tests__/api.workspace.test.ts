import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

/**
 * Runs against Postgres when DATABASE_URL is set, otherwise the memory store.
 * Uses fresh, random sign-ups so it never depends on other tests' data.
 */
const hasPg = Boolean(process.env.DATABASE_URL && process.env.DATABASE_URL.trim().length > 0);

describe(`Workspace API (${hasPg ? 'PostgreSQL' : 'Memory'})`, () => {
  let app: import('express').Express;
  const tag = Math.random().toString(36).slice(2, 8);
  const phone = (k: number) => `98${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}`.slice(0, 9) + String(k);

  beforeAll(async () => {
    if (hasPg) await (await import('../db/migrate')).runMigrations();
    app = (await import('../server')).app;
    const { ensureDemoWorkspace } = await import('../services/workspace.demo');
    await ensureDemoWorkspace();
  });

  afterAll(async () => {
    if (hasPg) await (await import('../lib/pg')).closePool();
  });

  async function signup(company: string) {
    const res = await request(app)
      .post('/api/ws/signup')
      .send({ companyName: company, ownerName: 'Test Owner', email: `${company.replace(/\W/g, '').toLowerCase()}-${tag}@example.com`, password: 'Secret123', phone: phone(0), city: 'Mysuru', plan: 'starter' });
    expect(res.status).toBe(201);
    return res.body as { token: string; view: any };
  }

  it('signs up, sets up, adds staff with a PIN, and the staff member logs in', async () => {
    const { token, view } = await signup('Alpha Traders');
    expect(view.role).toBe('owner');
    expect(view.tenant.trialDaysLeft).toBe(14);
    const auth = { Authorization: `Bearer ${token}` };

    const wh = await request(app).post('/api/ws/actions/saveWarehouse').set(auth).send({ name: 'Main', capacity: 1000 });
    expect(wh.status).toBe(200);
    expect(wh.body.view.warehouses).toHaveLength(1);

    const staffPhone = phone(1);
    const staff = await request(app).post('/api/ws/actions/addStaff').set(auth).send({ name: 'Ravi', category: 'delivery', phone: staffPhone });
    expect(staff.body.result.pin).toMatch(/^\d{6}$/);

    const login = await request(app).post('/api/ws/pin-login').send({ code: view.tenant.code, phone: staffPhone, pin: staff.body.result.pin });
    expect(login.status).toBe(200);
    expect(login.body.view.role).toBe('staff');
    expect(JSON.stringify(login.body.view)).not.toMatch(/sellingPrice|netProfit/);

    const wrong = await request(app).post('/api/ws/pin-login').send({ code: view.tenant.code, phone: staffPhone, pin: '000000' });
    expect(wrong.status).toBe(401);

    const staffAuth = { Authorization: `Bearer ${login.body.token}` };
    const forbidden = await request(app).post('/api/ws/actions/addExpense').set(staffAuth).send({ category: 'x', amount: 100 });
    expect(forbidden.status).toBe(403);
    const checkin = await request(app).post('/api/ws/actions/checkIn').set(staffAuth).send({});
    expect(checkin.status).toBe(200);

    // Owner switches the login off: the existing token stops working at once.
    await request(app).post('/api/ws/actions/revokeLogin').set(auth).send({ id: staff.body.result.account.id });
    const after = await request(app).get('/api/ws/state').set(staffAuth);
    expect(after.status).toBe(401);
  });

  it('keeps two distributors completely separate', async () => {
    const a = await signup('Beta Agencies');
    const b = await signup('Gamma Distributors');
    await request(app).post('/api/ws/actions/saveManufacturer').set({ Authorization: `Bearer ${a.token}` }).send({ name: 'Secret Supplier' });
    const bState = await request(app).get('/api/ws/state').set({ Authorization: `Bearer ${b.token}` });
    expect(bState.body.manufacturers).toHaveLength(0);
    expect(JSON.stringify(bState.body)).not.toContain('Secret Supplier');
  });

  it('logs owners in by email and rejects bad credentials and duplicate emails', async () => {
    const company = 'Delta Stores';
    await signup(company);
    const email = `${company.replace(/\W/g, '').toLowerCase()}-${tag}@example.com`;
    const ok = await request(app).post('/api/ws/login').send({ email: email.toUpperCase(), password: 'Secret123' });
    expect(ok.status).toBe(200);
    const bad = await request(app).post('/api/ws/login').send({ email, password: 'nope12345' });
    expect(bad.status).toBe(401);
    const dup = await request(app).post('/api/ws/signup').send({ companyName: 'X', ownerName: 'Y', email, password: 'Secret123', phone: phone(5), city: 'Z' });
    expect(dup.status).toBe(409);
    const weak = await request(app).post('/api/ws/signup').send({ companyName: 'X', ownerName: 'Y', email: `w-${tag}@e.com`, password: 'short', phone: phone(6), city: 'Z' });
    expect(weak.status).toBe(400);
  });

  it('serves the demo workspace and keeps workspace tokens off the old API', async () => {
    const info = await request(app).get('/api/ws/info');
    expect(info.body.plans).toHaveLength(3);
    const demo = info.body.demo;
    const owner = await request(app).post('/api/ws/login').send({ email: demo.ownerEmail, password: demo.ownerPassword });
    expect(owner.status).toBe(200);
    expect(owner.body.view.dashboard.ordersToApprove).toBeGreaterThanOrEqual(0);
    const retailer = await request(app).post('/api/ws/pin-login').send({ code: demo.code, phone: '9876500011', pin: demo.pin });
    expect(retailer.body.view.role).toBe('retailer');
    const old = await request(app).get('/api/products').set({ Authorization: `Bearer ${owner.body.token}` });
    expect(old.status).toBe(401);
    const noAuth = await request(app).get('/api/ws/state');
    expect(noAuth.status).toBe(401);
  });
});
