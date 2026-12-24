import { randomInt, randomUUID } from 'node:crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import {
  Account,
  addDays,
  emptyWsData,
  istDate,
  normalizePhone,
  runSystemCommand,
  runWsCommand,
  Tenant,
  TRIAL_DAYS,
  validateSignup,
  viewFor,
  WsCommand,
  WsCtx,
  WsSystemCommand,
  WsData,
  WsError,
  workspaceCode,
} from '../engines/workspace.engine';
import { getJwtSecret } from '../middleware/auth';
import { auditOf, describeChanges } from '../ops/audit';
import type { OutboxInput } from '../ops/ops.store';
import { AppError, ConflictError, ForbiddenError, NotFoundError, ValidationError } from '../repositories/errors';
import { activeWsStore, CodeTakenError, Snapshot, storeFor, WsStore } from '../repositories/workspace.store';

export const WS_AUDIENCE = 'channelpro-workspace';

export interface WsClaims {
  ws: 1;
  tid: string;
  aid: string;
  role: Account['role'];
}

export function toAppError(err: unknown): unknown {
  if (!(err instanceof WsError)) return err;
  switch (err.code) {
    case 'not_found':
      return new NotFoundError(err.message);
    case 'conflict':
      return new ConflictError(err.message);
    case 'forbidden':
      return new ForbiddenError(err.message);
    case 'limit':
      return new AppError(402, err.message);
    case 'expired':
      return new AppError(402, err.message);
    default:
      return new ValidationError(err.message);
  }
}

const hashSecret = (secret: string) => bcrypt.hashSync(secret, 10);
const newPin = () => String(randomInt(0, 1_000_000)).padStart(6, '0');
export const newId = (prefix: string) => `${prefix}_${randomUUID().replace(/-/g, '').slice(0, 14)}`;

export function signWsToken(a: Account, expiresIn?: string): string {
  const claims: WsClaims = { ws: 1, tid: a.tenantId, aid: a.id, role: a.role };
  return jwt.sign(claims, getJwtSecret(), { audience: WS_AUDIENCE, subject: a.id, expiresIn: (expiresIn ?? (a.role === 'owner' ? '7d' : '30d')) as jwt.SignOptions['expiresIn'] });
}

export function verifyWsToken(token: string): WsClaims {
  const decoded = jwt.verify(token, getJwtSecret(), { audience: WS_AUDIENCE }) as jwt.JwtPayload & WsClaims;
  if (decoded.ws !== 1 || !decoded.tid || !decoded.aid) throw new Error('Not a workspace token');
  return decoded;
}

/**
 * Same work as a real bcrypt check, so a wrong phone and a wrong PIN take the same time. The hash of a
 * random value nobody kept; written out because making one at every start costs a visitor most of a second.
 */
const DUMMY_HASH = '$2b$10$H46tjXKRYECmIn82PzSmHeGENk/2yvreem1atAxzjaFMk6B5JJTbm';

export interface Showing {
  view: ReturnType<typeof viewFor>;
  /** Names exactly what `view` was made from. The same tag again means the same view. */
  tag: string;
}
export interface Session extends Showing {
  token: string;
}

function show({ data, version }: Snapshot, acc: Account, now = new Date().toISOString()): Showing {
  return { view: viewFor(data, acc, now), tag: tagFor(version, acc.id, now) };
}
/** Views depend on the data, who is looking, and today's date (dues, attendance). */
const tagFor = (version: number, accountId: string, now: string) => `W/"${version}-${accountId}-${istDate(now)}"`;

export async function signup(input: unknown, store: WsStore = activeWsStore): Promise<Session> {
  try {
    const s = validateSignup((input || {}) as Record<string, string>);
    if (await store.findOwnerByEmail(s.email)) throw new ConflictError('An account with this email already exists. Log in instead.');
    const now = new Date().toISOString();
    const tenant: Tenant = {
      id: newId('tnt'),
      code: workspaceCode(s.companyName, String(randomInt(1000, 10000))),
      companyName: s.companyName,
      ownerName: s.ownerName,
      phone: s.phone,
      city: s.city,
      state: s.state || '',
      gstin: null,
      plan: s.plan || 'growth',
      status: 'trial',
      trialEndsAt: addDays(istDate(now), TRIAL_DAYS),
      isDemo: false,
      createdAt: now,
    };
    const owner: Account = {
      id: newId('acc'),
      tenantId: tenant.id,
      role: 'owner',
      name: s.ownerName,
      email: s.email,
      phone: s.phone,
      secretHash: hashSecret(s.password),
      staffCategory: null,
      refId: null,
      active: true,
      createdAt: now,
    };
    let data = emptyWsData(tenant, owner);
    for (let tries = 0; ; tries++) {
      try {
        await store.createWorkspace(data);
        break;
      } catch (err) {
        if (!(err instanceof CodeTakenError) || tries >= 12) throw err;
        // Common first letters (SHREE, SRI…) fill up, so later tries use longer numbers.
        const code = workspaceCode(s.companyName, String(tries < 4 ? randomInt(1000, 10000) : randomInt(100_000, 1_000_000)));
        data = { ...data, tenant: { ...tenant, code } };
      }
    }
    return { token: signWsToken(owner), ...show(await store.read(owner.tenantId), owner, now) };
  } catch (err) {
    throw toAppError(err);
  }
}

