import type {
  AgedInvoice,
  BatchClearance,
  ClearanceOffer,
  ForecastResult,
  ParsedOrderMessage,
  ReceivablesReport,
  ReorderSuggestion,
} from './insights.engine';

const API_BASE = (import.meta.env.VITE_API_URL || 'http://localhost:5000').replace(/\/+$/, '');

let authToken: string | null = null;

export type ApiRole = 'distributor' | 'retailer' | 'warehouse_staff' | 'manufacturer';

export interface HealthPayload {
  status: string;
  service: string;
  store?: 'memory' | 'postgres';
  timestamp: string;
}

export interface ApiRetailer {
  id: string;
  name: string;
  contactName: string;
  phone: string;
  city: string;
  paymentMode: 'prepaid-only' | 'credit-limit' | 'cash-on-delivery';
  creditLimit: number;
  outstandingBalance: number;
  tier: string;
  isCreditExceeded?: boolean;
  availableCredit?: number;
}

export interface ApiProduct {
  sku: string;
  name: string;
  category: string;
  manufacturerId: string;
  unitPrice: number;
  costPrice: number;
  reorderPoint: number;
  safetyStock: number;
  unitOfMeasure: string;
  currentStock: number;
}

export interface ApiOrder {
  id: string;
  retailerId: string;
  retailerName: string;
  status: 'placed' | 'payment_check' | 'held' | 'approved' | 'dispatched' | 'delivered';
  paymentMode: string;
  totalAmount: number;
  holdReason?: string;
  createdAt: string;
  items: { sku: string; requestedQty: number; allocatedQty: number; unitPrice: number }[];
}

export interface ApiException {
  id: string;
  orderId: string;
  retailerId: string;
  retailerName: string;
  requestedBy: string;
  reason: string;
  amount: number;
  status: 'pending' | 'approved' | 'declined';
  createdAt: string;
}

export interface ApiInvoice {
  id: string;
  orderId: string;
  retailerId?: string;
  retailerName: string;
  amount: number;
  agingBucket: string;
  status: 'paid' | 'pending' | 'overdue' | 'bad_debt';
  dueDate: string;
}

export interface ApiGoodsReceipt {
  id: string;
  poId: string;
  manufacturerName: string;
  sku: string;
  orderedQty: number;
  receivedQty: number;
  discrepancy: number;
  status: 'pending' | 'verified' | 'discrepancy_flagged';
  receivedDate: string;
}

export interface ApiStockMovement {
  id: string;
  sku: string;
  type: 'IN' | 'OUT';
  delta: number;
  balanceAfter: number;
  referenceType: string;
  referenceId: string;
  referenceLabel: string;
  createdAt: string;
}

export interface ApiReturnRequest {
  id: string;
  retailerId: string;
  retailerName: string;
  sku: string;
  quantity: number;
  reason: string;
  status: 'reported' | 'verified' | 'batched' | 'shipped' | 'credited';
  reportedDate: string;
}

export interface ApiReturnBatch {
  id: string;
  manufacturerId: string;
  manufacturerName: string;
  itemCount: number;
  totalValue: number;
  status: 'open' | 'shipped' | 'reconciled';
  createdAt: string;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function requestJson<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((init.headers as Record<string, string>) || {}),
  };
  if (authToken) {
    headers.Authorization = `Bearer ${authToken}`;
  }

  const res = await fetch(`${API_BASE}${path}`, { ...init, headers });
  const text = await res.text();
  const data = text ? JSON.parse(text) : {};
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data as T;
}

async function requestText(path: string, init: RequestInit = {}): Promise<string> {
  const headers: Record<string, string> = { ...((init.headers as Record<string, string>) || {}) };
  if (authToken) headers.Authorization = `Bearer ${authToken}`;
  const res = await fetch(`${API_BASE}${path}`, { ...init, headers });
  const text = await res.text();
  if (!res.ok) {
    let message = `Request failed (${res.status})`;
    try {
      message = JSON.parse(text).error || message;
    } catch {
      /* not JSON */
    }
    throw new Error(message);
  }
  return text;
}

function queryString(params: Record<string, unknown> = {}): string {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && v !== '') q.set(k, String(v));
  }
  const s = q.toString();
  return s ? `?${s}` : '';
}

/** Books (Tally-style accounting) endpoints. Money in these payloads is integer paise. */
export const booksApi = {
  report: <T>(name: string, params: Record<string, unknown> = {}) =>
    requestJson<T>(`/api/books/reports/${encodeURIComponent(name)}${queryString(params)}`),
  reportPost: <T>(name: string, body: Record<string, unknown>) =>
    requestJson<T>(`/api/books/reports/${encodeURIComponent(name)}`, { method: 'POST', body: JSON.stringify(body) }),
  text: (name: string, params: Record<string, unknown> = {}) =>
    requestText(`/api/books/reports/${encodeURIComponent(name)}${queryString(params)}`),
  command: <T>(name: string, body: unknown) =>
    requestJson<{ result: T; effects: string[] }>(`/api/books/commands/${encodeURIComponent(name)}`, {
      method: 'POST',
      body: JSON.stringify(body ?? {}),
    }),
};

