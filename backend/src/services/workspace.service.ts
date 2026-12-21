import { randomBytes, randomInt, randomUUID } from 'node:crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import {
  Account,
  addDays,
  emptyWsData,
  istDate,
  normalizePhone,
  runWsCommand,
  Tenant,
  TRIAL_DAYS,
  validateSignup,
  viewFor,
  WsCommand,
  WsCtx,
  WsData,
  WsError,
  workspaceCode,
} from '../engines/workspace.engine';
import { getJwtSecret } from '../middleware/auth';
import { AppError, ConflictError, ForbiddenError, NotFoundError, ValidationError } from '../repositories/errors';
import { activeWsStore, WsStore } from '../repositories/workspace.store';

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
const newId = (prefix: string) => `${prefix}_${randomUUID().replace(/-/g, '').slice(0, 14)}`;

export function signWsToken(a: Account, expiresIn?: string): string {
  const claims: WsClaims = { ws: 1, tid: a.tenantId, aid: a.id, role: a.role };
  return jwt.sign(claims, getJwtSecret(), { audience: WS_AUDIENCE, subject: a.id, expiresIn: (expiresIn ?? (a.role === 'owner' ? '7d' : '30d')) as jwt.SignOptions['expiresIn'] });
}

export function verifyWsToken(token: string): WsClaims {
  const decoded = jwt.verify(token, getJwtSecret(), { audience: WS_AUDIENCE }) as jwt.JwtPayload & WsClaims;
  if (decoded.ws !== 1 || !decoded.tid || !decoded.aid) throw new Error('Not a workspace token');
  return decoded;
}

/** Same work as a real bcrypt check, so a wrong phone and a wrong PIN take the same time. */
const DUMMY_HASH = bcrypt.hashSync(randomBytes(8).toString('hex'), 10);

export interface Session {
  token: string;
  view: ReturnType<typeof viewFor>;
}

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
    const data = emptyWsData(tenant, owner);
    await store.createWorkspace(data);
    return { token: signWsToken(owner), view: viewFor(data, owner, now) };
  } catch (err) {
    throw toAppError(err);
  }
}

export async function ownerLogin(email: unknown, password: unknown, store: WsStore = activeWsStore): Promise<Session> {
  const acc = typeof email === 'string' ? await store.findOwnerByEmail(email.trim()) : null;
  const ok = bcrypt.compareSync(typeof password === 'string' ? password : '', acc?.secretHash || DUMMY_HASH);
  if (!acc || !ok || !acc.active) throw new AppError(401, 'Wrong email or password');
  const data = await store.load(acc.tenantId);
  return { token: signWsToken(acc), view: viewFor(data, acc, new Date().toISOString()) };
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
  const ok = bcrypt.compareSync(typeof pin === 'string' ? pin.trim() : String(pin ?? ''), acc?.secretHash || DUMMY_HASH);
  if (!acc || !ok || acc.role === 'owner') throw new AppError(401, 'Wrong workspace code, phone number or PIN');
  const data = await store.load(acc.tenantId);
  return { token: signWsToken(acc), view: viewFor(data, acc, new Date().toISOString()) };
}

/** Loads the signed-in account fresh from storage, so switched-off logins stop working at once. */
export async function currentAccount(claims: WsClaims, store: WsStore = activeWsStore): Promise<Account> {
  const acc = await store.getAccount(claims.aid);
  if (!acc || !acc.active || acc.tenantId !== claims.tid) throw new AppError(401, 'This login is no longer active');
  return acc;
}

export async function stateFor(acc: Account, store: WsStore = activeWsStore) {
  try {
    const data = await store.load(acc.tenantId);
    const fresh = data.accounts.find((a) => a.id === acc.id) || acc;
    return viewFor(data, fresh, new Date().toISOString());
  } catch (err) {
    throw toAppError(err);
  }
}

export async function runAction(acc: Account, name: WsCommand, input: unknown, store: WsStore = activeWsStore) {
  try {
    return await store.transact(acc.tenantId, (data: WsData) => {
      const actor = data.accounts.find((a) => a.id === acc.id);
      if (!actor) throw new WsError('forbidden', 'This login is no longer active');
      const ctx: WsCtx = { now: new Date().toISOString(), actor, newId, hashSecret, newPin };
      const { result, changes } = runWsCommand(name, data, ctx, input);
      return { changes, value: result };
    });
  } catch (err) {
    throw toAppError(err);
  }
}
