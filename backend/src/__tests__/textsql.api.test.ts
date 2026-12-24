import fs from 'fs';
import path from 'path';
import request from 'supertest';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { ALLOWED_RELATIONS } from '../textsql/schema';

vi.mock('../textsql/runner', async () => {
  const actual = await vi.importActual<typeof import('../textsql/runner')>('../textsql/runner');
  return { ...actual, runTenantQuery: vi.fn() };
});

import { runTenantQuery } from '../textsql/runner';

describe('text-to-SQL endpoint (generator and database mocked)', () => {
  let app: import('express').Express;
  let ownerToken = '';
  let staffToken = '';
  let ownerTenantId = '';
  const run = vi.mocked(runTenantQuery);

  beforeAll(async () => {
    process.env.ASSISTANT_KEY = 'test'; // paid AI is off by default
    process.env.LLM_DAILY_MAX = '1000';
    app = (await import('../server')).app;
    ({ owner: ownerToken, driver: staffToken, id: ownerTenantId } = await (await import('./sample')).saveSample());
  });

  beforeEach(() => {
    process.env.TEXT_TO_SQL_DATABASE_URL = 'postgresql://readonly@localhost/x';
    run.mockResolvedValue({ columns: ['n'], rows: [{ n: 3 }], truncated: false });
  });
  afterEach(() => {
    delete process.env.TEXT_TO_SQL_DATABASE_URL;
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  });

  const generator = (sql: unknown, ok = true) => vi.stubGlobal('fetch', vi.fn(async () => ({ ok, status: ok ? 200 : 500, json: async () => ({ sql }) })));
  const ask = (token: string, body: unknown = { question: 'how many products?' }) =>
    request(app).post('/api/ws/ask-data').set('Authorization', `Bearer ${token}`).send(body as object);

  it('runs a valid generated SELECT for the TOKEN tenant and returns rows', async () => {
    generator('SELECT count(*) AS n FROM tsql.products;');
    const res = await ask(ownerToken, { question: 'how many products?', tenantId: 'someone-else', tenant_id: 'x' });
    expect(res.status).toBe(200);
    expect(res.body.rows).toEqual([{ n: 3 }]);
    expect(res.body.sql).toBe('SELECT count(*) AS n FROM tsql.products');
    expect(run).toHaveBeenCalledWith(ownerTenantId, 'SELECT count(*) AS n FROM tsql.products');
  });

  it.each([
    ['multi-statement', 'select 1; drop table ws_records'],
    ['non-select', 'delete from tsql.products'],
    ['other table', 'select * from ws_accounts'],
    ['tenant-bypass attempt', "select set_config('app.tenant_id','other',false)"],
  ])('rejects %s SQL from the model and never touches the database', async (_name, sql) => {
    generator(sql);
    const res = await ask(ownerToken);
    expect(res.status).toBe(422);
    expect(run).not.toHaveBeenCalled();
  });

  it('is owner-only, auth-protected and off unless configured', async () => {
    generator('select 1');
    expect((await request(app).post('/api/ws/ask-data').send({ question: 'x' })).status).toBe(401);
    expect((await ask(staffToken)).status).toBe(403);
    delete process.env.TEXT_TO_SQL_DATABASE_URL;
    expect((await ask(ownerToken)).status).toBe(503);
    expect(run).not.toHaveBeenCalled();
  });

  it('never spends money on a visitor of the demo', async () => {
    const f = vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ sql: 'select 1', answer: 'paid' }) }));
    vi.stubGlobal('fetch', f);
    const { token } = (await request(app).post('/api/ws/demo').send({ id: 'visitoraskingthings', from: new Date().toISOString(), steps: [] })).body;
    expect((await ask(token)).status).toBe(503);
    for (const path of ['/api/ws/ask', '/api/ws/assistant/ask']) {
      for (const question of ['average order value by area last month', 'Explain how a distributor should set prices']) {
        const r = await request(app).post(path).set('Authorization', `Bearer ${token}`).send({ question });
        expect([r.status, r.body.via], question).toEqual([200, expect.stringMatching(/^(live|policy)$/)]);
      }
    }
    expect(f).not.toHaveBeenCalled();
    await request(app).post('/api/ws/assistant/ask').set('Authorization', `Bearer ${ownerToken}`).send({ question: 'Explain how a distributor should set prices' });
    expect(f).toHaveBeenCalledTimes(1); // a real account may
  });

  it('validates the question, handles generator failure and hides database errors', async () => {
    generator('select 1');
    expect((await ask(ownerToken, { question: '  ' })).status).toBe(400);
    expect((await ask(ownerToken, { question: 'x'.repeat(501) })).status).toBe(400);
    generator(null, false);
    expect((await ask(ownerToken)).status).toBe(503);
    generator('select 1 from tsql.products');
    run.mockRejectedValueOnce(new Error('relation "secret_internal" does not exist'));
    const res = await ask(ownerToken);
    expect(res.status).toBe(400);
    expect(JSON.stringify(res.body)).not.toContain('secret_internal');
  });
});

describe('allow-list matches the SQL file', () => {
  it('every allowed view is created in text_to_sql_readonly.sql and vice versa', () => {
    const sql = fs.readFileSync(path.resolve(__dirname, '../../../database/optional/text_to_sql_readonly.sql'), 'utf8');
    const created = [...sql.matchAll(/CREATE OR REPLACE VIEW tsql\.(\w+)/g)].map((m) => m[1]).sort();
    expect(created).toEqual([...ALLOWED_RELATIONS].sort());
    // every view must be tenant-scoped
    const blocks = sql.split('CREATE OR REPLACE VIEW').slice(1);
    for (const b of blocks) expect(b).toContain("current_setting('app.tenant_id', true)");
  });
});