/**
 * Probes /api/health with exponential backoff up to ~45-60s to handle Render free-tier cold starts.
 */
export async function wakeAndCheckHealth(
  onSlowWakeup?: (waking: boolean) => void
): Promise<HealthPayload | null> {
  const delays = [1500, 3000, 5000, 8000, 12000, 15000];
  let slowNotified = false;
  const startedAt = Date.now();

  for (let attempt = 0; attempt <= delays.length; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    try {
      const res = await fetch(`${API_BASE}/api/health`, { signal: controller.signal });
      clearTimeout(timer);
      if (res.ok) {
        onSlowWakeup?.(false);
        return (await res.json()) as HealthPayload;
      }
      // 503 means backend woke up, though DB may be unhealthy
      if (res.status === 503) {
        onSlowWakeup?.(false);
        return (await res.json()) as HealthPayload;
      }
    } catch {
      clearTimeout(timer);
    }

    if (!slowNotified && Date.now() - startedAt >= 1200) {
      slowNotified = true;
      onSlowWakeup?.(true);
    }
    if (attempt < delays.length) {
      await sleep(delays[attempt]);
    }
  }

  onSlowWakeup?.(false);
  return null;
}

let latestLoginId = 0;

/**
 * Logs in as a demo role. If another login starts before this one returns (a fast
 * role switch), the stale response is discarded so it cannot overwrite the newer token.
 */
export async function demoLogin(role: ApiRole): Promise<string> {
  const loginId = ++latestLoginId;
  const data = await requestJson<{ token: string }>('/api/auth/demo-login', {
    method: 'POST',
    body: JSON.stringify({ role }),
  });
  if (loginId !== latestLoginId) {
    throw new Error('Superseded by a newer login');
  }
  authToken = data.token;
  return data.token;
}

