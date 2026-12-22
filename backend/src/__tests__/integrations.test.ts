import { createHmac } from 'node:crypto';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

/** The real services are replaced by a small local server that answers the way they do. */
const hasPg = Boolean(process.env.DATABASE_URL?.trim());
const links = new Map<string, any>();
const calls: { method: string; url: string; body: any }[] = [];
let failNext = 0;
const fake = http.createServer((req, res) => {
  let raw = '';
  req.on('data', (d) => (raw += d));
  req.on('end', () => {
    const body = raw ? JSON.parse(raw) : null;
    calls.push({ method: req.method!, url: req.url!, body });
    const send = (s: number, b: unknown) => { res.writeHead(s, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(b)); };
    if (failNext > 0) { failNext -= 1; return send(503, {}); }
    if (req.url!.startsWith('/rzp')) {
      if (req.headers.authorization !== `Basic ${Buffer.from('rzp_test_abcdef123:goodsecret').toString('base64')}`) return send(401, { error: { description: 'Authentication failed' } });
      const path = req.url!.slice(4);
      if (path.startsWith('/payments')) return send(200, { items: [] });
      if (path === '/payment_links') {
        const l = { id: `plink_${links.size + 1}x${Math.random().toString(36).slice(2, 8)}`, status: 'created', amount: body.amount, short_url: `https://rzp.io/i/${links.size + 1}`, payments: null };
        links.set(l.id, l);
        return send(200, l);
      }
      const m = /^\/payment_links\/([^/]+)(\/cancel)?$/.exec(path)!;
      const l = links.get(m[1]);
      if (m[2]) l.status = 'cancelled';
      return send(200, l);
    }
    if (req.url!.includes('/messages')) return send(200, { messages: [{ id: 'out' }] });
    return send(200, { display_phone_number: '+91 80000 00000', verified_name: 'Test' });
  });
});

