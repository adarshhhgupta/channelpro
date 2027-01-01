import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { runMigrations } from '../db/migrate';
import { runSeed } from '../db/seed';
import { closePool, query } from '../lib/pg';

const hasPg = Boolean(process.env.DATABASE_URL && process.env.DATABASE_URL.trim().length > 0);
const describePg = hasPg ? describe : describe.skip;

describePg('ChannelPro books API (PostgreSQL Integration)', () => {
  let app: import('express').Express;
  const tokens: Record<string, string> = {};
  const auth = (role: string) => ({ Authorization: `Bearer ${tokens[role]}` });
  const today = () => new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10);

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

  it('serves a balanced trial balance and the seeded day book', async () => {
    const tb = await request(app).get('/api/books/reports/trialBalance').set(auth('distributor'));
    expect(tb.status).toBe(200);
    expect(tb.body.balanced).toBe(true);
    const db = await request(app).get('/api/books/reports/dayBook').set(auth('distributor'));
    const numbers = db.body.vouchers.map((v: { number: string }) => v.number);
    expect(numbers).toEqual(expect.arrayContaining(['INV-8801', 'INV-8750']));
    expect(db.body.vouchers.some((v: { type: string; derived: boolean }) => v.type === 'receipt' && !v.derived)).toBe(true);
  });

  it('records a bill-wise receipt, persists entries and marks the invoice paid', async () => {
    const res = await request(app)
      .post('/api/books/commands/receipt')
      .set(auth('distributor'))
      .send({ retailerId: 'ret_01', amount: 1240000, mode: 'upi', date: today() });
    expect(res.status).toBe(201);
    expect(res.body.result.allocations).toEqual([{ invoiceId: 'INV-8801', amount: 1240000 }]);
    expect(res.body.effects).toContain('invoice.paid');

    const inv = await query<{ status: string }>(`SELECT status FROM invoices WHERE id = 'INV-8801'`);
    expect(inv.rows[0].status).toBe('paid');
    const lines = await query<{ ledger: string; debit: string; credit: string }>(
      `SELECT ledger, debit, credit FROM voucher_entries WHERE voucher_id = $1 ORDER BY line_no`,
      [res.body.result.id]
    );
    expect(lines.rows.map((l) => [l.ledger, Number(l.debit), Number(l.credit)])).toEqual([
      ['UPI Collections', 1240000, 0],
      ['party:ret_01', 0, 1240000],
    ]);
    const audit = await query(`SELECT 1 FROM books_audit_log WHERE entity_id = $1`, [res.body.result.number]);
    expect(audit.rowCount).toBe(1);

    const bw = await request(app).get('/api/books/reports/billwise').query({ retailerId: 'ret_01' }).set(auth('distributor'));
    expect(bw.body.totalOutstanding).toBe(0);
  });

  it('refuses unbalanced vouchers at the database level as well', async () => {
    await expect(
      query(`
        BEGIN;
        INSERT INTO vouchers (id, number, type, date, amount, created_by) VALUES ('v_bad', 'JRN/BAD/1', 'journal', CURRENT_DATE, 100, 'test');
        INSERT INTO voucher_entries (voucher_id, line_no, ledger, debit, credit) VALUES ('v_bad', 1, 'Rent', 100, 0);
        COMMIT;`)
    ).rejects.toThrow(/not balanced/);
    await query('ROLLBACK').catch(() => undefined);
    await expect(query(`UPDATE books_audit_log SET summary = 'x'`)).rejects.toThrow(/append-only/);
  });

  it('locks a period and blocks back-dated vouchers', async () => {
    const lock = await request(app).post('/api/books/commands/periodLock').set(auth('distributor')).send({ lockedUntil: today() });
    expect(lock.status).toBe(201);
    const res = await request(app)
      .post('/api/books/commands/journal')
      .set(auth('distributor'))
      .send({ date: today(), narration: 'late entry', entries: [{ ledger: 'Rent', debit: 100, credit: 0 }, { ledger: 'Cash', debit: 0, credit: 100 }] });
    expect(res.status).toBe(423);
  });

  it('writes off damaged stock through the stock ledger and cancels it back', async () => {
    const before = await query<{ total: string }>(`SELECT SUM(quantity) AS total FROM stock_batches WHERE sku = 'GC-SOAP-75G'`);
    const res = await request(app)
      .post('/api/books/commands/stockWriteOff')
      .set(auth('warehouse_staff'))
      .send({ sku: 'GC-SOAP-75G', qty: 1, unit: 'Carton', date: today(), reason: 'Rain damage' });
    expect(res.status).toBe(201);
    const after = await query<{ total: string }>(`SELECT SUM(quantity) AS total FROM stock_batches WHERE sku = 'GC-SOAP-75G'`);
    expect(Number(before.rows[0].total) - Number(after.rows[0].total)).toBe(24);
    const mv = await query(`SELECT 1 FROM stock_movements WHERE reference_type = 'adjustment' AND reference_id = $1`, [res.body.result.number]);
    expect(mv.rowCount).toBe(1);

    const cancel = await request(app)
      .post('/api/books/commands/cancel')
      .set(auth('distributor'))
      .send({ voucherId: res.body.result.id, reason: 'Found intact' });
    expect(cancel.status).toBe(201);
    const restored = await query<{ total: string }>(`SELECT SUM(quantity) AS total FROM stock_batches WHERE sku = 'GC-SOAP-75G'`);
    expect(Number(restored.rows[0].total)).toBe(Number(before.rows[0].total));
  });

  it('holds orders from credit-blocked parties for exception approval, and accepts alternate units', async () => {
    const res = await request(app)
      .post('/api/orders')
      .set(auth('distributor'))
      .send({ retailerId: 'ret_03', items: [{ sku: 'CH-ORSL-200ML', quantity: 1, unit: 'Case' }] });
    expect(res.status).toBe(201);
    expect(res.body.order.status).toBe('held');
    expect(res.body.creditCheck.status).toBe('block');
    expect(res.body.order.items[0].requestedQty).toBe(27);

    const ok = await request(app)
      .post('/api/orders')
      .set(auth('distributor'))
      .send({ retailerId: 'ret_05', items: [{ sku: 'GC-SOAP-75G', quantity: 1, unit: 'Carton' }] });
    expect(ok.body.order.items[0].requestedQty).toBe(24);
    expect(ok.body.order.status).toBe('approved');
  });

  it('imports parties then items, and keeps warehouse staff out of finance', async () => {
    const parties = await request(app)
      .post('/api/books/commands/importParties')
      .set(auth('distributor'))
      .send({ csv: 'id,name,city,payment_mode,credit_limit,credit_days\nret_new,Lakshmi Stores,Tumakuru,credit,30000,20' });
    expect(parties.status).toBe(201);
    const r = await query<{ name: string; credit_limit: string }>(`SELECT name, credit_limit FROM retailers WHERE id = 'ret_new'`);
    expect(r.rows[0]).toEqual({ name: 'Lakshmi Stores', credit_limit: '30000.00' });

    const bad = await request(app)
      .post('/api/books/commands/importItems')
      .set(auth('distributor'))
      .send({ csv: 'sku,name,unit_price,cost_price,gst_rate\nX-1,Thing,10,8,7' });
    expect(bad.status).toBe(422);

    const denied = await request(app).get('/api/books/reports/trialBalance').set(auth('warehouse_staff'));
    expect(denied.status).toBe(403);
    const stock = await request(app).get('/api/books/reports/stock').set(auth('warehouse_staff'));
    expect(stock.status).toBe(200);
    const retailer = await request(app).get('/api/books/reports/stock').set(auth('retailer'));
    expect(retailer.status).toBe(403);
  });

  it('exports Tally XML and a GST report', async () => {
    const xml = await request(app).get('/api/books/reports/tallyXml').set(auth('distributor'));
    expect(xml.status).toBe(200);
    expect(xml.headers['content-type']).toMatch(/xml/);
    expect(xml.text).toContain('<ENVELOPE>');
    // The bill in the sample data is two days old, so early in a month it belongs to the month before.
    const book = await request(app).get('/api/books/reports/dayBook').set(auth('distributor'));
    const bill = book.body.vouchers.find((v: { number: string }) => v.number === 'INV-8801');
    const gst = await request(app).get('/api/books/reports/gst').query({ month: bill.date.slice(0, 7) }).set(auth('distributor'));
    expect(gst.status).toBe(200);
    expect(gst.body.gstr1.b2b.length).toBeGreaterThan(0);
  });
});
