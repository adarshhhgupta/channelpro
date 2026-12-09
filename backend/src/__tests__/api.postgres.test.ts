import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { runMigrations } from '../db/migrate';
import { runSeed } from '../db/seed';
import { closePool, query } from '../lib/pg';

const hasPg = Boolean(process.env.DATABASE_URL && process.env.DATABASE_URL.trim().length > 0);
const describePg = hasPg ? describe : describe.skip;

describePg('ChannelPro API (PostgreSQL Integration)', () => {
  let app: import('express').Express;
  let distToken = '';
  let retToken = '';
  let whToken = '';
  let mfgToken = '';

  beforeAll(async () => {
    await runMigrations();
    const mod = await import('../server');
    app = mod.app;
  });

  beforeEach(async () => {
    await runSeed({ reset: true });

    const distLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'distributor@channelpro.demo', password: 'DemoDist!2026' });
    expect(distLogin.status).toBe(200);
    distToken = distLogin.body.token;

    const retLogin = await request(app)
      .post('/api/auth/demo-login')
      .send({ role: 'retailer' });
    expect(retLogin.status).toBe(200);
    retToken = retLogin.body.token;

    const whLogin = await request(app)
      .post('/api/auth/demo-login')
      .send({ role: 'warehouse_staff' });
    expect(whLogin.status).toBe(200);
    whToken = whLogin.body.token;

    const mfgLogin = await request(app)
      .post('/api/auth/demo-login')
      .send({ role: 'manufacturer' });
    expect(mfgLogin.status).toBe(200);
    mfgToken = mfgLogin.body.token;
  });

  afterAll(async () => {
    await closePool();
  });

  it('reports postgres store healthy on /api/health', async () => {
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('healthy');
    expect(res.body.store).toBe('postgres');
  });

  it('handles login success, login failure, role guards, and retailer order isolation', async () => {
    const failLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'distributor@channelpro.demo', password: 'BadPassword!' });
    expect(failLogin.status).toBe(401);

    const roleRejected = await request(app)
      .post('/api/exceptions/approve')
      .set('Authorization', `Bearer ${retToken}`)
      .send({ exceptionId: 'EX-401' });
    expect(roleRejected.status).toBe(403);

    const ordersRes = await request(app)
      .get('/api/orders?retailerId=ret_03')
      .set('Authorization', `Bearer ${retToken}`);
    expect(ordersRes.status).toBe(200);
    expect(ordersRes.body.orders.length).toBeGreaterThan(0);
    expect(ordersRes.body.orders.every((o: { retailerId: string }) => o.retailerId === 'ret_01')).toBe(
      true
    );
  });

  it('executes every payment gate mode and keeps credit_ledger synced', async () => {
    // 1. credit-limit within limit (ret_01: limit 80,000, outstanding 12,400)
    const creditOk = await request(app)
      .post('/api/orders')
      .set('Authorization', `Bearer ${distToken}`)
      .send({ retailerId: 'ret_01', items: [{ sku: 'GC-SOAP-75G', quantity: 10 }] });
    expect(creditOk.status).toBe(201);
    expect(creditOk.body.order.status).toBe('approved');

    const ledgerRes = await query<{ outstanding_balance: string; available_credit: string }>(
      `SELECT outstanding_balance, available_credit FROM credit_ledger WHERE retailer_id = 'ret_01'`
    );
    expect(Number(ledgerRes.rows[0].outstanding_balance)).toBe(13800);
    expect(Number(ledgerRes.rows[0].available_credit)).toBe(66200);

    // 2. prepaid-only held -> released when invoice paid
    const prepaid = await request(app)
      .post('/api/orders')
      .set('Authorization', `Bearer ${distToken}`)
      .send({ retailerId: 'ret_02', items: [{ sku: 'CH-ORSL-200ML', quantity: 10 }] });
    expect(prepaid.status).toBe(201);
    expect(prepaid.body.order.status).toBe('held');

    const invRes = await query<{ id: string }>(
      `SELECT id FROM invoices WHERE order_id = $1`,
      [prepaid.body.order.id]
    );
    const payRes = await request(app)
      .post(`/api/finance/invoices/${invRes.rows[0].id}/pay`)
      .set('Authorization', `Bearer ${distToken}`);
    expect(payRes.status).toBe(200);
    expect(payRes.body.orderReleased).toBe(true);

    // 3. cash-on-delivery clears immediately
    const cod = await request(app)
      .post('/api/orders')
      .set('Authorization', `Bearer ${distToken}`)
      .send({ retailerId: 'ret_05', items: [{ sku: 'CH-ORSL-200ML', quantity: 10 }] });
    expect(cod.status).toBe(201);
    expect(cod.body.order.status).toBe('approved');
  });

  it('handles blocked credit order -> exception request -> atomic approval & stock deduction', async () => {
    // ret_03: limit 50,000, outstanding 38,600; 60 * 245 = 14,700 -> projected 53,300 > 50,000
    const blocked = await request(app)
      .post('/api/orders')
      .set('Authorization', `Bearer ${distToken}`)
      .send({ retailerId: 'ret_03', items: [{ sku: 'DB-HONEY-500G', quantity: 60 }] });
    expect(blocked.status).toBe(201);
    expect(blocked.body.order.status).toBe('held');
    expect(blocked.body.order.holdReason).toContain('Credit Limit Exceeded');

    const reqEx = await request(app)
      .post('/api/exceptions/request')
      .set('Authorization', `Bearer ${retToken}`)
      .send({
        orderId: blocked.body.order.id,
        reason: 'Bank NEFT settlement confirmed by branch manager',
      });
    expect(reqEx.status).toBe(200);

    const appEx = await request(app)
      .post('/api/exceptions/approve')
      .set('Authorization', `Bearer ${distToken}`)
      .send({ exceptionId: reqEx.body.exception.id });
    expect(appEx.status).toBe(200);
    expect(appEx.body.order.status).toBe('approved');
    expect(appEx.body.exception.approvedBy).toBe('distributor@channelpro.demo');

    const batchRes = await query<{ quantity: number }>(
      `SELECT quantity FROM stock_batches WHERE sku = 'DB-HONEY-500G'`
    );
    expect(Number(batchRes.rows[0].quantity)).toBe(35); // 95 - 60
  });

  it('prevents overselling and negative stock under concurrent dispatch', async () => {
    // CH-NICO-4MG starts with 25 units in seed.sql. Two concurrent orders for 18 units each = 36 > 25.
    const [resA, resB] = await Promise.all([
      request(app)
        .post('/api/orders')
        .set('Authorization', `Bearer ${distToken}`)
        .send({ retailerId: 'ret_04', items: [{ sku: 'CH-NICO-4MG', quantity: 18 }] }),
      request(app)
        .post('/api/orders')
        .set('Authorization', `Bearer ${distToken}`)
        .send({ retailerId: 'ret_01', items: [{ sku: 'CH-NICO-4MG', quantity: 18 }] }),
    ]);

    const statuses = [resA.status, resB.status].sort((a, b) => a - b);
    expect(statuses).toEqual([201, 409]);

    const stockRes = await query<{ total: string }>(
      `SELECT COALESCE(SUM(quantity), 0) AS total FROM stock_batches WHERE sku = 'CH-NICO-4MG'`
    );
    expect(Number(stockRes.rows[0].total)).toBe(7); // 25 - 18, never negative
  });

  it('records goods receipt shortfall discrepancy, batch, and IN ledger movement', async () => {
    const res = await request(app)
      .post('/api/goods-receipts/confirm')
      .set('Authorization', `Bearer ${whToken}`)
      .send({ receiptId: 'gr_1002', receivedQty: 185 });

    expect(res.status).toBe(200);
    expect(res.body.receipt.discrepancy).toBe(-15);
    expect(res.body.receipt.status).toBe('discrepancy_flagged');
    expect(res.body.newBalance).toBe(365); // 180 + 185

    const poRes = await query<{ status: string }>(
      `SELECT status FROM purchase_orders WHERE id = 'PO-MFG-902'`
    );
    expect(poRes.rows[0].status).toBe('verified');
  });

  it('computes accurate RMA batch totals and credit note amounts', async () => {
    // Seeded RMA-101 is already verified (ret_01, GC-SOAP-75G, qty 12, unit_price 140 -> 1680)
    const rma2 = await request(app)
      .post('/api/returns')
      .set('Authorization', `Bearer ${retToken}`)
      .send({ retailerId: 'ret_01', sku: 'GC-HIT-400ML', quantity: 3, reason: 'Broken spray nozzle' });
    expect(rma2.status).toBe(201);

    const ver2 = await request(app)
      .post(`/api/returns/${rma2.body.returnRequest.id}/verify`)
      .set('Authorization', `Bearer ${whToken}`);
    expect(ver2.status).toBe(200);

    // mfg_01 supplies both GC-SOAP-75G (12 * 140 = 1680) and GC-HIT-400ML (3 * 230 = 690) -> 2370
    const batchRes = await request(app)
      .post('/api/returns/batch')
      .set('Authorization', `Bearer ${whToken}`)
      .send({ manufacturerId: 'mfg_01' });
    expect(batchRes.status).toBe(201);
    expect(batchRes.body.batch.itemCount).toBe(15);
    expect(batchRes.body.batch.totalValue).toBe(2370);

    const shipRes = await request(app)
      .post(`/api/returns/batches/${batchRes.body.batch.id}/ship`)
      .set('Authorization', `Bearer ${whToken}`);
    expect(shipRes.status).toBe(200);
    expect(shipRes.body.batch.status).toBe('shipped');

    const cnRes = await request(app)
      .post(`/api/returns/batches/${batchRes.body.batch.id}/credit-note`)
      .set('Authorization', `Bearer ${mfgToken}`);
    expect(cnRes.status).toBe(201);
    expect(cnRes.body.creditNote.amount).toBe(2370);
    expect(cnRes.body.batch.status).toBe('reconciled');
  });
});
