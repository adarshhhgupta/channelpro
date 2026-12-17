import request from 'supertest';
import { beforeAll, describe, expect, it } from 'vitest';

let app: import('express').Express;
const tokens: Record<string, string> = {};
const today = () => new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10);

describe('ChannelPro books API (Memory Store)', () => {
  beforeAll(async () => {
    delete process.env.DATABASE_URL;
    app = (await import('../server')).app;
    for (const role of ['distributor', 'retailer', 'warehouse_staff', 'manufacturer']) {
      const res = await request(app).post('/api/auth/demo-login').send({ role });
      tokens[role] = res.body.token;
    }
  });

  const auth = (role: string) => ({ Authorization: `Bearer ${tokens[role]}` });

  it('runs the books end to end in memory mode', async () => {
    const overview = await request(app).get('/api/books/reports/overview').set(auth('distributor'));
    expect(overview.status).toBe(200);
    expect(overview.body.trialBalanced).toBe(true);
    expect(overview.body.receivables).toBeGreaterThan(0);

    const receipt = await request(app)
      .post('/api/books/commands/receipt')
      .set(auth('distributor'))
      .send({ retailerId: 'ret_04', amount: 1000000, mode: 'bank', date: today(), bankRef: 'UTR-MEM-1' });
    expect(receipt.status).toBe(201);
    expect(receipt.body.result.allocations[0].invoiceId).toBe('INV-8790');

    const dup = await request(app)
      .post('/api/books/commands/receipt')
      .set(auth('distributor'))
      .send({ retailerId: 'ret_04', amount: 1000, mode: 'bank', date: today(), bankRef: 'UTR-MEM-1' });
    expect(dup.status).toBe(409);

    const tb = await request(app).get('/api/books/reports/trialBalance').set(auth('distributor'));
    expect(tb.body.balanced).toBe(true);

    const ledger = await request(app).get('/api/books/reports/ledger').query({ ledger: 'party:ret_04' }).set(auth('distributor'));
    expect(ledger.status).toBe(200);
    expect(ledger.body.lines.length).toBeGreaterThanOrEqual(2);

    const bank = await request(app)
      .post('/api/books/reports/bankMatch')
      .set(auth('distributor'))
      .send({ csv: 'Date,Narration,Ref,Credit\n2026-12-01,NEFT VENKATESH ENTERPRISES,UTR-MEM-2,24600' });
    expect(bank.status).toBe(200);
    expect(bank.body.matches[0].retailerId).toBe('ret_04');
  });

  it('rejects unknown commands and validation errors cleanly', async () => {
    const unknown = await request(app).post('/api/books/commands/dropTables').set(auth('distributor')).send({});
    expect(unknown.status).toBe(404);
    const bad = await request(app)
      .post('/api/books/commands/journal')
      .set(auth('distributor'))
      .send({ date: today(), narration: 'x', entries: [{ ledger: 'Rent', debit: 5, credit: 0 }, { ledger: 'Cash', debit: 0, credit: 4 }] });
    expect(bad.status).toBe(400);
    expect(bad.body.error).toMatch(/equal/);
  });
});
