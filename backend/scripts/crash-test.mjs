// Attacks the compiled server the way production does, and checks that it survives.
// Needs DATABASE_URL (a local Postgres it may create a scratch database on) and `npm run build`.
import { spawn } from 'node:child_process';
import net from 'node:net';
import pg from 'pg';

const admin = new URL(process.env.DATABASE_URL);
const db = `crash_${Date.now()}`;
const PORT = 5177, PROXY = 5178;
const base = `http://127.0.0.1:${PORT}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = 0;
const check = (name, ok, extra = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name} ${extra}`); if (!ok) failed += 1; };
const get = async (path, init = {}) => {
  try {
    const r = await fetch(base + path, { ...init, signal: AbortSignal.timeout(20000) });
    return { status: r.status, body: await r.json().catch(() => ({})) };
  } catch (e) { return { status: 0, body: { error: String(e) } }; }
};
const until = async (fn, ms) => { const end = Date.now() + ms; while (Date.now() < end) { if (await fn()) return true; await sleep(250); } return false; };

// A switchable wire between the server and Postgres.
const sockets = new Set();
let wire = null;
const connectDb = () => new Promise((r) => {
  wire = net.createServer((a) => {
    const b = net.connect(Number(admin.port || 5432), admin.hostname);
    for (const s of [a, b]) { sockets.add(s); s.on('error', () => {}); s.on('close', () => { a.destroy(); b.destroy(); sockets.delete(s); }); }
    a.pipe(b); b.pipe(a);
  }).listen(PROXY, r);
});
const cutDb = () => new Promise((r) => { wire.close(r); for (const s of sockets) s.destroy(); });

const a = new pg.Client({ connectionString: process.env.DATABASE_URL });
await a.connect();
await a.query(`CREATE DATABASE ${db}`);

const url = new URL(admin); url.hostname = '127.0.0.1'; url.port = String(PROXY); url.pathname = `/${db}`;
let exit = null;
const server = spawn('node', ['--max-old-space-size=400', 'dist/server.js'], { env: { ...process.env, DATABASE_URL: url.toString(), DB_SSL: 'false', PORT: String(PORT), JWT_SECRET: 'crash-test', LOG_LEVEL: 'fatal', API_RATE_LIMIT_MAX: '100000', LOGIN_RATE_LIMIT_MAX: '1000' }, stdio: 'inherit' });
server.on('exit', (code) => { exit = code; });

try {
  await until(async () => (await get('/api/health')).status !== 0, 15000);
  const cold = await get('/api/health');
  check('starts without a database and says it is not ready', cold.status === 503 && cold.body.status === 'starting');

  await connectDb();
  check('connects by itself, creates its tables and becomes ready', await until(async () => (await get('/api/health')).body.status === 'healthy', 60000));

  const post = (path, body) => get(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const signup = await post('/api/ws/signup', { companyName: 'Crash Traders', ownerName: 'Owner', email: 'crash@example.com', password: 'Secret123', phone: '9876543210', city: 'Mysuru' });
  const auth = { Authorization: `Bearer ${signup.body.token}`, 'Content-Type': 'application/json' };
  check('a distributor can sign up', signup.status === 201);

  const visit = await post('/api/ws/demo', { id: 'crashtest01', from: new Date().toISOString(), steps: [] });
  const demo = { Authorization: `Bearer ${visit.body.token}` };
  const [f, r] = await Promise.all([get('/api/ws/insights/forecast', { headers: demo }), get('/api/ws/insights/risk', { headers: demo })]);
  check('forecast and risk run on the worker thread', f.status === 200 && r.status === 200, `error ${f.body.overall?.errorPct}% vs naive ${f.body.overall?.naiveErrorPct}%`);

  const bad = await Promise.all([
    get('/api/ws/actions/recordPayment', { method: 'POST', headers: auth, body: '{broken' }),
    get('/api/ws/actions/__proto__', { method: 'POST', headers: auth, body: '{}' }),
    get('/api/ws/actions/createOrder', { method: 'POST', headers: auth, body: JSON.stringify({ retailerId: null, items: [null, { qty: 'NaN' }] }) }),
    get('/api/ws/routes/plan', { method: 'POST', headers: auth, body: JSON.stringify({ orderIds: { a: 1 }, staffIds: 7 }) }),
    get('/api/webhooks/razorpay/nobody', { method: 'POST', headers: auth, body: '{}' }),
    get('/mcp', { method: 'POST', headers: auth, body: JSON.stringify({ jsonrpc: 'x' }) }),
    get('/%E0%A4%A', {}),
  ]);
  check('bad requests get 4xx answers', bad.every((x) => x.status >= 400 && x.status < 500), bad.map((x) => x.status).join(','));

  const times = [];
  const flood = await Promise.all(Array.from({ length: 300 }, async () => { const t = Date.now(); const x = await get('/api/ws/state', { headers: auth }); times.push(Date.now() - t); return x.status; }));
  times.sort((x, y) => x - y);
  check('300 requests at once: every one is answered, none crash', flood.every((s) => s === 200 || s === 503), `ok ${flood.filter((s) => s === 200).length}, busy ${flood.filter((s) => s === 503).length}, median ${times[150]} ms, slowest ${times[299]} ms`);

  await cutDb();
  const during = [];
  await until(async () => { const h = await get('/api/health'); during.push(h.status); return h.body.status === 'degraded'; }, 20000);
  check('database cut: health stays 200 so Render does not restart it', during.every((s) => s === 200));
  const act = await get('/api/ws/state', { headers: auth });
  check('database cut: people are asked to try again, not logged out', act.status === 503);
  check('database cut: /api/ready reports it', (await get('/api/ready')).status === 503);

  await connectDb();
  check('recovers by itself when the database returns', await until(async () => (await get('/api/ws/state', { headers: auth })).status === 200, 30000));

  const c = new pg.Client({ connectionString: Object.assign(new URL(admin), { pathname: `/${db}` }).toString() });
  await c.connect();
  const rls = await c.query(`SELECT count(*)::int AS n FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'public' AND c.relkind = 'r' AND NOT c.relrowsecurity`);
  check('row security is on for every table', rls.rows[0].n === 0);
  await c.end();

  const t = Date.now();
  server.kill('SIGTERM');
  await until(() => exit !== null, 20000);
  check('shuts down cleanly when a new version is deployed', exit === 0, `${Date.now() - t} ms`);
} finally {
  if (exit === null) server.kill('SIGKILL');
  await cutDb().catch(() => {});
  await sleep(300);
  await a.query(`DROP DATABASE IF EXISTS ${db} WITH (FORCE)`);
  await a.end();
}
console.log(failed ? `\n${failed} check(s) failed` : '\nThe server survived everything');
process.exit(failed ? 1 : 0);
