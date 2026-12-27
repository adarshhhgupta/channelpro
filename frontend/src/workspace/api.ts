import type { WsCommand, WsView } from './engine';
import type { DemoVisit } from './sample';

import { API_BASE, apart } from '../lib/config';
import { serverAnswered } from '../lib/wake';
const TOKEN_KEY = apart('channelpro-ws-token');

export type OwnerView = Extract<WsView, { role: 'owner' }>;
export type StaffView = Extract<WsView, { role: 'staff' }>;
export type RetailerView = Extract<WsView, { role: 'retailer' }>;
export type ManufacturerView = Extract<WsView, { role: 'manufacturer' }>;

export interface ProductForecast {
  productId: string; history: number[]; forecast: number[]; low: number[]; high: number[]; model: string;
  errorPct: number | null; naiveErrorPct: number | null; confidence: 'good' | 'fair' | 'low'; weeksOfHistory: number;
  dailyDemand: number; daysOfCover: number | null; safetyStock: number; reorderPoint: number; suggestedQty: number; reason: string;
}
export interface ForecastReport { products: ProductForecast[]; overall: { errorPct: number | null; naiveErrorPct: number | null; backtests: number }; weeks: number }
export interface RiskReport {
  alerts: { id: string; kind: 'order' | 'stock' | 'cash'; severity: 'high' | 'medium'; title: string; why: string[]; date: string }[];
  shops: { shopId: string; name: string; outstanding: number; lateChance: number; level: 'high' | 'medium' | 'low'; why: string }[];
  model: { kind: 'learned' | 'average'; bills: number; auc: number | null };
}
export interface RouteStop { orderId: string; number: string; shopName: string; area: string; lat: number; lng: number; units: number }
export interface RoutePlan {
  depot: { name: string; lat: number; lng: number };
  routes: { staffId: string; staffName: string; km: number; units: number; stops: RouteStop[] }[];
  totalKm: number; unplannedKm: number; unassigned: string[]; missingLocation: { retailerId: string; shopName: string }[];
}
export interface AskReply { via: 'live' | 'sql' | 'assistant' | 'policy'; answer: string; columns?: string[]; rows?: (string | number)[][]; sql?: string; citations?: { source: string; section: string }[] }
export interface AuditEntry { seq: number; at: string; actorName: string; actorRole: string; action: string; detail: { override?: boolean; changes?: { what: string; deleted?: boolean; fields?: Record<string, unknown> }[] } }
export type Provider = 'razorpay' | 'whatsapp';
export interface Integration { provider: Provider; connected: boolean; info: Record<string, string>; webhookUrl: string; updatedAt: string | null }

/** What is on the screen, and the server's name for exactly that version of it. */
export interface Shown {
  view: WsView;
  tag: string | null;
}
export interface SignedIn extends Shown {
  token: string;
}

export class ApiError extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

let memoryToken: string | null = null;

/** The login of a person's own account. The live demo has none and leaves this one alone. */
export const session = {
  key: TOKEN_KEY,
  get(): string | null {
    try {
      return localStorage.getItem(TOKEN_KEY) || sessionStorage.getItem(TOKEN_KEY) || memoryToken;
    } catch {
      return memoryToken;
    }
  },
  /** A login that is not to be remembered ends with the browser tab. */
  set(token: string, remember = true) {
    memoryToken = token;
    try {
      const [here, there] = remember ? [localStorage, sessionStorage] : [sessionStorage, localStorage];
      there.removeItem(TOKEN_KEY);
      here.setItem(TOKEN_KEY, token);
    } catch {
      /* storage blocked: keep it in memory for this tab */
    }
  },
  /** The server gave a newer token for the same login. It goes to where the old one was. */
  renew(old: string, token: string) {
    if (session.get() !== old) return; // somebody else has logged in or out meanwhile
    let forGood = true;
    try {
      forGood = localStorage.getItem(TOKEN_KEY) === old;
    } catch {
      /* it stays in memory */
    }
    session.set(token, forGood);
  },
  clear() {
    memoryToken = null;
    try {
      localStorage.removeItem(TOKEN_KEY);
      sessionStorage.removeItem(TOKEN_KEY);
    } catch {
      /* nothing was stored */
    }
  },
};
/** What the login page was just shown. The workspace opens with it instead of asking for it again. */
export const handover: { shown: Shown | null } = { shown: null };

/** How a request says who is asking. While the live demo is open, it answers here for the visitor's sample company. */
type Login = () => string | null | Promise<string>;
export const asking: { login: Login } = { login: session.get };

async function send(path: string, init: RequestInit = {}, timeoutMs = 70000, login: Login = asking.login): Promise<{ status: number; body: any; tag: string | null }> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  const token = await login();
  if (token) headers.Authorization = `Bearer ${token}`;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  let res: Response;
  try {
    res = await fetch(`${API_BASE}${path}`, { ...init, headers: { ...headers, ...(init.headers as Record<string, string>) }, signal: ctrl.signal });
  } catch {
    throw new ApiError(0, 'Cannot reach the ChannelPro server. Check your internet connection; a sleeping server can take up to a minute to wake.');
  } finally {
    clearTimeout(timer);
  }
  const text = await res.text();
  let body: { error?: string } = {};
  try {
    body = text ? JSON.parse(text) : {};
  } catch {
    body = {};
  }
  if (!res.ok && res.status !== 304) throw new ApiError(res.status, body.error || `Request failed (${res.status})`);
  serverAnswered();
  const newer = res.headers.get('x-session');
  if (newer && token && login === session.get) session.renew(token, newer);
  return { status: res.status, body, tag: res.headers.get('etag') };
}