/** bcryptjs' async compare yields between rounds, so a login never blocks everyone else's requests. */
const checkSecret = (secret: string, hash?: string) => bcrypt.compare(secret, hash || DUMMY_HASH);

export async function ownerLogin(email: unknown, password: unknown, store: WsStore = activeWsStore): Promise<Session> {
  const acc = typeof email === 'string' ? await store.findOwnerByEmail(email.trim()) : null;
  const ok = await checkSecret(typeof password === 'string' ? password : '', acc?.secretHash);
  if (!acc || !ok || !acc.active) throw new AppError(401, 'Wrong email or password');
  return { token: signWsToken(acc), ...show(await store.read(acc.tenantId), acc) };
}

export async function pinLogin(code: unknown, phone: unknown, pin: unknown, store: WsStore = activeWsStore): Promise<Session> {
  const tenant = typeof code === 'string' && code.trim() ? await store.findTenantByCode(code.trim()) : null;
  let normalized = '';
  try {
    normalized = normalizePhone(phone);
  } catch {
    normalized = '';
  }
  const acc = tenant && normalized ? await store.findAccountByPhone(tenant.id, normalized) : null;
  const ok = await checkSecret(typeof pin === 'string' ? pin.trim() : String(pin ?? ''), acc?.secretHash);
  if (!acc || !ok || acc.role === 'owner') throw new AppError(401, 'Wrong workspace code, phone number or PIN');
  return { token: signWsToken(acc), ...show(await store.read(acc.tenantId), acc) };
}

const inactive = () => new AppError(401, 'This login is no longer active');

/** Loads the signed-in account fresh from storage, so switched-off logins stop working at once. */
export async function currentAccount(claims: WsClaims, store: WsStore = storeFor(claims.tid)): Promise<Account> {
  const acc = await store.getAccount(claims.aid);
  if (!acc || !acc.active || acc.tenantId !== claims.tid) throw inactive();
  return acc;
}

/** The same check against a workspace that was just read, which saves asking the database twice. */
function signedIn(data: WsData, claims: WsClaims): Account {
  const acc = data.accounts.find((a) => a.id === claims.aid);
  if (!acc || !acc.active) throw inactive();
  return acc;
}

/** What this login may see now, or null when `have` already names it. */
export async function stateFor(claims: WsClaims, have?: string, store: WsStore = storeFor(claims.tid)): Promise<Showing | null> {
  try {
    const now = new Date().toISOString();
    const snap = await store.read(claims.tid);
    const acc = signedIn(snap.data, claims);
    return have === tagFor(snap.version, acc.id, now) ? null : show(snap, acc, now);
  } catch (err) {
    if (err instanceof NotFoundError) throw inactive(); // the whole workspace is gone
    throw toAppError(err);
  }
}

/** Commands whose result holds a PIN, which must never be written to the database. */
const SECRET_RESULTS: WsCommand[] = ['addStaff', 'grantLogin', 'resetPin'];

export async function runAction(claims: WsClaims, name: WsCommand, input: unknown, store: WsStore = storeFor(claims.tid), idemKey?: string): Promise<Showing & { result: unknown }> {
  if (idemKey !== undefined && !/^[\w-]{8,80}$/.test(idemKey)) throw new ValidationError('Bad Idempotency-Key');
  try {
    const done = await store.transact(
      claims.tid,
      (data: WsData) => {
        const actor = signedIn(data, claims);
        const now = new Date().toISOString();
        const ctx: WsCtx = { now, actor, newId, hashSecret, newPin };
        const { result, changes } = runWsCommand(name, data, ctx, input);
        const changed = name === 'readNotifications' ? [] : describeChanges(data, changes);
        const override = (input as { override?: unknown } | null)?.override ? { override: true } : {};
        return { changes, value: result, audit: changed.length ? auditOf(actor, now, name, { ...override, changes: changed }) : undefined };
      },
      idemKey ? { accountId: claims.aid, key: idemKey, action: name, storeResult: !SECRET_RESULTS.includes(name) } : undefined
    );
    return { result: done.value, ...show(done, signedIn(done.data, claims)) };
  } catch (err) {
    if (err instanceof NotFoundError && err.message === 'Workspace not found') throw inactive();
    throw toAppError(err);
  }
}

/** The "person" shown in history for changes made by a connected service. */
export const systemActor = (tenantId: string, name: string): Account => ({
  id: `system_${name.toLowerCase()}`, tenantId, role: 'owner', name, email: null, phone: null, secretHash: '', staffCategory: null, refId: null, active: true, createdAt: '',
});

/** Runs one server-side step atomically. `plan` sees current data, and only computes: it may run again. */
export async function runSystem<T>(
  tenantId: string,
  by: string,
  plan: (data: WsData) => { command: WsSystemCommand; input: Record<string, unknown>; outbox?: (result: any) => OutboxInput[] },
  store: WsStore = activeWsStore
): Promise<T> {
  try {
    const done = await store.transact(tenantId, (data) => {
      const actor = systemActor(tenantId, by);
      const now = new Date().toISOString();
      const p = plan(data);
      const { result, changes } = runSystemCommand(p.command, data, { now, actor, newId, hashSecret, newPin }, p.input);
      const changed = describeChanges(data, changes);
      return { changes, value: result as T, audit: changed.length ? auditOf(actor, now, p.command, { changes: changed }) : undefined, outbox: p.outbox?.(result) };
    });
    return done.value;
  } catch (err) {
    throw toAppError(err);
  }
}
