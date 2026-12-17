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

export const wsApi = {
  info: () => call<PublicInfo>('/api/ws/info'),
  signup: (body: Record<string, string>) => call<{ token: string; view: WsView }>('/api/ws/signup', { method: 'POST', body: JSON.stringify(body) }),
  login: (email: string, password: string) => call<{ token: string; view: WsView }>('/api/ws/login', { method: 'POST', body: JSON.stringify({ email, password }) }),
  pinLogin: (code: string, phone: string, pin: string) =>
    call<{ token: string; view: WsView }>('/api/ws/pin-login', { method: 'POST', body: JSON.stringify({ code, phone, pin }) }),
  state: () => call<WsView>('/api/ws/state', {}, 20000),
  action: <T = unknown>(name: WsCommand, body: unknown) =>
    call<{ result: T; view: WsView }>(`/api/ws/actions/${name}`, { method: 'POST', body: JSON.stringify(body ?? {}) }),
};