const call = async <T,>(path: string, init?: RequestInit, timeoutMs?: number): Promise<T> => (await send(path, init, timeoutMs)).body;
/** For answers that carry a view. */
const withTag = async <T,>(path: string, body: unknown, headers?: Record<string, string>): Promise<T & { tag: string | null }> => {
  const r = await send(path, { method: 'POST', body: JSON.stringify(body ?? {}), headers });
  return { ...r.body, tag: r.tag };
};

const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));
const newKey = () => (typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`);

/**
 * Sends a change to the server. Every attempt carries the same key, so on a bad connection we can try
 * again without any risk of booking the same payment or order twice.
 */
async function change<T>(path: string, body: unknown): Promise<T & { tag: string | null }> {
  const headers = { 'Idempotency-Key': newKey() };
  for (let attempt = 0; ; attempt++) {
    try {
      return await withTag<T>(path, body, headers);
    } catch (err) {
      const again = err instanceof ApiError && (err.status === 0 || err.status === 502 || err.status === 503);
      if (!again || attempt >= 2) throw err;
      await pause(800 * 2 ** attempt + Math.random() * 400);
    }
  }
}

export const smartApi = {
  forecast: () => call<ForecastReport>('/api/ws/insights/forecast'),
  risk: () => call<RiskReport>('/api/ws/insights/risk'),
  planRoutes: (body: { warehouseId: string; staffIds: string[]; orderIds: string[]; capacity: number }) => call<RoutePlan>('/api/ws/routes/plan', { method: 'POST', body: JSON.stringify(body) }),
  ask: (question: string) => call<AskReply>('/api/ws/ask', { method: 'POST', body: JSON.stringify({ question }) }),
  audit: (before?: number) => call<{ entries: AuditEntry[] }>(`/api/ws/audit${before ? `?before=${before}` : ''}`),
  verifyAudit: () => call<{ ok: boolean; checked: number; brokenAt?: number }>('/api/ws/audit/verify'),
  integrations: () => call<Integration[]>('/api/ws/integrations'),
  connect: (provider: Provider, body: Record<string, string>) => call<Integration & { showOnce: Record<string, string> }>(`/api/ws/integrations/${provider}`, { method: 'PUT', body: JSON.stringify(body) }),
  disconnect: (provider: Provider) => call(`/api/ws/integrations/${provider}`, { method: 'DELETE' }),
  payLink: (invoiceId: string) => call<{ url: string; amount: number }>('/api/ws/payments/link', { method: 'POST', body: JSON.stringify({ invoiceId }) }),
  parseMessage: (text: string) => call<{ items: { productId: string; qty: number }[]; unclear: string[] }>('/api/ws/messages/parse', { method: 'POST', body: JSON.stringify({ text }) }),
};

/** Tells us about an error on someone's screen. Best effort, and never causes another error. */
export function reportError(message: string, stack = ''): void {
  try {
    void fetch(`${API_BASE}/api/client-errors`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ message, stack, page: window.location.pathname }), keepalive: true }).catch(() => undefined);
  } catch {
    /* nothing more we can do */
  }
}

export const wsApi = {
  /** Tells the server what happened in a visit to the live demo. Returns a login for the sample company's owner. */
  openVisit: async (visit: DemoVisit): Promise<string> => (await send('/api/ws/demo', { method: 'POST', body: JSON.stringify(visit) }, 70000, () => null)).body.token,
  signup: (body: Record<string, string>) => withTag<SignedIn>('/api/ws/signup', body),
  login: (email: string, password: string, remember = true) => withTag<SignedIn>('/api/ws/login', { email, password, remember }),
  pinLogin: (code: string, phone: string, pin: string, remember = true) => withTag<SignedIn>('/api/ws/pin-login', { code, phone, pin, remember }),
  /** A new password for somebody who forgot the old one. The recovery code is used up; `newRecoveryCode` takes its place. */
  reset: (body: { email: string; recoveryCode: string; password: string; newRecoveryCode: string }) => withTag<SignedIn>('/api/ws/reset', body),
  /** Changes how the owner logs in: one of these, and always the present password. */
  myLogin: (body: { password: string; newPassword?: string; email?: string; recoveryCode?: string; logOutOthers?: true }) => withTag<SignedIn>('/api/ws/my-login', body),
  /** Where accounts made on this server are kept: only a test server says `this computer`. */
  info: () => call<{ keptIn?: 'cloud' | 'this computer' | 'nowhere' }>('/api/ws/info'),
  /** Null when `have` is still the latest, so tabs left open cost almost nothing. */
  state: async (have?: string | null): Promise<Shown | null> => {
    const r = await send('/api/ws/state', have ? { headers: { 'If-None-Match': have } } : {}, 20000);
    return r.status === 304 ? null : { view: r.body, tag: r.tag };
  },
  action: <T = unknown>(name: WsCommand, body: unknown) =>
    change<{ result: T; view: WsView }>(`/api/ws/actions/${name}`, body),
};
