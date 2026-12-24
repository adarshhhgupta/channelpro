import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { goodPassword, isEmail, likelyEmail, newRecoveryCode, phoneOf, recoveryOf } from '../engines/logins';
import { sha256 } from '../lib/secretbox';
import { MemoryOpsStore } from '../ops/ops.store';
import { FileWsStore, MemoryWsStore } from '../repositories/workspace.store';
import { ownerLogin, runAction, signup, verifyWsToken } from '../services/workspace.service';

vi.hoisted(() => (process.env.LOGIN_RATE_LIMIT_MAX = '1000')); // this file logs in more often than one address may
const hasPg = Boolean(process.env.DATABASE_URL?.trim());
const tag = Math.random().toString(36).slice(2, 8);
const CODES = ['KX7M-2QHP-9TRD', 'AAAA-BBBB-CCCC', 'ZZZZ-YYYY-XXXX'];
let n = 0;
const someone = (more: Record<string, unknown> = {}) => ({
  companyName: 'Kaveri Traders', ownerName: 'Meena', email: `login-${tag}-${++n}@example.com`, phone: `98${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}`, city: 'Mysuru', password: 'Secret123', ...more,
});

describe('what a login looks like', () => {
  it('reads a phone number however it is typed', () => {
    expect(['98450 12345', '+91 98450-12345', '098450 12345', '9845012345'].map(phoneOf)).toEqual(Array(4).fill('9845012345'));
    expect(['12345', '5845012345', '', null, undefined].map(phoneOf)).toEqual(Array(5).fill(null));
  });

  it('knows an email, and offers the likely one after a slip', () => {
    expect(['a@b.in', 'x.y+z@mail.example.com'].map(isEmail)).toEqual([true, true]);
    expect(['a@b', 'a b@c.in', '@c.in', 'a@@b.in'].map(isEmail)).toEqual([false, false, false, false]);
    expect(['ravi@gmial.com', 'ravi@gmail.co', 'ravi@gmaill.com', 'Ravi@gnail.com'].map(likelyEmail)).toEqual(Array(4).fill('ravi@gmail.com'));
    expect(['ravi@gmail.com', 'ravi@yahoo.in', 'ravi@kaveri.in', 'ravi'].map(likelyEmail)).toEqual([null, null, null, null]);
  });

  it('makes recovery codes nobody misreads, and reads them however they are typed', () => {
    const code = newRecoveryCode((k) => Math.floor(Math.random() * k));
    expect(code).toMatch(/^[A-HJKMNP-Z2-9]{4}-[A-HJKMNP-Z2-9]{4}-[A-HJKMNP-Z2-9]{4}$/);
    expect(recoveryOf(` ${code.toLowerCase().replace(/-/g, ' ')} `)).toBe(code.replace(/-/g, ''));
    expect(['KX7M-2QHP', 'KX7M-2QHP-9TR0', '', null].map(recoveryOf)).toEqual([null, null, null, null]);
    expect(['Secret123', 'secret', '12345678', 'abcdefgh'].map(goodPassword)).toEqual([true, false, false, false]);
  });
});

describe('a computer without a database', () => {
  const folder = mkdtempSync(join(tmpdir(), 'channelpro-'));
  afterAll(() => rmSync(folder, { recursive: true, force: true }));
  /** The same folder opened by a server that was started again: nothing is left in its memory. */
  const started = () => new FileWsStore(folder, new MemoryOpsStore());

  it('still knows the account, its staff and its history after a restart', async () => {
    const me = someone();
    const first = started();
    expect(first.found).toBe(0);
    const { token } = await signup(me, first);
    await runAction(verifyWsToken(token), 'saveWarehouse', { name: 'Main', capacity: 500 }, first);
    const { result } = await runAction(verifyWsToken(token), 'addStaff', { name: 'Ravi', category: 'labour', phone: '9845012345' }, first);

    const second = started();
    expect(second.found).toBe(1);
    const back = await ownerLogin(me.email.toUpperCase(), me.password, true, second);
    expect(back.view).toMatchObject({ role: 'owner', warehouses: [{ name: 'Main' }], accounts: [{ name: 'Meena' }, { name: 'Ravi' }] });
    // A login from before the restart goes on working, and the history goes on where it was.
    await runAction(verifyWsToken(token), 'saveWarehouse', { name: 'Second', capacity: 500 }, second);
    expect((await second.ops.listAudit(back.view.tenant.id, { limit: 9 })).map((e) => e.seq)).toEqual([3, 2, 1]);

    const kept = readFileSync(join(folder, readdirSync(folder)[0]), 'utf8');
    expect(kept).not.toContain(me.password);
    expect(kept).not.toContain((result as { pin: string }).pin);
  });

  it('leaves a file it cannot read alone, and opens the others', async () => {
    writeFileSync(join(folder, 'tnt_broken.json'), '{"data": {"ten');
    expect(started().found).toBe(1);
    expect(readdirSync(folder).sort()).toEqual(expect.arrayContaining(['tnt_broken.json']));
    expect(readdirSync(folder)).toHaveLength(2);
  });
});

