import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { runMigrations } from '../db/migrate';
import { runSeed } from '../db/seed';
import { closePool, query } from '../lib/pg';

const hasPg = Boolean(process.env.DATABASE_URL && process.env.DATABASE_URL.trim().length > 0);
const describePg = hasPg ? describe : describe.skip;

describePg('ChannelPro insights API (PostgreSQL Integration)', () => {
  let app: import('express').Express;
  const tokens: Record<string, string> = {};
  const auth = (role: string) => ({ Authorization: `Bearer ${tokens[role]}` });

  beforeAll(async () => {
    await runMigrations();
    app = (await import('../server')).app;
  });

  beforeEach(async () => {
    await runSeed({ reset: true });
    for (const role of ['distributor', 'retailer', 'warehouse_staff', 'manufacturer']) {
      const res = await request(app).post('/api/auth/demo-login').send({ role });
      tokens[role] = res.body.token;
    }
  });

  afterAll(async () => {
    await closePool();
  });

  it('persists auto-generated draft POs and approves them', async () => {
    const drafts = await request(app).post('/api/insights/reorder/drafts').set(auth('distributor')).send({});
    expect(drafts.status).toBe(201);
    expect(drafts.body.created.length).toBeGreaterThan(0);
    const id = drafts.body.created[0].id;

    const row = await query<{ status: string; auto_generated: boolean }>(
      'SELECT status, auto_generated FROM purchase_orders WHERE id = $1',
      [id]
    );
    expect(row.rows[0]).toEqual({ status: 'drafted', auto_generated: true });

    const again = await request(app).post('/api/insights/reorder/drafts').set(auth('distributor')).send({});
    expect(again.body.created.length).toBe(0);

    const approved = await request(app).post(`/api/purchase-orders/${id}/approve`).set(auth('distributor'));
    expect(approved.status).toBe(200);
    const after = await query<{ status: string }>('SELECT status FROM purchase_orders WHERE id = $1', [id]);
    expect(after.rows[0].status).toBe('sent');
  });

  it('blocks manufacturers from touching distributor drafts', async () => {
    const drafts = await request(app).post('/api/insights/reorder/drafts').set(auth('distributor')).send({});
    const godrejDraft = drafts.body.created.find((p: { manufacturerId: string }) => p.manufacturerId === 'mfg_01');
    if (!godrejDraft) return;
    const res = await request(app)
      .post('/api/manufacturer/update-status')
      .set(auth('manufacturer'))
      .send({ poId: godrejDraft.id, status: 'dispatched' });
    expect(res.status).toBe(403);
  });

  it('prices clearance orders from aging batches using DB discount rules', async () => {
    const res = await request(app)
      .post('/api/orders')
      .set(auth('distributor'))
      .send({ retailerId: 'ret_05', items: [{ sku: 'GC-HIT-400ML', quantity: 10 }], applyClearance: true });
    expect(res.status).toBe(201);
    expect(res.body.order.totalAmount).toBe(2024);

    const item = await query<{ unit_price: string; subtotal: string }>(
      'SELECT unit_price, subtotal FROM order_items WHERE order_id = $1',
      [res.body.order.id]
    );
    expect(Number(item.rows[0].subtotal)).toBe(2024);

    const normal = await request(app)
      .post('/api/orders')
      .set(auth('distributor'))
      .send({ retailerId: 'ret_05', items: [{ sku: 'GC-HIT-400ML', quantity: 10 }] });
    expect(normal.body.order.totalAmount).toBe(2300);
  });

  it('reports receivables with ageing buckets from real invoices', async () => {
    const res = await request(app).get('/api/finance/receivables').set(auth('distributor'));
    expect(res.status).toBe(200);
    expect(res.body.totalOutstanding).toBeGreaterThan(0);
    expect(Object.keys(res.body.totals)).toEqual(['not_due', '1_30', '31_60', '61_90', '90_plus']);
  });

  it('dispatches and delivers orders with valid transitions only', async () => {
    const d = await request(app).post('/api/orders/PO-2214/dispatch').set(auth('warehouse_staff'));
    expect(d.status).toBe(200);
    const again = await request(app).post('/api/orders/PO-2214/dispatch').set(auth('warehouse_staff'));
    expect(again.status).toBe(409);
    const v = await request(app).post('/api/orders/PO-2214/deliver').set(auth('warehouse_staff'));
    expect(v.body.order.status).toBe('delivered');
    const missing = await request(app).post('/api/orders/NOPE/dispatch').set(auth('warehouse_staff'));
    expect(missing.status).toBe(404);
  });
});
