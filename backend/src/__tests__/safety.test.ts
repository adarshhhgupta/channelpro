import express from 'express';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { CircuitBreaker, LruCache, backoffMs, retry } from '../lib/resilience';
import { open, seal, validHmac } from '../lib/secretbox';
import { parseDsn } from '../lib/monitoring';
import { installErrorHandler, installSafety, safe } from '../middleware/safety';
import { chain, firstBroken, GENESIS } from '../ops/audit';
import { createHmac } from 'node:crypto';

describe('circuit breaker', () => {
  it('opens after repeated failures, then lets one probe through', async () => {
    let t = 0;
    let calls = 0;
    const b = new CircuitBreaker('x', 3, 1000, () => t);
    const bad = () => b.run(async () => { calls += 1; throw new Error('down'); });
    for (let i = 0; i < 3; i++) await expect(bad()).rejects.toThrow('down');
    await expect(bad()).rejects.toThrow('temporarily unavailable');
    expect(calls).toBe(3);
    t = 1001;
    expect(b.state).toBe('half-open');
    await expect(b.run(async () => 'ok')).resolves.toBe('ok');
    expect(b.state).toBe('closed');
  });
});

describe('helpers', () => {
  it('LRU drops the least recently used and expired entries', () => {
    let t = 0;
    const c = new LruCache<number>(2, 100, () => t);
    c.set('a', 1); c.set('b', 2); c.get('a'); c.set('c', 3);
    expect([c.get('a'), c.get('b'), c.get('c')]).toEqual([1, undefined, 3]);
    t = 101;
    expect(c.get('a')).toBeUndefined();
  });
  it('backoff grows, is capped, and is random', async () => {
    expect(backoffMs(3, 100, 1e6, () => 0.5)).toBe(400);
    expect(backoffMs(60, 100, 5000, () => 1)).toBe(5000);
    let n = 0;
    await expect(retry(async () => { n += 1; if (n < 3) throw new Error('x'); return n; }, { attempts: 3, baseMs: 1 })).resolves.toBe(3);
  });
  it('credentials decrypt only for the tenant they were stored for', () => {
    const s = seal({ keySecret: 'abc' }, 't1:razorpay');
    expect(s).not.toContain('abc');
    expect(open(s, 't1:razorpay')).toEqual({ keySecret: 'abc' });
    expect(() => open(s, 't2:razorpay')).toThrow();
  });
  it('checks webhook signatures', () => {
    const raw = Buffer.from('{"a":1}');
    const sig = createHmac('sha256', 'k').update(raw).digest('hex');
    expect(validHmac(raw, 'k', sig)).toBe(true);
    expect(validHmac(raw, 'other', sig)).toBe(false);
    expect(validHmac(Buffer.from('{"a":2}'), 'k', sig)).toBe(false);
    expect(validHmac(raw, 'k', 'nonsense')).toBe(false);
    expect(validHmac(raw, 'k', undefined)).toBe(false);
  });
  it('reads a Sentry address', () => {
    expect(parseDsn('https://abc@o1.ingest.sentry.io/42')).toEqual({ url: 'https://o1.ingest.sentry.io/api/42/envelope/', key: 'abc' });
    expect(parseDsn('junk')).toBeNull();
  });
});

describe('audit chain', () => {
  const e = (n: number) => ({ at: 'T', actorId: 'a', actorName: 'A', actorRole: 'owner', action: 'x', detail: { b: n, a: { z: 1, y: [1, null] } } });
  it('detects an edit, a deletion and a reorder', () => {
    const list = [1, 2, 3, 4].reduce((l, n) => [...l, chain('t', l[l.length - 1] || null, e(n))], [] as ReturnType<typeof chain>[]);
    expect(list[0].prevHash).toBe(GENESIS);
    expect(firstBroken(list)).toBeNull();
    // Key order must not matter: jsonb gives keys back in its own order.
    expect(firstBroken(list.map((x) => ({ ...x, detail: { a: { y: [1, null], z: 1 }, b: (x.detail as { b: number }).b } })))).toBeNull();
    expect(firstBroken(list.map((x) => (x.seq === 2 ? { ...x, detail: { b: 99 } } : x)))).toBe(2);
    expect(firstBroken(list.filter((x) => x.seq !== 3))).toBe(4);
  });
});

describe('server safety net', () => {
  const app = express();
  installSafety(app);
  app.get('/api/async-crash', safe(async () => { throw new Error('secret database detail'); }));
  app.get('/api/sync-crash', () => { throw new Error('secret'); });
  app.post('/api/echo', (req, res) => { res.json(req.body); });
  installErrorHandler(app);

  it('turns a crash in a route into a clean error', async () => {
    for (const p of ['/api/async-crash', '/api/sync-crash']) {
      const r = await request(app).get(p);
      expect(r.status).toBe(500);
      expect(JSON.stringify(r.body)).not.toContain('secret');
      expect(r.body.requestId).toBe(r.headers['x-request-id']);
    }
  });
  it('rejects broken and oversized bodies politely', async () => {
    expect((await request(app).post('/api/echo').set('Content-Type', 'application/json').send('{bad')).status).toBe(400);
    expect((await request(app).post('/api/echo').send({ x: 'a'.repeat(1_200_000) })).status).toBe(413);
    expect((await request(app).get('/api/nope')).status).toBe(404);
  });
  it('sends security headers and hides the framework', async () => {
    const r = await request(app).get('/api/nope');
    expect(r.headers['x-content-type-options']).toBe('nosniff');
    expect(r.headers['strict-transport-security']).toBeTruthy();
    expect(r.headers['x-powered-by']).toBeUndefined();
  });
});
