import request from 'supertest';
import { beforeAll, describe, expect, it } from 'vitest';

let app: import('express').Express;
const tokens: Record<string, string> = {};

describe('ChannelPro insights API (Memory Store)', () => {
  beforeAll(async () => {
    delete process.env.DATABASE_URL;
    app = (await import('../server')).app;
    for (const role of ['distributor', 'retailer', 'warehouse_staff', 'manufacturer']) {
      const res = await request(app).post('/api/auth/demo-login').send({ role });
      tokens[role] = res.body.token;
    }
  });

  const auth = (role: string) => ({ Authorization: `Bearer ${tokens[role]}` });

  it('returns forecasts for every SKU', async () => {
    const res = await request(app).get('/api/insights/forecast').set(auth('distributor'));
    expect(res.status).toBe(200);
    expect(res.body.forecasts.length).toBe(5);
    expect(res.body.forecasts[0].forecast).toHaveLength(4);
  });

  it('drafts reorders idempotently, hides drafts from manufacturers until approved', async () => {
    const plan = await request(app).get('/api/insights/reorder').set(auth('distributor'));
    expect(plan.status).toBe(200);
    const needing = plan.body.lines.filter((l: { needsReorder: boolean }) => l.needsReorder);
    expect(needing.length).toBeGreaterThan(0);

    const first = await request(app).post('/api/insights/reorder/drafts').set(auth('distributor')).send({});
    expect(first.status).toBe(201);
    expect(first.body.created.length).toBe(needing.length);
    const again = await request(app).post('/api/insights/reorder/drafts').set(auth('distributor')).send({});
    expect(again.body.created.length).toBe(0);

    const draftId = first.body.created[0].id;
    const mfgView = await request(app).get('/api/manufacturer/pos').set(auth('manufacturer'));
    expect(mfgView.body.purchaseOrders.some((p: { id: string }) => p.id === draftId)).toBe(false);

    const forbidden = await request(app).post(`/api/purchase-orders/${draftId}/approve`).set(auth('warehouse_staff'));
    expect(forbidden.status).toBe(403);
    const approved = await request(app).post(`/api/purchase-orders/${draftId}/approve`).set(auth('distributor'));
    expect(approved.status).toBe(200);
    expect(approved.body.purchaseOrder.status).toBe('sent');
    const twice = await request(app).post(`/api/purchase-orders/${draftId}/approve`).set(auth('distributor'));
    expect(twice.status).toBe(409);
  });

  it('lists clearance offers and applies them to orders', async () => {
    const offers = await request(app).get('/api/insights/clearance').set(auth('retailer'));
    expect(offers.status).toBe(200);
    const hit = offers.body.offers.find((o: { sku: string }) => o.sku === 'GC-HIT-400ML');
    expect(hit.discountPercent).toBe(12);

    const order = await request(app)
      .post('/api/orders')
      .set(auth('distributor'))
      .send({ retailerId: 'ret_05', items: [{ sku: 'GC-HIT-400ML', quantity: 10 }], applyClearance: true });
    expect(order.status).toBe(201);
    expect(order.body.order.totalAmount).toBe(2024);
  });

  it('parses a WhatsApp message into order lines', async () => {
    const res = await request(app)
      .post('/api/orders/parse-message')
      .set(auth('retailer'))
      .send({ text: '20 cinthol soap and 1 dozen honey' });
    expect(res.status).toBe(200);
    expect(res.body.lines.map((l: { sku: string }) => l.sku)).toEqual(['GC-SOAP-75G', 'DB-HONEY-500G']);
    const bad = await request(app).post('/api/orders/parse-message').set(auth('retailer')).send({});
    expect(bad.status).toBe(400);
  });

  it('builds the receivables report and logs simulated reminders', async () => {
    const report = await request(app).get('/api/finance/receivables').set(auth('distributor'));
    expect(report.status).toBe(200);
    expect(report.body.upiDemo).toBe(true);
    const due = report.body.invoices.find((i: { reminderPreview: string | null }) => i.reminderPreview);
    if (due) {
      const sent = await request(app).post(`/api/finance/receivables/${due.id}/remind`).set(auth('distributor'));
      expect(sent.status).toBe(201);
      expect(sent.body.reminder.channel).toBe('whatsapp-simulated');
      const log = await request(app).get('/api/finance/reminders').set(auth('distributor'));
      expect(log.body.reminders[0].invoiceId).toBe(due.id);
    }
    const retailerDenied = await request(app).get('/api/finance/receivables').set(auth('retailer'));
    expect(retailerDenied.status).toBe(403);
  });

  it('dispatches and delivers approved orders in order', async () => {
    const early = await request(app).post('/api/orders/PO-2214/deliver').set(auth('warehouse_staff'));
    expect(early.status).toBe(409);
    const d = await request(app).post('/api/orders/PO-2214/dispatch').set(auth('warehouse_staff'));
    expect(d.status).toBe(200);
    expect(d.body.order.status).toBe('dispatched');
    const v = await request(app).post('/api/orders/PO-2214/deliver').set(auth('warehouse_staff'));
    expect(v.body.order.status).toBe('delivered');
  });
});