describe('a published server without its database', () => {
  afterEach(() => vi.unstubAllEnvs());
  it('refuses a sign-up it could not keep', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('JWT_SECRET', 'x');
    await expect(signup(someone(), new MemoryWsStore(new MemoryOpsStore()))).rejects.toMatchObject({ statusCode: 503 });
  });
});

describe(`logging in (${hasPg ? 'PostgreSQL' : 'Memory'})`, () => {
  let app: import('express').Express;
  beforeAll(async () => {
    if (hasPg) await (await import('../db/migrate')).runMigrations();
    app = (await import('../server')).app;
  });
  afterAll(async () => {
    if (hasPg) await (await import('../lib/pg')).closePool();
  });

  const post = (path: string, body: object, token?: string) => {
    const r = request(app).post(`/api/ws/${path}`);
    return (token ? r.set({ Authorization: `Bearer ${token}` }) : r).send(body);
  };
  const state = (token: string) => request(app).get('/api/ws/state').set({ Authorization: `Bearer ${token}` });

  it('opens the account when a sign-up is sent again, because its answer got lost', async () => {
    const me = someone({ recoveryCode: CODES[0] });
    const a = await post('signup', me);
    const b = await post('signup', me);
    expect([a.status, b.status]).toEqual([201, 201]);
    expect(b.body.view.tenant.id).toBe(a.body.view.tenant.id);
    expect((await post('signup', { ...me, password: 'Another123' })).status).toBe(409);
    // Two at the same moment make one account as well.
    const you = someone();
    const both = await Promise.all([post('signup', you), post('signup', you)]);
    expect(both.map((r) => r.status)).toEqual([201, 201]);
    expect(new Set(both.map((r) => r.body.view.tenant.id)).size).toBe(1);
  });

  it('lets an owner who forgot the password choose a new one with the recovery code, once', async () => {
    const me = someone({ recoveryCode: CODES[0] });
    const old = await post('signup', me);
    expect(old.body.view.hasRecoveryCode).toBe(true);
    expect(JSON.stringify(old.body)).not.toMatch(/recoveryHash|secretHash/);

    const ask = { email: me.email, recoveryCode: 'kx7m 2qhp 9trd', password: 'Brandnew1', newRecoveryCode: CODES[1] };
    expect((await post('reset', { ...ask, recoveryCode: CODES[2] })).status).toBe(401);
    expect((await post('reset', { ...ask, email: 'nobody@example.com' })).status).toBe(401);
    expect((await post('reset', { ...ask, password: 'short' })).status).toBe(400);
    const done = await post('reset', ask);
    expect(done.status).toBe(200);
    expect(done.body.view.hasRecoveryCode).toBe(true);

    expect((await post('reset', ask)).status).toBe(401); // that code is used up
    expect((await state(old.body.token)).status).toBe(401); // whoever was logged in with the old password is out
    expect((await state(done.body.token)).status).toBe(200);
    expect((await post('login', { email: me.email, password: me.password })).status).toBe(401);
    expect((await post('login', { email: me.email, password: 'Brandnew1' })).status).toBe(200);
  });

  it('changes password, email and recovery code only for somebody who knows the password', async () => {
    const [me, you] = [someone(), someone()];
    const { token } = (await post('signup', me)).body;
    await post('signup', you);
    const phone = (await post('login', { email: me.email, password: me.password })).body.token;

    expect((await post('my-login', { password: 'Wrong1234', newPassword: 'Brandnew1' }, token)).status).toBe(403);
    expect((await post('my-login', { password: me.password, newPassword: 'weak' }, token)).status).toBe(400);
    expect((await post('my-login', { password: me.password, email: you.email }, token)).status).toBe(409);
    expect((await state(phone)).status).toBe(200);

    const code = await post('my-login', { password: me.password, recoveryCode: CODES[2] }, token);
    expect(code.body.view.hasRecoveryCode).toBe(true);
    expect((await state(phone)).status).toBe(200); // a new code logs nobody out

    const pass = await post('my-login', { password: me.password, newPassword: 'Brandnew1' }, token);
    expect([(await state(phone)).status, (await state(token)).status, (await state(pass.body.token)).status]).toEqual([401, 401, 200]);

    const again = (await post('login', { email: me.email, password: 'Brandnew1' })).body.token;
    const alone = await post('my-login', { password: 'Brandnew1', logOutOthers: true }, pass.body.token);
    expect([(await state(again)).status, (await state(alone.body.token)).status]).toEqual([401, 200]);

    const mail = `new-${me.email}`;
    const moved = await post('my-login', { password: 'Brandnew1', email: mail.toUpperCase() }, alone.body.token);
    expect(moved.body.view.me.email).toBe(mail);
    expect((await post('login', { email: me.email, password: 'Brandnew1' })).status).toBe(401);
    expect((await post('login', { email: mail, password: 'Brandnew1' })).status).toBe(200);
    expect((await post('reset', { email: mail, recoveryCode: CODES[2], password: 'Third1234', newRecoveryCode: CODES[0] })).status).toBe(200);

    const { body } = await request(app).get('/api/ws/audit').set({ Authorization: `Bearer ${(await post('login', { email: mail, password: 'Third1234' })).body.token}` });
    expect(body.entries.map((e: { action: string }) => e.action)).toEqual(['resetPassword', 'changeEmail', 'logOutOthers', 'changePassword', 'newRecoveryCode']);
    expect(JSON.stringify(body)).not.toMatch(/\$2[aby]\$/);
    for (const c of CODES) expect(JSON.stringify(body)).not.toContain(sha256(recoveryOf(c)!));
  });

  it('ends a staff login when the owner gives a new PIN', async () => {
    const { token, view } = (await post('signup', someone())).body;
    const added = (await post('actions/addStaff', { name: 'Ravi', category: 'labour', phone: '9845012345' }, token)).body.result;
    const login = { code: view.tenant.code, phone: '+91 98450 12345', pin: added.pin };
    const ravi = (await post('pin-login', login)).body.token;
    expect((await state(ravi)).status).toBe(200);
    await post('actions/resetPin', { id: added.account.id }, token);
    expect((await state(ravi)).status).toBe(401);
  });

  it('keeps people logged in while they use it, unless they asked to be forgotten', async () => {
    const me = someone();
    const { token } = (await post('signup', me)).body;
    expect((await state(token)).headers['x-session']).toBeUndefined();

    const aged = (days: number) => {
      const { iat: _i, exp: _e, aud: _a, sub, ...claims } = jwt.decode(token) as jwt.JwtPayload;
      const iat = Math.floor(Date.now() / 1000) - days * 86400;
      return jwt.sign({ ...claims, iat }, process.env.JWT_SECRET || 'dev_only_channelpro_jwt_fallback_not_for_prod', { audience: 'channelpro-workspace', subject: sub, expiresIn: '90d' });
    };
    const after = await state(aged(80));
    const fresh = after.headers['x-session'];
    expect((jwt.decode(fresh) as jwt.JwtPayload).exp! * 1000 - Date.now()).toBeGreaterThan(89 * 86_400_000);
    expect(after.headers['access-control-expose-headers']).toContain('X-Session');
    expect((await state(fresh)).status).toBe(200);
    expect((await state(aged(91))).status).toBe(401);

    const once = (await post('login', { email: me.email, password: me.password, remember: false })).body.token;
    expect((jwt.decode(once) as jwt.JwtPayload).exp! * 1000 - Date.now()).toBeLessThan(13 * 3_600_000);
  });

  it('stops somebody who guesses, and nobody else', async () => {
    const me = someone();
    const { token, view } = (await post('signup', me)).body;
    const added = (await post('actions/addStaff', { name: 'Ravi', category: 'labour', phone: '9845012345' }, token)).body.result;
    const guess = (pin: string) => post('pin-login', { code: view.tenant.code, phone: '9845012345', pin });
    const wrong = added.pin === '000000' ? '111111' : '000000';
    const tries = [];
    for (let i = 0; i < 11; i++) tries.push((await guess(wrong)).status);
    expect(tries).toEqual([...Array(10).fill(401), 429]);
    expect((await guess(added.pin)).status).toBe(429);
    expect((await post('login', { email: me.email, password: me.password })).status).toBe(200);
  });

  it('says where accounts are kept', async () => {
    expect((await request(app).get('/api/ws/info')).body.keptIn).toBe(hasPg ? 'cloud' : 'nowhere');
  });
});
