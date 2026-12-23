import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import type { AddressInfo } from 'net';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const hasPg = Boolean(process.env.DATABASE_URL && process.env.DATABASE_URL.trim().length > 0);

describe(`MCP live-data tools (${hasPg ? 'PostgreSQL' : 'Memory'})`, () => {
  let app: import('express').Express;
  let httpServer: import('http').Server;
  let url: URL;
  let demoOwnerToken = '';
  let freshOwnerToken = '';
  let demoStaffToken = '';
  const tag = Math.random().toString(36).slice(2, 8);

  beforeAll(async () => {
    if (hasPg) await (await import('../db/migrate')).runMigrations();
    app = (await import('../server')).app;
    const { ensureDemoWorkspace } = await import('../services/workspace.demo');
    const { DEMO } = await import('../engines/workspace.engine');
    await ensureDemoWorkspace();
    httpServer = app.listen(0);
    url = new URL(`http://127.0.0.1:${(httpServer.address() as AddressInfo).port}/mcp`);

    const demo = await request(app).post('/api/ws/login').send({ email: DEMO.ownerEmail, password: DEMO.ownerPassword });
    demoOwnerToken = demo.body.token;
    const fresh = await request(app)
      .post('/api/ws/signup')
      .send({ companyName: 'Isolated Traders', ownerName: 'Fresh Owner', email: `isolated-${tag}@example.com`, password: 'Secret123', phone: `98${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}`, city: 'Mysuru', plan: 'starter' });
    freshOwnerToken = fresh.body.token;
    const staff = await request(app).post('/api/ws/pin-login').send({ code: DEMO.code, phone: '9876500001', pin: DEMO.pin });
    demoStaffToken = staff.body.token;
  });

  afterAll(async () => {
    httpServer?.close();
    if (hasPg) await (await import('../lib/pg')).closePool();
  });

  async function connect(token: string) {
    const client = new Client({ name: 'test', version: '1.0.0' });
    await client.connect(new StreamableHTTPClientTransport(url, { requestInit: { headers: { Authorization: `Bearer ${token}` } } }));
    return client;
  }
  const call = async (client: Client, name: string, args: Record<string, unknown> = {}) => {
    const r = (await client.callTool({ name, arguments: args })) as { content: { text: string }[] };
    return JSON.parse(r.content[0].text);
  };

  it('exposes exactly the three read-only tools, none with a tenant argument', async () => {
    const client = await connect(demoOwnerToken);
    const { tools } = await client.listTools();
    expect(tools.map((t) => t.name).sort()).toEqual(['get_low_stock_products', 'get_pending_dues', 'get_staff_workload']);
    for (const t of tools) {
      expect(t.annotations?.readOnlyHint).toBe(true);
      const props = Object.keys((t.inputSchema as { properties?: object }).properties || {});
      expect(props.filter((p) => /tenant|workspace|account/i.test(p))).toEqual([]);
    }
    await client.close();
  });

  it('returns the caller tenant data and nothing from other tenants', async () => {
    const demo = await connect(demoOwnerToken);
    const fresh = await connect(freshOwnerToken);
    const demoStaff = await call(demo, 'get_staff_workload');
    const freshStaff = await call(fresh, 'get_staff_workload');
    expect(demoStaff.staff.length).toBeGreaterThan(0);
    expect(freshStaff.staff).toEqual([]);
    const freshDues = await call(fresh, 'get_pending_dues');
    expect(freshDues.shopsWithDues).toBe(0);
    const freshLow = await call(fresh, 'get_low_stock_products');
    expect(freshLow.count).toBe(0);
    await demo.close();
    await fresh.close();
  });

  it('ignores a tenant id smuggled into tool arguments', async () => {
    const fresh = await connect(freshOwnerToken);
    const out = await call(fresh, 'get_staff_workload', { tenant_id: 'demo', tenantId: 'demo' });
    expect(out.staff).toEqual([]);
    await fresh.close();
  });

  it('rejects missing/invalid tokens and non-owner (staff) tokens', async () => {
    const body = { jsonrpc: '2.0', id: 1, method: 'tools/list' };
    const headers = { Accept: 'application/json, text/event-stream' };
    expect((await request(app).post('/mcp').set(headers).send(body)).status).toBe(401);
    expect((await request(app).post('/mcp').set(headers).set('Authorization', 'Bearer garbage').send(body)).status).toBe(401);
    expect((await request(app).post('/mcp').set(headers).set('Authorization', `Bearer ${demoStaffToken}`).send(body)).status).toBe(403);
  });

  it('assistant endpoint is owner-only and validates the question', async () => {
    expect((await request(app).post('/api/ws/assistant/ask').send({ question: 'hi' })).status).toBe(401);
    expect((await request(app).post('/api/ws/assistant/ask').set('Authorization', `Bearer ${demoStaffToken}`).send({ question: 'hi' })).status).toBe(403);
    expect((await request(app).post('/api/ws/assistant/ask').set('Authorization', `Bearer ${demoOwnerToken}`).send({ question: '  ' })).status).toBe(400);
  });
});
