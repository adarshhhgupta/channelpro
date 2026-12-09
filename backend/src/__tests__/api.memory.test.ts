import request from 'supertest';
import { beforeAll, describe, expect, it } from 'vitest';

let app: import('express').Express;
let distToken = '';
let retToken = '';
let whToken = '';
let mfgToken = '';

describe('ChannelPro API (Memory Store)', () => {
  beforeAll(async () => {
    delete process.env.DATABASE_URL;
    const mod = await import('../server');
    app = mod.app;

    const distLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'distributor@channelpro.demo', password: 'DemoDist!2026' });
    distToken = distLogin.body.token;

    const retLogin = await request(app)
      .post('/api/auth/demo-login')
      .send({ role: 'retailer' });
    retToken = retLogin.body.token;

    const whLogin = await request(app)
      .post('/api/auth/demo-login')
      .send({ role: 'warehouse_staff' });
    whToken = whLogin.body.token;

    const mfgLogin = await request(app)
      .post('/api/auth/demo-login')
      .send({ role: 'manufacturer' });
    mfgToken = mfgLogin.body.token;
  });

  it('reports memory mode on /api/health', async () => {
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('healthy');
    expect(res.body.store).toBe('memory');
  });

  it('rejects unauthenticated requests and invalid logins', async () => {
    const unauth = await request(app).get('/api/orders');
    expect(unauth.status).toBe(401);

    const badPass = await request(app)
      .post('/api/auth/login')
      .send({ email: 'distributor@channelpro.demo', password: 'wrong-password' });
    expect(badPass.status).toBe(401);
  });

  it('enforces role guards and retailer order scoping', async () => {
    const approveAttempt = await request(app)
      .post('/api/exceptions/approve')
      .set('Authorization', `Bearer ${retToken}`)
      .send({ exceptionId: 'EX-401' });
    expect(approveAttempt.status).toBe(403);

    const receiptAttempt = await request(app)
      .post('/api/goods-receipts/confirm')
      .set('Authorization', `Bearer ${retToken}`)
      .send({ receiptId: 'gr_1002', receivedQty: 185 });
    expect(receiptAttempt.status).toBe(403);

    const scopedOrders = await request(app)
      .get('/api/orders?retailerId=ret_03')
      .set('Authorization', `Bearer ${retToken}`);
    expect(scopedOrders.status).toBe(200);
    expect(scopedOrders.body.orders.every((o: { retailerId: string }) => o.retailerId === 'ret_01')).toBe(
      true
    );
  });

  it('evaluates payment gate modes and exception approval in memory mode', async () => {
    const cod = await request(app)
      .post('/api/orders')
      .set('Authorization', `Bearer ${distToken}`)
      .send({ retailerId: 'ret_05', items: [{ sku: 'CH-ORSL-200ML', quantity: 10 }] });
    expect(cod.status).toBe(201);
    expect(cod.body.order.status).toBe('approved');

    const prepaid = await request(app)
      .post('/api/orders')
      .set('Authorization', `Bearer ${distToken}`)
      .send({ retailerId: 'ret_02', items: [{ sku: 'CH-ORSL-200ML', quantity: 10 }] });
    expect(prepaid.status).toBe(201);
    expect(prepaid.body.order.status).toBe('held');

    const overLimit = await request(app)
      .post('/api/orders')
      .set('Authorization', `Bearer ${distToken}`)
      .send({ retailerId: 'ret_03', items: [{ sku: 'DB-HONEY-500G', quantity: 60 }] });
    expect(overLimit.status).toBe(201);
    expect(overLimit.body.order.status).toBe('held');
    expect(overLimit.body.order.holdReason).toContain('Credit Limit Exceeded');

    const shortEx = await request(app)
      .post('/api/exceptions/request')
      .set('Authorization', `Bearer ${distToken}`)
      .send({ orderId: overLimit.body.order.id, reason: 'too short' });
    expect(shortEx.status).toBe(400);

    const reqEx = await request(app)
      .post('/api/exceptions/request')
      .set('Authorization', `Bearer ${distToken}`)
      .send({
        orderId: overLimit.body.order.id,
        reason: 'Loyal customer RTGS transfer initiated today',
      });
    expect(reqEx.status).toBe(200);

    const appEx = await request(app)
      .post('/api/exceptions/approve')
      .set('Authorization', `Bearer ${distToken}`)
      .send({ exceptionId: reqEx.body.exception.id });
    expect(appEx.status).toBe(200);
    expect(appEx.body.order.status).toBe('approved');
  });

  it('supports goods receipt shortfall and full RMA credit note cycle', async () => {
    const grRes = await request(app)
      .post('/api/goods-receipts/confirm')
      .set('Authorization', `Bearer ${whToken}`)
      .send({ receiptId: 'gr_1002', receivedQty: 185 });
    expect(grRes.status).toBe(200);
    expect(grRes.body.receipt.discrepancy).toBe(-15);
    expect(grRes.body.receipt.status).toBe('discrepancy_flagged');

    const rma = await request(app)
      .post('/api/returns')
      .set('Authorization', `Bearer ${retToken}`)
      .send({ retailerId: 'ret_01', sku: 'GC-SOAP-75G', quantity: 5, reason: 'Crushed carton' });
    expect(rma.status).toBe(201);

    const verified = await request(app)
      .post(`/api/returns/${rma.body.returnRequest.id}/verify`)
      .set('Authorization', `Bearer ${whToken}`);
    expect(verified.status).toBe(200);
    expect(verified.body.returnRequest.status).toBe('verified');

    const batched = await request(app)
      .post('/api/returns/batch')
      .set('Authorization', `Bearer ${whToken}`)
      .send({ manufacturerId: 'mfg_01' });
    expect(batched.status).toBe(201);
    expect(batched.body.batch.totalValue).toBeGreaterThan(0);

    const shipped = await request(app)
      .post(`/api/returns/batches/${batched.body.batch.id}/ship`)
      .set('Authorization', `Bearer ${whToken}`);
    expect(shipped.status).toBe(200);
    expect(shipped.body.batch.status).toBe('shipped');

    const cn = await request(app)
      .post(`/api/returns/batches/${batched.body.batch.id}/credit-note`)
      .set('Authorization', `Bearer ${mfgToken}`);
    expect(cn.status).toBe(201);
    expect(cn.body.creditNote.amount).toBe(batched.body.batch.totalValue);
  });
});
