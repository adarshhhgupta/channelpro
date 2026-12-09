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

export async function demoLogin(role: ApiRole): Promise<string> {
  const data = await requestJson<{ token: string }>('/api/auth/demo-login', {
    method: 'POST',
    body: JSON.stringify({ role }),
  });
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
