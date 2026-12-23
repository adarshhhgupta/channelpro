import fs from 'fs';
import path from 'path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

/**
 * Real-database proof of the guardrails. Runs only when DATABASE_URL points at a Postgres where the
 * connecting user may create roles (CI's service container does). It applies the optional SQL file,
 * gives the restricted role a password, and exercises it through the same runner the API uses.
 */
const hasPg = Boolean(process.env.DATABASE_URL && process.env.DATABASE_URL.trim().length > 0);

describe.skipIf(!hasPg)('text-to-SQL restricted role (PostgreSQL)', () => {
  let demoTenant = '';
  let freshTenant = '';
  let runTenantQuery: typeof import('../textsql/runner').runTenantQuery;
  let adminPool: import('pg').Pool;

  beforeAll(async () => {
    await (await import('../db/migrate')).runMigrations();
    const { ensureDemoWorkspace } = await import('../services/workspace.demo');
    const { DEMO } = await import('../engines/workspace.engine');
    await ensureDemoWorkspace();
    const request = (await import('supertest')).default;
    const app = (await import('../server')).app;
    const tag = Math.random().toString(36).slice(2, 8);
    const demo = await request(app).post('/api/ws/login').send({ email: DEMO.ownerEmail, password: DEMO.ownerPassword });
    demoTenant = demo.body.view.me.tenantId;
    const fresh = await request(app)
      .post('/api/ws/signup')
      .send({ companyName: 'Sql Isolated', ownerName: 'Fresh', email: `sql-${tag}@example.com`, password: 'Secret123', phone: `98${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}`, city: 'Mysuru', plan: 'starter' });
    freshTenant = fresh.body.view.me.tenantId;

    adminPool = (await import('../lib/pg')).getPool();
    await adminPool.query(fs.readFileSync(path.resolve(__dirname, '../../../database/optional/text_to_sql_readonly.sql'), 'utf8'));
    await adminPool.query("ALTER ROLE channelpro_readonly LOGIN PASSWORD 'tsql_test_pw'");
    const url = new URL(process.env.DATABASE_URL as string);
    url.username = 'channelpro_readonly';
    url.password = 'tsql_test_pw';
    process.env.TEXT_TO_SQL_DATABASE_URL = url.toString();
    runTenantQuery = (await import('../textsql/runner')).runTenantQuery;
  });

  afterAll(async () => {
    await (await import('../textsql/runner')).closeReadonlyPool();
    await (await import('../lib/pg')).closePool();
  });

  it('scopes every view to the tenant set by the server', async () => {
    const demo = await runTenantQuery(demoTenant, 'select count(*) as n from tsql.retailers');
    const fresh = await runTenantQuery(freshTenant, 'select count(*) as n from tsql.retailers');
    expect(Number(demo.rows[0].n)).toBeGreaterThan(0);
    expect(Number(fresh.rows[0].n)).toBe(0);
    const staff = await runTenantQuery(freshTenant, 'select * from tsql.staff');
    expect(staff.rows).toEqual([]);
  });

  it('returns no rows when the tenant setting is unknown', async () => {
    const r = await runTenantQuery('no-such-tenant', 'select * from tsql.products');
    expect(r.rows).toEqual([]);
  });

  it('cannot read base tables, other schemas, or write - even if validation were bypassed', async () => {
    await expect(runTenantQuery(demoTenant, 'select * from public.ws_records')).rejects.toThrow(/permission denied/i);
    await expect(runTenantQuery(demoTenant, 'select * from ws_accounts')).rejects.toThrow();
    await expect(runTenantQuery(demoTenant, 'select * from pg_shadow')).rejects.toThrow(/permission denied/i);
    await expect(runTenantQuery(demoTenant, "delete from tsql.products")).rejects.toThrow();
    await expect(runTenantQuery(demoTenant, "select 1; select 2")).rejects.toThrow(); // extended protocol refuses multi-statement
  });

  it('cannot change the tenant from inside the query', async () => {
    // set_config is blocked by the validator in the API; here we prove the DB layer alone also holds:
    // the setting is local to the transaction and the next call re-sets it.
    await runTenantQuery(demoTenant, "select set_config('app.tenant_id', 'x', true)").catch(() => undefined);
    const again = await runTenantQuery(demoTenant, 'select count(*) as n from tsql.retailers');
    expect(Number(again.rows[0].n)).toBeGreaterThan(0);
  });

  it('caps rows and enforces the statement timeout', async () => {
    const big = await runTenantQuery(demoTenant, 'select * from tsql.stock cross join tsql.stock s2 cross join tsql.stock s3');
    expect(big.rows.length).toBeLessThanOrEqual(200);
    await expect(runTenantQuery(demoTenant, 'select pg_sleep(8)')).rejects.toThrow(/timeout/i);
  });
});
