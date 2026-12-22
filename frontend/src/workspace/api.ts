import type { PlanInfo, StaffCategory, WsCommand, WsView } from './engine';

const API_BASE = (import.meta.env.VITE_API_URL || 'http://localhost:5000').replace(/\/+$/, '');
const TOKEN_KEY = 'channelpro-ws-token';

export type OwnerView = Extract<WsView, { role: 'owner' }>;
export type StaffView = Extract<WsView, { role: 'staff' }>;
export type RetailerView = Extract<WsView, { role: 'retailer' }>;
export type ManufacturerView = Extract<WsView, { role: 'manufacturer' }>;

export interface PublicInfo {
  plans: PlanInfo[];
  staffCategories: { id: StaffCategory; label: string; does: string }[];
  demo: { code: string; ownerEmail: string; ownerPassword: string; pin: string; logins: { role: string; label: string; phone: string }[] } | null;
}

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
export interface AskReply { via: 'live' | 'sql' | 'assistant'; answer: string; columns?: string[]; rows?: (string | number)[][]; sql?: string; citations?: { source: string; section: string }[] }
export interface AuditEntry { seq: number; at: string; actorName: string; actorRole: string; action: string; detail: { override?: boolean; changes?: { what: string; deleted?: boolean; fields?: Record<string, unknown> }[] } }
export type Provider = 'razorpay' | 'whatsapp';
export interface Integration { provider: Provider; connected: boolean; info: Record<string, string>; webhookUrl: string; updatedAt: string | null }

export class ApiError extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

let memoryToken: string | null = null;

export const session = {
  get(): string | null {
    try {
      return localStorage.getItem(TOKEN_KEY) || memoryToken;
    } catch {
      return memoryToken;
    }
  },
  set(token: string | null) {
    memoryToken = token;
    try {
      if (token) localStorage.setItem(TOKEN_KEY, token);
      else localStorage.removeItem(TOKEN_KEY);
    } catch {
      /* storage blocked: keep it in memory for this tab */
    }
  },
};

async function call<T>(path: string, init: RequestInit = {}, timeoutMs = 70000): Promise<T> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  const token = session.get();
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
  if (!res.ok) throw new ApiError(res.status, body.error || `Request failed (${res.status})`);
  return body as T;
}

const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));
const newKey = () => (typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`);

/**
 * Sends a change to the server. Every attempt carries the same key, so on a bad connection we can try
 * again without any risk of booking the same payment or order twice.
 */
async function change<T>(path: string, body: unknown): Promise<T> {
  const headers = { 'Idempotency-Key': newKey() };
  for (let attempt = 0; ; attempt++) {
    try {
      return await call<T>(path, { method: 'POST', body: JSON.stringify(body ?? {}), headers });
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
  info: () => call<PublicInfo>('/api/ws/info'),
  signup: (body: Record<string, string>) => call<{ token: string; view: WsView }>('/api/ws/signup', { method: 'POST', body: JSON.stringify(body) }),
  login: (email: string, password: string) => call<{ token: string; view: WsView }>('/api/ws/login', { method: 'POST', body: JSON.stringify({ email, password }) }),
  pinLogin: (code: string, phone: string, pin: string) =>
    call<{ token: string; view: WsView }>('/api/ws/pin-login', { method: 'POST', body: JSON.stringify({ code, phone, pin }) }),
  state: () => call<WsView>('/api/ws/state', {}, 20000),
  action: <T = unknown>(name: WsCommand, body: unknown) =>
    change<{ result: T; view: WsView }>(`/api/ws/actions/${name}`, body),
};