describe(`Online payments and WhatsApp (${hasPg ? 'PostgreSQL' : 'Memory'})`, () => {
  let app: import('express').Express;
  let drain: () => Promise<number>;
  let reconcile: (t: string) => Promise<number>;
  const tag = Math.random().toString(36).slice(2, 8);
  let seq = 0;
  const phone = () => `9${String(Date.now()).slice(-6)}${String(100 + seq++)}`;

  beforeAll(async () => {
    await new Promise<void>((r) => fake.listen(0, r));
    const base = `http://127.0.0.1:${(fake.address() as AddressInfo).port}`;
    process.env.RAZORPAY_API_URL = `${base}/rzp`;
    process.env.WHATSAPP_API_URL = `${base}/wa`;
    process.env.API_RATE_LIMIT_MAX = '5000';
    if (hasPg) await (await import('../db/migrate')).runMigrations();
    app = (await import('../server')).app;
    drain = (await import('../ops/outbox')).drainOutbox;
    reconcile = (await import('../integrations/service')).reconcilePayments;
  });
  afterAll(async () => {
    fake.close();
    if (hasPg) await (await import('../lib/pg')).closePool();
  });

  /** A distributor with one product, one shop with a login, and one unpaid ₹1,400 bill. */
  async function setup() {
    const su = await request(app).post('/api/ws/signup').send({ companyName: 'Pay Test', ownerName: 'Owner', email: `p${seq}-${tag}-${Date.now()}@example.com`, password: 'Secret123', phone: phone(), city: 'Mysuru' });
    expect(su.status).toBe(201);
    const auth = { Authorization: `Bearer ${su.body.token}` };
    const act = async (name: string, body: object, h: Record<string, string> = auth) => {
      const r = await request(app).post(`/api/ws/actions/${name}`).set(h).send(body);
      if (r.status !== 200) throw new Error(`${name}: ${r.status} ${r.body.error}`);
      return r.body.result;
    };
    const wh = await act('saveWarehouse', { name: 'Main', capacity: 10000 });
    const soap = await act('saveProduct', { sku: 'SOAP', name: 'Cinthol Soap', sellingPrice: 14000, costPrice: 11200 });
    const honey = await act('saveProduct', { sku: 'HONEY', name: 'Dabur Honey 500g', sellingPrice: 24500, costPrice: 19600 });
    await act('stockIn', { productId: soap.id, warehouseId: wh.id, qty: 500 });
    const shopPhone = phone();
    const shop = await act('saveRetailer', { shopName: 'Krishna Stores', phone: shopPhone });
    const login = await act('grantLogin', { role: 'retailer', refId: shop.id });
    const order = await act('createOrder', { retailerId: shop.id, items: [{ productId: soap.id, qty: 10 }] });
    const approved = await act('approveOrder', { id: order.id });
    const rl = await request(app).post('/api/ws/pin-login').send({ code: su.body.view.tenant.code, phone: shopPhone, pin: login.pin });
    const shopAuth = { Authorization: `Bearer ${rl.body.token}` };
    const state = async () => (await request(app).get('/api/ws/state').set(auth)).body;
    return { auth, act, shopAuth, shop, shopPhone, soap, honey, wh, invoiceId: approved.invoiceId as string, tenantId: su.body.view.tenant.id as string, state };
  }
  const connectRzp = async (auth: Record<string, string>) => {
    const r = await request(app).put('/api/ws/integrations/razorpay').set(auth).send({ keyId: 'rzp_test_abcdef123', keySecret: 'goodsecret' });
    expect(r.status).toBe(200);
    return r.body.showOnce.webhookSecret as string;
  };
  const hook = (tenantId: string, secret: string, body: object, eventId?: string) => {
    const raw = JSON.stringify(body);
    const q = request(app).post(`/api/webhooks/razorpay/${tenantId}`).set('Content-Type', 'application/json').set('x-razorpay-signature', createHmac('sha256', secret).update(raw).digest('hex'));
    return (eventId ? q.set('x-razorpay-event-id', eventId) : q).send(raw);
  };
  const paidEvent = (linkId: string, payId: string, amount: number) => ({ event: 'payment_link.paid', payload: { payment_link: { entity: { id: linkId } }, payment: { entity: { id: payId, amount, status: 'captured', currency: 'INR' } } } });

  it('refuses wrong keys and never shows the secret again', async () => {
    const s = await setup();
    const bad = await request(app).put('/api/ws/integrations/razorpay').set(s.auth).send({ keyId: 'rzp_test_abcdef123', keySecret: 'wrongsecret' });
    expect(bad.status).toBe(400);
    expect(bad.body.error).toContain('Authentication failed');
    await connectRzp(s.auth);
    const list = await request(app).get('/api/ws/integrations').set(s.auth);
    expect(JSON.stringify(list.body)).not.toContain('goodsecret');
    expect((await request(app).get('/api/ws/integrations').set(s.shopAuth)).status).toBe(403);
  });

  it('takes a payment once, however many times and however simultaneously it is reported', async () => {
    const s = await setup();
    expect((await request(app).post('/api/ws/payments/link').set(s.shopAuth).send({ invoiceId: s.invoiceId })).status).toBe(409);
    const secret = await connectRzp(s.auth);
    const link = await request(app).post('/api/ws/payments/link').set(s.shopAuth).send({ invoiceId: s.invoiceId });
    expect(link.body).toMatchObject({ amount: 140000, url: expect.stringContaining('https://') });
    const again = await request(app).post('/api/ws/payments/link').set(s.shopAuth).send({ invoiceId: s.invoiceId });
    expect(again.body.url).toBe(link.body.url);

    const id = (await s.state()).paymentLinks[0].id;
    const ev = paidEvent(id, `pay_${tag}A`, 140000);
    expect((await hook(s.tenantId, 'wrong', ev)).status).toBe(401);
    expect((await s.state()).payments).toHaveLength(0);

    // Ten copies at once: five with the same event id, five with different ones.
    const all = await Promise.all(Array.from({ length: 10 }, (_, i) => hook(s.tenantId, secret, ev, i < 5 ? 'evt_same' : `evt_${i}`)));
    expect(all.every((r) => r.status === 200)).toBe(true);
    const v = await s.state();
    expect(v.payments).toHaveLength(1);
    expect(v.payments[0]).toMatchObject({ amount: 140000, mode: 'online', status: 'deposited' });
    expect(v.invoices[0].outstanding).toBe(0);
    expect((await request(app).post('/api/ws/payments/link').set(s.shopAuth).send({ invoiceId: s.invoiceId })).body.error).toContain('already paid');
  });

  it('does not book failed payments or payments for links it did not make', async () => {
    const s = await setup();
    const secret = await connectRzp(s.auth);
    await request(app).post('/api/ws/payments/link').set(s.auth).send({ invoiceId: s.invoiceId });
    const id = (await s.state()).paymentLinks[0].id;
    const failed = paidEvent(id, 'pay_failed', 140000);
    failed.payload.payment.entity.status = 'failed';
    expect((await hook(s.tenantId, secret, failed)).status).toBe(200);
    expect((await hook(s.tenantId, secret, paidEvent('plink_other', 'pay_other', 5000))).status).toBe(200);
    expect((await s.state()).payments).toHaveLength(0);
  });

  it('finds a payment whose webhook was lost, and a late webhook then changes nothing', async () => {
    const s = await setup();
    const secret = await connectRzp(s.auth);
    await request(app).post('/api/ws/payments/link').set(s.auth).send({ invoiceId: s.invoiceId });
    const id = (await s.state()).paymentLinks[0].id;
    Object.assign(links.get(id), { status: 'paid', payments: [{ payment_id: `pay_${tag}B`, amount: 140000, status: 'captured' }] });
    const realNow = Date.now;
    Date.now = () => realNow() + 200_000;
    try {
      expect(await reconcile(s.tenantId)).toBe(1);
      expect(await reconcile(s.tenantId)).toBe(0);
    } finally {
      Date.now = realNow;
    }
    await hook(s.tenantId, secret, paidEvent(id, `pay_${tag}B`, 140000));
    expect((await s.state()).payments).toHaveLength(1);
  });

  it('closes the old payment page when the amount due changes', async () => {
    const s = await setup();
    await connectRzp(s.auth);
    await request(app).post('/api/ws/payments/link').set(s.auth).send({ invoiceId: s.invoiceId });
    const old = (await s.state()).paymentLinks[0].id;
    await s.act('recordPayment', { retailerId: s.shop.id, amount: 40000, mode: 'cash' });
    expect((await request(app).post('/api/ws/payments/link').set(s.auth).send({ invoiceId: s.invoiceId })).body.amount).toBe(100000);
    await drain();
    expect(links.get(old).status).toBe('cancelled');
  });

  it('keeps shops and distributors apart', async () => {
    const a = await setup();
    const b = await setup();
    const secret = await connectRzp(a.auth);
    await connectRzp(b.auth);
    expect((await request(app).post('/api/ws/payments/link').set(b.shopAuth).send({ invoiceId: a.invoiceId })).status).toBe(404);
    // A's secret must not work on B's address.
    expect((await hook(b.tenantId, secret, paidEvent('x', 'y', 100))).status).toBe(401);
  });

  describe('WhatsApp', () => {
    const appSecret = 'a'.repeat(32);
    const connectWa = async (auth: Record<string, string>) => {
      const r = await request(app).put('/api/ws/integrations/whatsapp').set(auth).send({ phoneNumberId: '123456789', accessToken: 'token_that_is_long_enough_1234', appSecret });
      expect(r.status).toBe(200);
      return r.body.showOnce.verifyToken as string;
    };
    const send = (tenantId: string, from: string, text: string, id: string, secret = appSecret) => {
      const raw = JSON.stringify({ entry: [{ changes: [{ value: { metadata: { phone_number_id: '123456789' }, messages: [{ id, from, timestamp: '1766000000', type: 'text', text: { body: text } }] } }] }] });
      return request(app).post(`/api/webhooks/whatsapp/${tenantId}`).set('Content-Type', 'application/json').set('x-hub-signature-256', `sha256=${createHmac('sha256', secret).update(raw).digest('hex')}`).send(raw);
    };

    it('answers Meta\'s address check only with the right token', async () => {
      const s = await setup();
      const token = await connectWa(s.auth);
      const ok = await request(app).get(`/api/webhooks/whatsapp/${s.tenantId}`).query({ 'hub.mode': 'subscribe', 'hub.verify_token': token, 'hub.challenge': '777' });
      expect(ok.text).toBe('777');
      expect((await request(app).get(`/api/webhooks/whatsapp/${s.tenantId}`).query({ 'hub.verify_token': 'no', 'hub.challenge': '777' })).status).toBe(403);
    });

    it('turns a message into one order and replies once, even if delivered three times', async () => {
      const s = await setup();
      await connectWa(s.auth);
      expect((await send(s.tenantId, `91${s.shopPhone}`, 'hi', 'm0', 'b'.repeat(32))).status).toBe(401);
      const before = calls.length;
      await Promise.all([1, 2, 3].map(() => send(s.tenantId, `91${s.shopPhone}`, 'bhaiya 10 cinthol soap aur 5 dabur honey bhejo', 'wamid.1')));
      const v = await s.state();
      const placed = v.orders.filter((o: any) => o.status === 'placed');
      expect(placed).toHaveLength(1);
      expect(placed[0].items.map((i: any) => [i.productId, i.qty])).toEqual([[s.soap.id, 10], [s.honey.id, 5]]);
      expect(v.messages[0]).toMatchObject({ status: 'ordered', orderId: placed[0].id });
      while (await drain());
      const replies = calls.slice(before).filter((c) => c.url.includes('/messages') && c.body.to === `91${s.shopPhone}`);
      expect(replies).toHaveLength(1);
      expect(replies[0].body.text.body).toContain(placed[0].number);
    });

    it('asks a person instead of guessing, and does not take orders from strangers', async () => {
      const s = await setup();
      await connectWa(s.auth);
      await send(s.tenantId, `91${s.shopPhone}`, 'kuch samaan bhej do jaldi', 'wamid.2');
      await send(s.tenantId, '919999900000', '10 soap', 'wamid.3');
      const v = await s.state();
      expect(v.orders.filter((o: any) => o.status === 'placed')).toHaveLength(0);
      expect(v.messages.map((m: any) => m.status).sort()).toEqual(['needs_review', 'unknown_sender']);
    });

    it('retries a reply while WhatsApp is down', async () => {
      const s = await setup();
      await connectWa(s.auth);
      while (await drain());
      await send(s.tenantId, `91${s.shopPhone}`, '4 soap', 'wamid.4');
      failNext = 1;
      await drain();
      const { activeOps } = await import('../ops/ops.store');
      expect((await activeOps.outboxStats()).pending).toBeGreaterThanOrEqual(1);
    });
  });

  describe('reliability of everyday actions', () => {
    it('a repeated tap books one payment; a new tap books another', async () => {
      const s = await setup();
      const tap = (key: string, amount = 10000) => request(app).post('/api/ws/actions/recordPayment').set(s.auth).set('Idempotency-Key', key).send({ retailerId: s.shop.id, amount, mode: 'cash' });
      const r = await Promise.all([tap('key-00001'), tap('key-00001'), tap('key-00001')]);
      expect(new Set(r.map((x) => x.body.result.id)).size).toBe(1);
      await tap('key-00002');
      expect((await s.state()).payments).toHaveLength(2);
      const reused = await request(app).post('/api/ws/actions/addExpense').set(s.auth).set('Idempotency-Key', 'key-00001').send({ category: 'x', amount: 5 });
      expect(reused.status).toBe(409);
    });

    it('never sells the same stock twice under load', async () => {
      const s = await setup(); // 490 soaps left
      const ids: string[] = [];
      for (let i = 0; i < 12; i++) ids.push((await s.act('createOrder', { retailerId: s.shop.id, items: [{ productId: s.soap.id, qty: 100 }] })).id);
      const r = await Promise.all(ids.map((id) => request(app).post('/api/ws/actions/approveOrder').set(s.auth).send({ id, override: true })));
      expect(r.filter((x) => x.status === 200)).toHaveLength(4);
      expect(r.filter((x) => x.status === 409)).toHaveLength(8);
      const v = await s.state();
      expect(v.products.find((p: any) => p.id === s.soap.id).stock).toBe(90);
      expect(new Set(v.invoices.map((i: any) => i.number)).size).toBe(5);
    });

    it('records who changed a price, without secrets, in a trail that checks out', async () => {
      const s = await setup();
      await s.act('saveProduct', { id: s.soap.id, sku: 'SOAP', name: 'Cinthol Soap', sellingPrice: 15000, costPrice: 11200 });
      const a = await request(app).get('/api/ws/audit').set(s.auth);
      const last = a.body.entries[0];
      expect(last).toMatchObject({ actorName: 'Owner', action: 'saveProduct' });
      expect(last.detail.changes[0].fields.sellingPrice).toEqual([14000, 15000]);
      expect(JSON.stringify(a.body)).not.toMatch(/\$2[aby]\$/);
      const check = await request(app).get('/api/ws/audit/verify').set(s.auth);
      expect(check.body.ok).toBe(true);
      expect((await request(app).get('/api/ws/audit').set(s.shopAuth)).status).toBe(403);
      if (hasPg) {
        const { query } = await import('../lib/pg');
        await expect(query(`UPDATE ws_audit SET actor_name = 'x' WHERE tenant_id = $1`, [s.tenantId])).rejects.toThrow('cannot be changed');
      }
    });
  });

  it('plans and sends delivery routes, and answers questions without a language model', async () => {
    const s = await setup();
    const van = (await s.act('addStaff', { name: 'Ravi', category: 'delivery', phone: phone() })).account;
    const order = (await s.state()).orders[0];
    const body = { warehouseId: s.wh.id, staffIds: [van.id], orderIds: [order.id] };
    expect((await request(app).post('/api/ws/routes/plan').set(s.auth).send(body)).body.error).toContain('map location');
    await s.act('saveWarehouse', { id: s.wh.id, name: 'Main', capacity: 10000, lat: 13.02, lng: 77.51 });
    expect((await request(app).post('/api/ws/routes/plan').set(s.auth).send(body)).body.missingLocation).toHaveLength(1);
    await s.act('setShopLocation', { id: s.shop.id, lat: 12.97, lng: 77.57 });
    const plan = await request(app).post('/api/ws/routes/plan').set(s.auth).send(body);
    expect(plan.body.routes[0]).toMatchObject({ staffId: van.id, stops: [{ orderId: order.id }] });
    await s.act('dispatchRoutes', { routes: plan.body.routes.map((r: any) => ({ staffId: r.staffId, orderIds: r.stops.map((x: any) => x.orderId) })) });
    expect((await s.state()).orders[0]).toMatchObject({ status: 'out_for_delivery', routeSeq: 1 });

    const q = await request(app).post('/api/ws/ask').set(s.auth).send({ question: 'which shops owe money' });
    expect(q.body).toMatchObject({ via: 'live', topic: 'dues' });
    expect(q.body.rows[0][0]).toBe('Krishna Stores');
    for (const p of ['forecast', 'risk']) expect((await request(app).get(`/api/ws/insights/${p}`).set(s.auth)).status).toBe(200);
  });
});