export const api = {
  getProducts: () => requestJson<{ products: ApiProduct[] }>('/api/products'),
  getOrders: () => requestJson<{ orders: ApiOrder[] }>('/api/orders'),
  getExceptions: () => requestJson<{ exceptions: ApiException[] }>('/api/exceptions'),
  getGoodsReceipts: () => requestJson<{ receipts: ApiGoodsReceipt[] }>('/api/goods-receipts'),
  getStockLedger: () => requestJson<{ movements: ApiStockMovement[] }>('/api/stock-ledger'),
  getBilling: () =>
    requestJson<{ retailersCreditLedger: ApiRetailer[]; invoices: ApiInvoice[] }>(
      '/api/finance/billing'
    ),
  getReturns: () => requestJson<{ returnRequests: ApiReturnRequest[] }>('/api/returns'),
  getReturnBatches: () =>
    requestJson<{ returnBatches: ApiReturnBatch[] }>('/api/returns/batches'),

  placeOrder: (retailerId: string, sku: string, quantity: number) =>
    requestJson<{ order: ApiOrder }>('/api/orders', {
      method: 'POST',
      body: JSON.stringify({ retailerId, items: [{ sku, quantity }] }),
    }),

  placeMultiOrder: (retailerId: string, items: { sku: string; quantity: number }[], applyClearance = false) =>
    requestJson<{ order: ApiOrder }>('/api/orders', {
      method: 'POST',
      body: JSON.stringify({ retailerId, items, applyClearance }),
    }),

  dispatchOrder: (orderId: string) =>
    requestJson<{ order: ApiOrder }>(`/api/orders/${encodeURIComponent(orderId)}/dispatch`, { method: 'POST' }),

  deliverOrder: (orderId: string) =>
    requestJson<{ order: ApiOrder }>(`/api/orders/${encodeURIComponent(orderId)}/deliver`, { method: 'POST' }),

  parseOrderMessage: (text: string) =>
    requestJson<ParsedOrderMessage>('/api/orders/parse-message', {
      method: 'POST',
      body: JSON.stringify({ text }),
    }),

  getForecasts: () => requestJson<{ model: string; forecasts: ApiSkuForecast[] }>('/api/insights/forecast'),

  getReorderPlan: () => requestJson<{ lines: ApiReorderLine[]; drafts: ApiPurchaseOrder[] }>('/api/insights/reorder'),

  createReorderDrafts: (skus?: string[]) =>
    requestJson<{ created: ApiPurchaseOrder[]; skipped: { sku: string; reason: string }[] }>(
      '/api/insights/reorder/drafts',
      { method: 'POST', body: JSON.stringify({ skus }) }
    ),

  approvePurchaseOrder: (poId: string) =>
    requestJson<{ purchaseOrder: ApiPurchaseOrder }>(`/api/purchase-orders/${encodeURIComponent(poId)}/approve`, {
      method: 'POST',
    }),

  getClearance: () =>
    requestJson<{ offers: (ClearanceOffer & { productName: string })[]; batches: BatchClearance[] }>(
      '/api/insights/clearance'
    ),

  getReceivables: () => requestJson<ApiReceivables>('/api/finance/receivables'),

  getReminders: () => requestJson<{ reminders: ApiReminder[] }>('/api/finance/reminders'),

  sendReminder: (invoiceId: string) =>
    requestJson<{ reminder: ApiReminder }>(`/api/finance/receivables/${encodeURIComponent(invoiceId)}/remind`, {
      method: 'POST',
    }),

  getManufacturerPOs: () => requestJson<{ purchaseOrders: ApiPurchaseOrder[] }>('/api/manufacturer/pos'),

  updateManufacturerPOStatus: (poId: string, status: string) =>
    requestJson<{ purchaseOrder?: ApiPurchaseOrder }>('/api/manufacturer/update-status', {
      method: 'POST',
      body: JSON.stringify({ poId, status }),
    }),

  issueCreditNote: (batchId: string) =>
    requestJson(`/api/returns/batches/${encodeURIComponent(batchId)}/credit-note`, { method: 'POST' }),

  getProfitAndLoss: () => requestJson<ApiProfitLoss>('/api/finance/pnl'),

  requestException: (orderId: string, reason: string) =>
    requestJson<{ exception: ApiException }>('/api/exceptions/request', {
      method: 'POST',
      body: JSON.stringify({ orderId, reason }),
    }),

  approveException: (exceptionId: string) =>
    requestJson('/api/exceptions/approve', {
      method: 'POST',
      body: JSON.stringify({ exceptionId }),
    }),

  declineException: (exceptionId: string) =>
    requestJson('/api/exceptions/decline', {
      method: 'POST',
      body: JSON.stringify({ exceptionId }),
    }),

  confirmGoodsReceipt: (receiptId: string, receivedQty: number) =>
    requestJson('/api/goods-receipts/confirm', {
      method: 'POST',
      body: JSON.stringify({ receiptId, receivedQty }),
    }),

  createReturn: (retailerId: string, sku: string, quantity: number, reason: string) =>
    requestJson<{ returnRequest: ApiReturnRequest }>('/api/returns', {
      method: 'POST',
      body: JSON.stringify({ retailerId, sku, quantity, reason }),
    }),

  verifyReturn: (id: string) =>
    requestJson(`/api/returns/${encodeURIComponent(id)}/verify`, { method: 'POST' }),

  batchReturns: (manufacturerId: string) =>
    requestJson('/api/returns/batch', {
      method: 'POST',
      body: JSON.stringify({ manufacturerId }),
    }),

  shipReturnBatch: (batchId: string) =>
    requestJson(`/api/returns/batches/${encodeURIComponent(batchId)}/ship`, { method: 'POST' }),

  payInvoice: (invoiceId: string) =>
    requestJson(`/api/finance/invoices/${encodeURIComponent(invoiceId)}/pay`, {
      method: 'POST',
    }),
};

export interface ApiPurchaseOrder {
  id: string;
  manufacturerId?: string;
  manufacturerName: string;
  sku: string;
  productName: string;
  orderedQty: number;
  status: string;
  estimatedArrival: string;
  autoGenerated: boolean;
}

export interface ApiSkuForecast extends ForecastResult {
  productName: string;
  currentStock: number;
}

export interface ApiReorderLine extends ReorderSuggestion {
  productName: string;
  manufacturerId: string;
  manufacturerName: string;
  currentStock: number;
  onOrder: number;
  reorderPoint: number;
  safetyStock: number;
  leadTimeDays: number;
  avgWeeklyForecast: number;
  forecastSource: 'orders' | 'synthetic-demo';
  openDraftPoId: string | null;
}

export interface ApiReceivableInvoice extends AgedInvoice {
  upiLink: string;
  reminderPreview: string | null;
}

export interface ApiReceivables extends Omit<ReceivablesReport, 'invoices'> {
  upiDemo: boolean;
  invoices: ApiReceivableInvoice[];
}

export interface ApiReminder {
  id: string;
  invoiceId: string;
  retailerId: string;
  retailerName: string;
  to: string;
  channel: 'whatsapp-simulated';
  tier: string;
  message: string;
  upiLink: string;
  sentAt: string;
}

export interface ApiProfitLoss {
  snapshot: {
    revenue: number;
    costOfGoods: number;
    grossMargin: number;
    grossMarginPercent: string;
    flaggedBadDebt: number;
    netProfit: number;
  };
  monthlyHistory: { month: string; revenue: number; cost: number; margin: number }[];
}
