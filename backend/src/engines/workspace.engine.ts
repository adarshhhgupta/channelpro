/**
 * ChannelPro Workspace — the day-to-day operating system for a subscribed
 * distributor. Pure TypeScript, no I/O: the backend loads a tenant's data,
 * runs a command here, and persists the returned changes.
 *
 * Every distributor (tenant) has its own data. People log in with a role:
 *  - owner        — the distributor; sees everything, including money.
 *  - staff        — labour, delivery, sales, collection, banking, supervisor.
 *                   Sees their own work; never sees prices, costs or profit.
 *  - retailer     — a shop the distributor supplies; orders and bills.
 *  - manufacturer — a supplier; purchase orders and stock of their products.
 *
 * Money is integer paise. Dates are ISO (YYYY-MM-DD), in IST.
 */

/* ================================ Errors ================================= */

export type WsErrorCode = 'validation' | 'not_found' | 'conflict' | 'forbidden' | 'limit' | 'expired';

export class WsError extends Error {
  readonly code: WsErrorCode;
  constructor(code: WsErrorCode, message: string) {
    super(message);
    this.code = code;
    this.name = 'WsError';
  }
}

const fail = (code: WsErrorCode, message: string): never => {
  throw new WsError(code, message);
};

/* ================================ Plans ================================== */

export type PlanId = 'starter' | 'growth' | 'enterprise';

export interface PlanInfo {
  id: PlanId;
  name: string;
  pricePerMonth: number | null; // paise; null = custom quote
  tagline: string;
  limits: { warehouses: number; staff: number; retailers: number; products: number };
  features: string[];
}

export const TRIAL_DAYS = 14;

export const PLANS: PlanInfo[] = [
  {
    id: 'starter',
    name: 'Starter',
    pricePerMonth: 99900,
    tagline: 'For a single-godown distributor getting off notebooks',
    limits: { warehouses: 1, staff: 5, retailers: 75, products: 150 },
    features: ['1 warehouse', 'Up to 5 staff logins', 'Up to 75 retailer shops', 'Orders, bills and collections', 'Staff attendance and daily reports'],
  },
  {
    id: 'growth',
    name: 'Growth',
    pricePerMonth: 249900,
    tagline: 'For a growing team with field staff and several routes',
    limits: { warehouses: 3, staff: 25, retailers: 500, products: 1000 },
    features: ['Up to 3 warehouses', 'Up to 25 staff logins', 'Up to 500 retailer shops', 'Retailer and manufacturer portals', 'Profit and loss, cash with staff, deposits'],
  },
  {
    id: 'enterprise',
    name: 'Enterprise',
    pricePerMonth: null,
    tagline: 'For multi-branch distributors and super-stockists',
    limits: { warehouses: 50, staff: 500, retailers: 10000, products: 20000 },
    features: ['Unlimited-style limits', 'Priority onboarding and data import', 'Custom reports and integrations', 'Dedicated support'],
  },
];

export const planInfo = (id: PlanId): PlanInfo => PLANS.find((p) => p.id === id) || PLANS[0];

/* ================================ Types ================================== */

export type WsRole = 'owner' | 'staff' | 'retailer' | 'manufacturer';
export type StaffCategory = 'labour' | 'delivery' | 'sales' | 'collection' | 'banking' | 'supervisor';

/**
 * A public demo workspace so anyone can try every role without signing up.
 * DEMO ONLY: these credentials are published on the login screen.
 */
export const DEMO = {
  code: 'DEMO-2026',
  ownerEmail: 'owner@demo.channelpro.in',
  ownerPassword: 'DemoOwner2026',
  pin: '123456',
  logins: [
    { role: 'owner', label: 'Owner (Shree Ganesh Distributors)', phone: '' },
    { role: 'delivery', label: 'Delivery agent · Ravi', phone: '9876500001' },
    { role: 'collection', label: 'Collection agent · Imran', phone: '9876500002' },
    { role: 'sales', label: 'Salesperson · Priya', phone: '9876500003' },
    { role: 'banking', label: 'Banking · Suresh', phone: '9876500004' },
    { role: 'labour', label: 'Godown labour · Manju', phone: '9876500005' },
    { role: 'retailer', label: 'Retailer · Sri Krishna Stores', phone: '9876500011' },
    { role: 'manufacturer', label: 'Manufacturer · Godrej Consumer', phone: '9876500021' },
  ],
};

export const STAFF_CATEGORIES: { id: StaffCategory; label: string; does: string }[] = [
  { id: 'labour', label: 'Godown labour', does: 'Loading, unloading, stock counts' },
  { id: 'delivery', label: 'Delivery agent', does: 'Delivers orders to shops, can collect payment' },
  { id: 'sales', label: 'Salesperson', does: 'Visits shops and books orders' },
  { id: 'collection', label: 'Collection agent', does: 'Collects payments from shops' },
  { id: 'banking', label: 'Banking', does: 'Deposits collected cash and cheques' },
  { id: 'supervisor', label: 'Supervisor', does: 'Checks work on the floor' },
];

export interface Tenant {
  id: string;
  code: string;
  companyName: string;
  ownerName: string;
  phone: string;
  city: string;
  state: string;
  gstin: string | null;
  plan: PlanId;
  status: 'trial' | 'active';
  trialEndsAt: string;
  isDemo: boolean;
  createdAt: string;
}

export interface Account {
  id: string;
  tenantId: string;
  role: WsRole;
  name: string;
  email: string | null;
  phone: string | null;
  secretHash: string;
  staffCategory: StaffCategory | null;
  refId: string | null;
  active: boolean;
  createdAt: string;
}

export interface Warehouse {
  id: string;
  name: string;
  location: string;
  capacity: number;
  lat?: number | null;
  lng?: number | null;
}
export interface Manufacturer {
  id: string;
  name: string;
  contactName: string;
  phone: string;
  email: string;
  leadDays: number;
}
export interface Product {
  id: string;
  sku: string;
  name: string;
  unit: string;
  sellingPrice: number;
  costPrice: number;
  manufacturerId: string | null;
  reorderLevel: number;
  gstRate: number;
  hsn: string;
  active: boolean;
}
export interface StockLine {
  id: string;
  warehouseId: string;
  productId: string;
  qty: number;
}
export interface StockMove {
  id: string;
  at: string;
  productId: string;
  warehouseId: string;
  delta: number;
  reason: string;
  by: string;
}
export interface Retailer {
  id: string;
  shopName: string;
  ownerName: string;
  phone: string;
  area: string;
  address: string;
  gstin: string;
  creditLimit: number;
  creditDays: number;
  salesStaffId: string | null;
  collectorId: string | null;
  lat?: number | null;
  lng?: number | null;
}
export interface OrderItem {
  productId: string;
  qty: number;
  price: number;
  cost: number;
}
export type OrderStatus = 'placed' | 'approved' | 'out_for_delivery' | 'delivered' | 'cancelled';
export interface Order {
  id: string;
  number: string;
  retailerId: string;
  items: OrderItem[];
  total: number;
  status: OrderStatus;
  createdBy: string;
  createdByName: string;
  createdAt: string;
  approvedAt: string | null;
  warehouseId: string | null;
  deliveryStaffId: string | null;
  deliveredAt: string | null;
  invoiceId: string | null;
  note: string;
  /** Stop number on the delivery route, when one was planned. */
  routeSeq?: number | null;
}
export interface Invoice {
  id: string;
  number: string;
  orderId: string;
  retailerId: string;
  amount: number;
  date: string;
  dueDate: string;
}
export type PayMode = 'cash' | 'upi' | 'cheque' | 'bank' | 'online';
export interface Payment {
  id: string;
  number: string;
  retailerId: string;
  amount: number;
  mode: PayMode;
  allocations: { invoiceId: string; amount: number }[];
  collectedBy: string;
  collectedByName: string;
  at: string;
  date: string;
  status: 'with_staff' | 'deposited';
  depositedAt: string | null;
  depositRef: string | null;
  depositedBy: string | null;
  note: string;
}
export type PoStatus = 'sent' | 'accepted' | 'dispatched' | 'received' | 'cancelled';
export interface PurchaseOrder {
  id: string;
  number: string;
  manufacturerId: string;
  items: { productId: string; qty: number; cost: number }[];
  total: number;
  status: PoStatus;
  expectedDate: string | null;
  warehouseId: string | null;
  note: string;
  createdAt: string;
  updatedAt: string;
}
export type TaskStatus = 'todo' | 'in_progress' | 'done';
export interface Task {
  id: string;
  staffId: string;
  title: string;
  details: string;
  retailerId: string | null;
  orderId: string | null;
  dueDate: string;
  status: TaskStatus;
  note: string;
  createdAt: string;
  completedAt: string | null;
}
export interface Attendance {
  id: string;
  staffId: string;
  date: string;
  checkIn: string | null;
  checkOut: string | null;
  note: string;
}
export interface DaySummary {
  date: string;
  hoursWorked: number | null;
  tasksDone: { id: string; title: string }[];
  tasksPending: { id: string; title: string }[];
  deliveries: { orderNumber: string; shopName: string }[];
  collections: { shopName: string; mode: PayMode; amount: number; number: string }[];
  collectedTotal: number;
  cashInHand: number;
  depositsMade: { number: string; amount: number; ref: string | null }[];
  outstandingAtShops: { shopName: string; outstanding: number }[];
  ordersBooked: { orderNumber: string; shopName: string }[];
}
export interface DailyReport {
  id: string;
  staffId: string;
  date: string;
  submittedAt: string;
  notes: string;
  summary: DaySummary;
}
export interface Notification {
  id: string;
  to: string;
  text: string;
  link: string;
  at: string;
  read: boolean;
}
export interface Expense {
  id: string;
  date: string;
  category: string;
  amount: number;
  note: string;
}
export interface Activity {
  id: string;
  at: string;
  actor: string;
  text: string;
}

/** A hosted payment page for one bill. */
export interface PaymentLink {
  id: string;
  invoiceId: string;
  retailerId: string;
  amount: number;
  url: string;
  status: 'open' | 'paid' | 'closed';
  paymentId: string | null;
  createdAt: string;
}
/** A WhatsApp message from a shop and what became of it. */
export interface InboundMessage {
  id: string;
  from: string;
  retailerId: string | null;
  text: string;
  at: string;
  status: 'ordered' | 'needs_review' | 'unknown_sender' | 'handled';
  orderId: string | null;
  note: string;
}
export interface Setting {
  id: 'online_pay' | 'whatsapp';
  enabled: boolean;
}

export const COLLECTIONS = [
  'warehouses',
  'manufacturers',
  'products',
  'stock',
  'stockMoves',
  'retailers',
  'orders',
  'invoices',
  'payments',
  'purchaseOrders',
  'tasks',
  'attendance',
  'reports',
  'notifications',
  'expenses',
  'activity',
  'paymentLinks',
  'messages',
  'settings',
] as const;
export type Collection = (typeof COLLECTIONS)[number];

export interface WsData {
  tenant: Tenant;
  accounts: Account[];
  warehouses: Warehouse[];
  manufacturers: Manufacturer[];
  products: Product[];
  stock: StockLine[];
  stockMoves: StockMove[];
  retailers: Retailer[];
  orders: Order[];
  invoices: Invoice[];
  payments: Payment[];
  purchaseOrders: PurchaseOrder[];
  tasks: Task[];
  attendance: Attendance[];
  reports: DailyReport[];
  notifications: Notification[];
  expenses: Expense[];
  activity: Activity[];
  paymentLinks: PaymentLink[];
  messages: InboundMessage[];
  settings: Setting[];
}

export type WsChange =
  | { op: 'put'; col: Collection; rec: { id: string } }
  | { op: 'del'; col: Collection; id: string }
  | { op: 'tenant'; rec: Tenant }
  | { op: 'account'; rec: Account };

export interface WsCtx {
  now: string;
  actor: Account;
  newId: (prefix: string) => string;
  /** Hashes a PIN or password; injected so the engine stays free of crypto libraries. */
  hashSecret: (secret: string) => string;
  /** Random 6-digit PIN; injected for testability. */
  newPin: () => string;
}

export interface WsResult<T = unknown> {
  result: T;
  changes: WsChange[];
}

/* ================================ Helpers ================================ */

export const istDate = (iso: string): string => new Date(new Date(iso).getTime() + 330 * 60000).toISOString().slice(0, 10);

export function addDays(iso: string, days: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function daysBetween(a: string, b: string): number {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86400000);
}

export function normalizePhone(raw: unknown): string {
  const digits = String(raw ?? '').replace(/\D/g, '');
  const ten = digits.length === 12 && digits.startsWith('91') ? digits.slice(2) : digits.length === 11 && digits.startsWith('0') ? digits.slice(1) : digits;
  if (!/^[6-9]\d{9}$/.test(ten)) fail('validation', 'Enter a 10-digit Indian mobile number');
  return ten;
}

const text = (v: unknown, what: string, opts: { required?: boolean; max?: number } = {}): string => {
  const s = typeof v === 'string' ? v.trim() : v === undefined || v === null ? '' : String(v).trim();
  if (opts.required && !s) fail('validation', `${what} is required`);
  if (s.length > (opts.max ?? 200)) fail('validation', `${what} is too long`);
  return s;
};

const wholeNumber = (v: unknown, what: string, opts: { min?: number; max?: number } = {}): number => {
  const n = typeof v === 'string' && v.trim() !== '' ? Number(v) : v;
  if (typeof n !== 'number' || !Number.isInteger(n)) return fail('validation', `${what} must be a whole number`);
  if (opts.min !== undefined && n < opts.min) fail('validation', `${what} must be at least ${opts.min}`);
  if (opts.max !== undefined && n > opts.max) fail('validation', `${what} must be at most ${opts.max}`);
  return n;
};

/** Money arrives in paise (integers). */
const money = (v: unknown, what: string, opts: { min?: number } = {}): number => wholeNumber(v, what, { min: opts.min ?? 0, max: 100_000_000_00 });

/** Latitude and longitude, both or neither. undefined keeps what was stored; null or '' clears it. */
const latLng = (input: Record<string, unknown>, old?: { lat?: number | null; lng?: number | null }): { lat: number | null; lng: number | null } => {
  if (input.lat === undefined && input.lng === undefined) return { lat: old?.lat ?? null, lng: old?.lng ?? null };
  const blank = (v: unknown) => v === null || v === undefined || v === '';
  if (blank(input.lat) && blank(input.lng)) return { lat: null, lng: null };
  const lat = Number(input.lat);
  const lng = Number(input.lng);
  if (blank(input.lat) || blank(input.lng) || !(Math.abs(lat) <= 90) || !(Math.abs(lng) <= 180)) fail('validation', 'Enter a valid latitude and longitude, like 12.9716, 77.5946');
  return { lat: Math.round(lat * 1e6) / 1e6, lng: Math.round(lng * 1e6) / 1e6 };
};

const isoDate = (v: unknown, what: string): string => {
  const s = text(v, what, { required: true });
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s) || Number.isNaN(Date.parse(`${s}T00:00:00Z`))) fail('validation', `${what} must be a date (YYYY-MM-DD)`);
  return s;
};

export const formatInr = (paise: number): string =>
  `₹${(paise / 100).toLocaleString('en-IN', { maximumFractionDigits: 2, minimumFractionDigits: paise % 100 ? 2 : 0 })}`;

function nextNumber(list: { number: string }[], prefix: string): string {
  const max = list.reduce((m, x) => {
    const n = Number(x.number.slice(prefix.length + 1));
    return Number.isFinite(n) && n > m ? n : m;
  }, 0);
  return `${prefix}-${String(max + 1).padStart(4, '0')}`;
}

/** Working copy that records every change so later steps of one command see earlier ones. */
class Draft {
  readonly changes: WsChange[] = [];
  constructor(public data: WsData, private ctx: WsCtx) {}

  put<C extends Collection>(col: C, rec: WsData[C][number]): void {
    const list = this.data[col] as { id: string }[];
    const i = list.findIndex((x) => x.id === rec.id);
    const next = [...list];
    if (i >= 0) next[i] = rec;
    else next.push(rec);
    this.data = { ...this.data, [col]: next };
    this.changes.push({ op: 'put', col, rec });
  }

  del(col: Collection, id: string): void {
    this.data = { ...this.data, [col]: (this.data[col] as { id: string }[]).filter((x) => x.id !== id) };
    this.changes.push({ op: 'del', col, id });
  }

  tenant(rec: Tenant): void {
    this.data = { ...this.data, tenant: rec };
    this.changes.push({ op: 'tenant', rec });
  }

  account(rec: Account): void {
    const i = this.data.accounts.findIndex((a) => a.id === rec.id);
    const next = [...this.data.accounts];
    if (i >= 0) next[i] = rec;
    else next.push(rec);
    this.data = { ...this.data, accounts: next };
    this.changes.push({ op: 'account', rec });
  }

  notify(to: string | string[], textMsg: string, link = ''): void {
    for (const id of Array.isArray(to) ? to : [to]) {
      if (!id || id === this.ctx.actor.id) continue;
      this.put('notifications', { id: this.ctx.newId('ntf'), to: id, text: textMsg, link, at: this.ctx.now, read: false });
    }
  }

  log(textMsg: string): void {
    this.put('activity', { id: this.ctx.newId('act'), at: this.ctx.now, actor: this.ctx.actor.name, text: textMsg });
  }

  ownerIds(): string[] {
    return this.data.accounts.filter((a) => a.role === 'owner' && a.active).map((a) => a.id);
  }
}

/* ============================ Derived figures ============================ */

/**
 * Lookup indexes, built once per version of a list. Lists are never edited in place (every change
 * makes a new array), so the array itself is a safe cache key and old indexes are garbage-collected.
 * This turns the O(bills x payments) and O(products x stock) scans into O(n).
 */
function indexed<T extends object, V>(build: (list: T) => V): (list: T) => V {
  const cache = new WeakMap<T, V>();
  return (list) => {
    let v = cache.get(list);
    if (v === undefined) {
      v = build(list);
      cache.set(list, v);
    }
    return v;
  };
}
const bump = (m: Map<string, number>, k: string, by: number) => void m.set(k, (m.get(k) || 0) + by);

const stockIndex = indexed((list: StockLine[]) => {
  const byProduct = new Map<string, number>();
  const byWarehouse = new Map<string, number>();
  const byBoth = new Map<string, number>();
  for (const s of list) {
    bump(byProduct, s.productId, s.qty);
    bump(byWarehouse, s.warehouseId, s.qty);
    bump(byBoth, `${s.warehouseId}:${s.productId}`, s.qty);
  }
  return { byProduct, byWarehouse, byBoth };
});
const paymentIndex = indexed((list: Payment[]) => {
  const paidByInvoice = new Map<string, number>();
  const advanceByRetailer = new Map<string, number>();
  for (const p of list) {
    let used = 0;
    for (const a of p.allocations) {
      bump(paidByInvoice, a.invoiceId, a.amount);
      used += a.amount;
    }
    bump(advanceByRetailer, p.retailerId, p.amount - used);
  }
  return { paidByInvoice, advanceByRetailer };
});
const invoicesByRetailer = indexed((list: Invoice[]) => {
  const m = new Map<string, Invoice[]>();
  for (const i of list) {
    const l = m.get(i.retailerId);
    if (l) l.push(i);
    else m.set(i.retailerId, [i]);
  }
  return m;
});

export function stockOf(data: WsData, productId: string, warehouseId?: string): number {
  const ix = stockIndex(data.stock);
  return (warehouseId ? ix.byBoth.get(`${warehouseId}:${productId}`) : ix.byProduct.get(productId)) || 0;
}

export function warehouseUsage(data: WsData, warehouseId: string): number {
  return stockIndex(data.stock).byWarehouse.get(warehouseId) || 0;
}

export function invoicePaid(data: WsData, invoiceId: string): number {
  return paymentIndex(data.payments).paidByInvoice.get(invoiceId) || 0;
}

export interface InvoiceView extends Invoice {
  paid: number;
  outstanding: number;
  daysOverdue: number;
}

export function invoiceViews(data: WsData, today: string, retailerId?: string): InvoiceView[] {
  return (retailerId ? invoicesByRetailer(data.invoices).get(retailerId) || [] : data.invoices).map((i) => {
      const paid = invoicePaid(data, i.id);
      return { ...i, paid, outstanding: Math.max(0, i.amount - paid), daysOverdue: Math.max(0, daysBetween(i.dueDate, today)) };
  });
}

export function retailerOutstanding(data: WsData, retailerId: string, today: string): { outstanding: number; overdue: number; advance: number } {
  const inv = invoiceViews(data, today, retailerId);
  const outstanding = inv.reduce((t, i) => t + i.outstanding, 0);
  const overdue = inv.filter((i) => i.daysOverdue > 0).reduce((t, i) => t + i.outstanding, 0);
  return { outstanding, overdue, advance: paymentIndex(data.payments).advanceByRetailer.get(retailerId) || 0 };
}

/* ============================== Permissions ============================== */

function requireRole(ctx: WsCtx, ...roles: (WsRole | StaffCategory)[]): void {
  const a = ctx.actor;
  const ok = roles.some((r) => r === a.role || (a.role === 'staff' && a.staffCategory === r));
  if (!ok) fail('forbidden', 'You do not have access to this action');
}

function requireWritable(data: WsData, today: string): void {
  const t = data.tenant;
  if (t.status === 'trial' && !t.isDemo && today > t.trialEndsAt) {
    fail('expired', `Your free trial ended on ${t.trialEndsAt}. Choose a plan in Settings to keep adding new work; your data is safe and still visible.`);
  }
}

function withinLimit(data: WsData, what: keyof PlanInfo['limits'], current: number): void {
  const plan = planInfo(data.tenant.plan);
  if (current >= plan.limits[what]) {
    fail('limit', `The ${plan.name} plan allows ${plan.limits[what]} ${what}. Upgrade in Settings to add more.`);
  }
}

/* ================================ Commands =============================== */

type Input = Record<string, unknown>;

function find<C extends Collection>(data: WsData, col: C, id: unknown, what: string): WsData[C][number] {
  const rec = (data[col] as { id: string }[]).find((x) => x.id === id);
  if (!rec) return fail('not_found', `${what} not found`);
  return rec as WsData[C][number];
}

function staffAccount(data: WsData, id: unknown, category?: StaffCategory[]): Account {
  const a = data.accounts.find((x) => x.id === id && x.role === 'staff' && x.active);
  if (!a) return fail('not_found', 'Staff member not found');
  if (category && !category.includes(a.staffCategory as StaffCategory)) {
    fail('validation', `${a.name} is not a ${category.map((c) => STAFF_CATEGORIES.find((s) => s.id === c)?.label).join(' or ')}`);
  }
  return a;
}

function adjustStock(d: Draft, ctx: WsCtx, productId: string, warehouseId: string, delta: number, reason: string): void {
  const id = `${warehouseId}:${productId}`;
  const cur = d.data.stock.find((s) => s.id === id)?.qty || 0;
  const next = cur + delta;
  if (next < 0) {
    const p = d.data.products.find((x) => x.id === productId);
    fail('conflict', `Not enough ${p?.name || 'stock'} in that warehouse (have ${cur}, need ${-delta})`);
  }
  if (delta > 0) {
    const w = d.data.warehouses.find((x) => x.id === warehouseId);
    if (w && w.capacity > 0 && warehouseUsage(d.data, warehouseId) + delta > w.capacity) {
      fail('conflict', `${w.name} would go over its capacity of ${w.capacity} units (now holding ${warehouseUsage(d.data, warehouseId)})`);
    }
  }
  if (next === 0) d.del('stock', id);
  else d.put('stock', { id, warehouseId, productId, qty: next });
  d.put('stockMoves', { id: ctx.newId('mv'), at: ctx.now, productId, warehouseId, delta, reason, by: ctx.actor.name });
}

/* ---- Owner: company & masters ---- */

function updateCompany(d: Draft, ctx: WsCtx, input: Input) {
  requireRole(ctx, 'owner');
  const t = d.data.tenant;
  const gstin = text(input.gstin ?? t.gstin ?? '', 'GSTIN', { max: 15 }).toUpperCase();
  if (gstin && !/^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(gstin)) fail('validation', 'GSTIN must look like 29ABCDE1234F1Z5');
  const next: Tenant = {
    ...t,
    companyName: text(input.companyName ?? t.companyName, 'Company name', { required: true, max: 120 }),
    ownerName: text(input.ownerName ?? t.ownerName, 'Owner name', { required: true, max: 80 }),
    phone: input.phone !== undefined ? normalizePhone(input.phone) : t.phone,
    city: text(input.city ?? t.city, 'City', { max: 80 }),
    state: text(input.state ?? t.state, 'State', { max: 60 }),
    gstin: gstin || null,
  };
  d.tenant(next);
  d.log('Updated company details');
  return next;
}

function choosePlan(d: Draft, ctx: WsCtx, input: Input) {
  requireRole(ctx, 'owner');
  const plan = PLANS.find((p) => p.id === input.plan);
  if (!plan) return fail('validation', 'Choose Starter, Growth or Enterprise');
  const t = d.data.tenant;
  const usage = { warehouses: d.data.warehouses.length, staff: d.data.accounts.filter((a) => a.role === 'staff' && a.active).length, retailers: d.data.retailers.length, products: d.data.products.length };
  for (const k of Object.keys(usage) as (keyof typeof usage)[]) {
    if (usage[k] > plan.limits[k]) fail('limit', `You already have ${usage[k]} ${k}; the ${plan.name} plan allows ${plan.limits[k]}`);
  }
  d.tenant({ ...t, plan: plan.id });
  d.log(`Switched to the ${plan.name} plan`);
  return { plan: plan.id, note: 'Online payment is not connected yet. Our team will contact you to activate billing.' };
}

function saveWarehouse(d: Draft, ctx: WsCtx, input: Input) {
  requireRole(ctx, 'owner');
  const existing = input.id ? find(d.data, 'warehouses', input.id, 'Warehouse') : null;
  if (!existing) withinLimit(d.data, 'warehouses', d.data.warehouses.length);
  const capacity = wholeNumber(input.capacity, 'Capacity', { min: 1, max: 100_000_000 });
  if (existing && capacity < warehouseUsage(d.data, existing.id)) {
    fail('validation', `It already holds ${warehouseUsage(d.data, existing.id)} units; capacity cannot be lower`);
  }
  const rec: Warehouse = {
    id: existing?.id || ctx.newId('wh'),
    name: text(input.name, 'Warehouse name', { required: true, max: 80 }),
    location: text(input.location, 'Location', { max: 160 }),
    capacity,
    ...latLng(input, existing ?? undefined),
  };
  if (d.data.warehouses.some((w) => w.id !== rec.id && w.name.toLowerCase() === rec.name.toLowerCase())) fail('conflict', 'A warehouse with that name exists');
  d.put('warehouses', rec);
  d.log(`${existing ? 'Updated' : 'Added'} warehouse ${rec.name} (capacity ${rec.capacity})`);
  return rec;
}

function saveManufacturer(d: Draft, ctx: WsCtx, input: Input) {
  requireRole(ctx, 'owner');
  const existing = input.id ? find(d.data, 'manufacturers', input.id, 'Manufacturer') : null;
  const rec: Manufacturer = {
    id: existing?.id || ctx.newId('mfr'),
    name: text(input.name, 'Manufacturer name', { required: true, max: 120 }),
    contactName: text(input.contactName, 'Contact name', { max: 80 }),
    phone: input.phone ? normalizePhone(input.phone) : '',
    email: text(input.email, 'Email', { max: 120 }),
    leadDays: input.leadDays === undefined || input.leadDays === '' ? 7 : wholeNumber(input.leadDays, 'Lead time', { min: 0, max: 120 }),
  };
  d.put('manufacturers', rec);
  d.log(`${existing ? 'Updated' : 'Added'} manufacturer ${rec.name}`);
  return rec;
}

function saveProduct(d: Draft, ctx: WsCtx, input: Input) {
  requireRole(ctx, 'owner');
  const existing = input.id ? find(d.data, 'products', input.id, 'Product') : null;
  if (!existing) withinLimit(d.data, 'products', d.data.products.length);
  const sku = text(input.sku, 'SKU / code', { required: true, max: 40 }).toUpperCase();
  if (d.data.products.some((p) => p.id !== existing?.id && p.sku === sku)) fail('conflict', `SKU ${sku} is already used`);
  const manufacturerId = input.manufacturerId ? String(input.manufacturerId) : null;
  if (manufacturerId) find(d.data, 'manufacturers', manufacturerId, 'Manufacturer');
  const gstRate = input.gstRate === undefined || input.gstRate === '' ? 18 : Number(input.gstRate);
  if (![0, 5, 12, 18, 28].includes(gstRate)) fail('validation', 'GST rate must be 0, 5, 12, 18 or 28');
  const rec: Product = {
    id: existing?.id || ctx.newId('prd'),
    sku,
    name: text(input.name, 'Product name', { required: true, max: 120 }),
    unit: text(input.unit, 'Unit', { max: 20 }) || 'Pcs',
    sellingPrice: money(input.sellingPrice, 'Selling price', { min: 1 }),
    costPrice: money(input.costPrice, 'Cost price', { min: 0 }),
    manufacturerId,
    reorderLevel: input.reorderLevel === undefined || input.reorderLevel === '' ? 0 : wholeNumber(input.reorderLevel, 'Reorder level', { min: 0 }),
    gstRate,
    hsn: text(input.hsn, 'HSN', { max: 8 }),
    active: input.active === undefined ? existing?.active ?? true : Boolean(input.active),
  };
  d.put('products', rec);
  d.log(`${existing ? 'Updated' : 'Added'} product ${rec.name}`);
  return rec;
}

function saveRetailer(d: Draft, ctx: WsCtx, input: Input) {
  requireRole(ctx, 'owner', 'sales');
  const existing = input.id ? find(d.data, 'retailers', input.id, 'Retailer') : null;
  if (!existing) withinLimit(d.data, 'retailers', d.data.retailers.length);
  const isOwner = ctx.actor.role === 'owner';
  if (existing && !isOwner) fail('forbidden', 'Only the owner can edit a shop');
  const phone = normalizePhone(input.phone);
  if (d.data.retailers.some((r) => r.id !== existing?.id && r.phone === phone)) fail('conflict', 'A shop with that phone number exists');
  const sales = input.salesStaffId ? staffAccount(d.data, input.salesStaffId, ['sales']).id : isOwner ? null : ctx.actor.id;
  const collector = input.collectorId ? staffAccount(d.data, input.collectorId, ['collection', 'delivery']).id : null;
  const rec: Retailer = {
    id: existing?.id || ctx.newId('rtl'),
    shopName: text(input.shopName, 'Shop name', { required: true, max: 120 }),
    ownerName: text(input.ownerName, 'Owner name', { max: 80 }),
    phone,
    area: text(input.area, 'Area / route', { max: 80 }),
    address: text(input.address, 'Address', { max: 240 }),
    gstin: text(input.gstin, 'GSTIN', { max: 15 }).toUpperCase(),
    // Credit terms are the owner's call; a salesperson's new shop starts on cash terms.
    creditLimit: isOwner && input.creditLimit !== undefined && input.creditLimit !== '' ? money(input.creditLimit, 'Credit limit') : existing?.creditLimit ?? 0,
    creditDays: isOwner && input.creditDays !== undefined && input.creditDays !== '' ? wholeNumber(input.creditDays, 'Credit days', { min: 0, max: 180 }) : existing?.creditDays ?? 7,
    salesStaffId: sales ?? existing?.salesStaffId ?? null,
    collectorId: collector ?? (isOwner ? null : existing?.collectorId ?? null),
    ...latLng(input, existing ?? undefined),
  };
  d.put('retailers', rec);
  d.log(`${existing ? 'Updated' : 'Added'} shop ${rec.shopName}`);
  if (!isOwner) d.notify(d.ownerIds(), `${ctx.actor.name} added a new shop: ${rec.shopName} (${rec.area || 'no area'})`, 'retailers');
  return rec;
}

/** Field staff standing at a shop can pin it on the map, which is what makes route planning work. */
function setShopLocation(d: Draft, ctx: WsCtx, input: Input) {
  requireRole(ctx, 'owner', 'sales', 'delivery', 'collection');
  const r = find(d.data, 'retailers', input.id, 'Shop');
  const at = latLng(input);
  if (at.lat === null) fail('validation', 'No location was received');
  d.put('retailers', { ...r, ...at });
  d.log(`${ctx.actor.name} pinned ${r.shopName} on the map`);
  return { id: r.id, ...at };
}

/* ---- Logins ---- */

function addStaff(d: Draft, ctx: WsCtx, input: Input) {
  requireRole(ctx, 'owner');
  withinLimit(d.data, 'staff', d.data.accounts.filter((a) => a.role === 'staff' && a.active).length);
  const category = STAFF_CATEGORIES.find((c) => c.id === input.category)?.id;
  if (!category) return fail('validation', 'Choose a staff category');
  const phone = normalizePhone(input.phone);
  if (d.data.accounts.some((a) => a.phone === phone && a.active)) fail('conflict', 'Someone in this workspace already uses that phone number');
  const pin = ctx.newPin();
  const acc: Account = {
    id: ctx.newId('acc'),
    tenantId: d.data.tenant.id,
    role: 'staff',
    name: text(input.name, 'Name', { required: true, max: 80 }),
    email: null,
    phone,
    secretHash: ctx.hashSecret(pin),
    staffCategory: category,
    refId: null,
    active: true,
    createdAt: ctx.now,
  };
  d.account(acc);
  d.log(`Added ${STAFF_CATEGORIES.find((c) => c.id === category)?.label.toLowerCase()} ${acc.name}`);
  return { account: publicAccount(acc), pin };
}

function updateStaff(d: Draft, ctx: WsCtx, input: Input) {
  requireRole(ctx, 'owner');
  const acc = d.data.accounts.find((a) => a.id === input.id && a.role === 'staff');
  if (!acc) return fail('not_found', 'Staff member not found');
  const category = input.category ? STAFF_CATEGORIES.find((c) => c.id === input.category)?.id : acc.staffCategory;
  if (!category) return fail('validation', 'Choose a staff category');
  const next = { ...acc, name: input.name !== undefined ? text(input.name, 'Name', { required: true }) : acc.name, staffCategory: category, active: input.active === undefined ? acc.active : Boolean(input.active) };
  if (!acc.active && next.active) withinLimit(d.data, 'staff', d.data.accounts.filter((a) => a.role === 'staff' && a.active).length);
  d.account(next);
  d.log(`${next.active ? 'Updated' : 'Deactivated'} staff ${next.name}`);
  return publicAccount(next);
}

/** Give a retailer or manufacturer their own login. */
function grantLogin(d: Draft, ctx: WsCtx, input: Input) {
  requireRole(ctx, 'owner');
  const role = input.role === 'manufacturer' ? 'manufacturer' : input.role === 'retailer' ? 'retailer' : fail('validation', 'role must be retailer or manufacturer');
  const ref = role === 'retailer' ? find(d.data, 'retailers', input.refId, 'Retailer') : find(d.data, 'manufacturers', input.refId, 'Manufacturer');
  const name = role === 'retailer' ? (ref as Retailer).shopName : (ref as Manufacturer).name;
  const phone = normalizePhone(input.phone ?? (ref as Retailer | Manufacturer).phone);
  const existing = d.data.accounts.find((a) => a.role === role && a.refId === ref.id);
  if (d.data.accounts.some((a) => a.phone === phone && a.active && a.id !== existing?.id)) fail('conflict', 'Someone in this workspace already uses that phone number');
  const pin = ctx.newPin();
  const acc: Account = existing
    ? { ...existing, phone, secretHash: ctx.hashSecret(pin), active: true, name }
    : { id: ctx.newId('acc'), tenantId: d.data.tenant.id, role, name, email: null, phone, secretHash: ctx.hashSecret(pin), staffCategory: null, refId: ref.id, active: true, createdAt: ctx.now };
  d.account(acc);
  d.log(`Gave ${name} a ${role} login`);
  return { account: publicAccount(acc), pin };
}

function resetPin(d: Draft, ctx: WsCtx, input: Input) {
  requireRole(ctx, 'owner');
  const acc = d.data.accounts.find((a) => a.id === input.id && a.role !== 'owner');
  if (!acc) return fail('not_found', 'Login not found');
  const pin = ctx.newPin();
  d.account({ ...acc, secretHash: ctx.hashSecret(pin) });
  d.log(`Reset the PIN for ${acc.name}`);
  return { account: publicAccount(acc), pin };
}

function revokeLogin(d: Draft, ctx: WsCtx, input: Input) {
  requireRole(ctx, 'owner');
  const acc = d.data.accounts.find((a) => a.id === input.id && a.role !== 'owner');
  if (!acc) return fail('not_found', 'Login not found');
  d.account({ ...acc, active: false });
  d.log(`Turned off the login for ${acc.name}`);
  return publicAccount({ ...acc, active: false });
}

/* ---- Stock ---- */

function stockIn(d: Draft, ctx: WsCtx, input: Input) {
  requireRole(ctx, 'owner', 'labour', 'supervisor');
  const p = find(d.data, 'products', input.productId, 'Product');
  const w = find(d.data, 'warehouses', input.warehouseId, 'Warehouse');
  const qty = wholeNumber(input.qty, 'Quantity', { min: 1 });
  adjustStock(d, ctx, p.id, w.id, qty, text(input.reason, 'Reason', { max: 120 }) || 'Stock in');
  d.log(`Added ${qty} ${p.unit} of ${p.name} to ${w.name}`);
  if (ctx.actor.role !== 'owner') d.notify(d.ownerIds(), `${ctx.actor.name} added ${qty} ${p.unit} of ${p.name} to ${w.name}`, 'inventory');
  return { productId: p.id, warehouseId: w.id, qty: stockOf(d.data, p.id, w.id) };
}

function adjustStockCmd(d: Draft, ctx: WsCtx, input: Input) {
  requireRole(ctx, 'owner', 'labour', 'supervisor');
  const p = find(d.data, 'products', input.productId, 'Product');
  const w = find(d.data, 'warehouses', input.warehouseId, 'Warehouse');
  const delta = wholeNumber(input.delta, 'Change', {});
  if (delta === 0) fail('validation', 'Enter a non-zero change');
  const reason = text(input.reason, 'Reason', { required: true, max: 120 });
  adjustStock(d, ctx, p.id, w.id, delta, reason);
  d.log(`Adjusted ${p.name} in ${w.name} by ${delta > 0 ? '+' : ''}${delta}: ${reason}`);
  if (ctx.actor.role !== 'owner') d.notify(d.ownerIds(), `${ctx.actor.name} adjusted ${p.name} by ${delta}: ${reason}`, 'inventory');
  return { qty: stockOf(d.data, p.id, w.id) };
}

function transferStock(d: Draft, ctx: WsCtx, input: Input) {
  requireRole(ctx, 'owner', 'labour', 'supervisor');
  const p = find(d.data, 'products', input.productId, 'Product');
  const from = find(d.data, 'warehouses', input.fromId, 'Source warehouse');
  const to = find(d.data, 'warehouses', input.toId, 'Destination warehouse');
  if (from.id === to.id) fail('validation', 'Choose two different warehouses');
  const qty = wholeNumber(input.qty, 'Quantity', { min: 1 });
  adjustStock(d, ctx, p.id, from.id, -qty, `Transfer to ${to.name}`);
  adjustStock(d, ctx, p.id, to.id, qty, `Transfer from ${from.name}`);
  d.log(`Moved ${qty} ${p.unit} of ${p.name} from ${from.name} to ${to.name}`);
  return { ok: true };
}

/* ---- Orders ---- */

function createOrder(d: Draft, ctx: WsCtx, input: Input) {
  requireRole(ctx, 'owner', 'sales', 'retailer');
  const retailerId = ctx.actor.role === 'retailer' ? ctx.actor.refId : input.retailerId;
  const r = find(d.data, 'retailers', retailerId, 'Shop');
  if (!Array.isArray(input.items) || input.items.length === 0) fail('validation', 'Add at least one product');
  const merged = new Map<string, number>();
  for (const raw of input.items as Input[]) {
    const p = find(d.data, 'products', raw?.productId, 'Product');
    if (!p.active) fail('validation', `${p.name} is not on sale`);
    merged.set(p.id, (merged.get(p.id) || 0) + wholeNumber(raw.qty, `Quantity of ${p.name}`, { min: 1, max: 1_000_000 }));
  }
  const items: OrderItem[] = [...merged].map(([productId, qty]) => {
    const p = d.data.products.find((x) => x.id === productId) as Product;
    return { productId, qty, price: p.sellingPrice, cost: p.costPrice };
  });
  const order: Order = {
    id: ctx.newId('ord'),
    number: nextNumber(d.data.orders, 'ORD'),
    retailerId: r.id,
    items,
    total: items.reduce((t, i) => t + i.qty * i.price, 0),
    status: 'placed',
    createdBy: ctx.actor.id,
    createdByName: ctx.actor.name,
    createdAt: ctx.now,
    approvedAt: null,
    warehouseId: null,
    deliveryStaffId: null,
    deliveredAt: null,
    invoiceId: null,
    note: text(input.note, 'Note', { max: 240 }),
  };
  d.put('orders', order);
  d.log(`${order.number} booked for ${r.shopName} by ${ctx.actor.name}`);
  d.notify(d.ownerIds(), `New order ${order.number} from ${r.shopName} (${items.length} item${items.length > 1 ? 's' : ''})`, 'orders');
  return order;
}

function pickWarehouse(data: WsData, items: OrderItem[], preferred?: unknown): string {
  const candidates = preferred ? data.warehouses.filter((w) => w.id === preferred) : data.warehouses;
  const ok = candidates.find((w) => items.every((i) => stockOf(data, i.productId, w.id) >= i.qty));
  if (ok) return ok.id;
  const short = items
    .filter((i) => stockOf(data, i.productId) < i.qty)
    .map((i) => `${data.products.find((p) => p.id === i.productId)?.name} (have ${stockOf(data, i.productId)}, need ${i.qty})`);
  return fail(
    'conflict',
    short.length ? `Not enough stock: ${short.join(', ')}` : 'No single warehouse has every item; transfer stock first or choose another warehouse'
  );
}

function approveOrder(d: Draft, ctx: WsCtx, input: Input) {
  requireRole(ctx, 'owner');
  const o = find(d.data, 'orders', input.id, 'Order');
  if (o.status !== 'placed') fail('conflict', `${o.number} is already ${o.status.replace(/_/g, ' ')}`);
  const r = find(d.data, 'retailers', o.retailerId, 'Shop');
  const today = istDate(ctx.now);
  const { outstanding, overdue } = retailerOutstanding(d.data, r.id, today);
  if (!input.override) {
    if (r.creditLimit > 0 && outstanding + o.total > r.creditLimit) {
      fail('conflict', `${r.shopName} would owe ${formatInr(outstanding + o.total)}, above the credit limit of ${formatInr(r.creditLimit)}. Approve anyway to override.`);
    }
    if (overdue > 0) fail('conflict', `${r.shopName} has ${formatInr(overdue)} overdue. Approve anyway to override.`);
  }
  const warehouseId = pickWarehouse(d.data, o.items, input.warehouseId);
  for (const i of o.items) adjustStock(d, ctx, i.productId, warehouseId, -i.qty, `Order ${o.number}`);
  const inv: Invoice = {
    id: ctx.newId('inv'),
    number: nextNumber(d.data.invoices, 'INV'),
    orderId: o.id,
    retailerId: r.id,
    amount: o.total,
    date: today,
    dueDate: addDays(today, r.creditDays),
  };
  d.put('invoices', inv);
  const next: Order = { ...o, status: 'approved', approvedAt: ctx.now, warehouseId, invoiceId: inv.id };
  d.put('orders', next);
  // The advance a shop already paid settles the new bill first.
  autoAllocateAdvance(d, r.id, today);
  d.log(`Approved ${o.number} for ${r.shopName}; bill ${inv.number} raised`);
  d.notify(accountsFor(d.data, 'retailer', r.id), `Your order ${o.number} is approved. Bill ${inv.number}, due ${inv.dueDate}.`, 'orders');
  if (o.createdBy !== ctx.actor.id) d.notify(o.createdBy, `${o.number} for ${r.shopName} was approved`, 'orders');
  return next;
}

function accountsFor(data: WsData, role: 'retailer' | 'manufacturer', refId: string): string[] {
  return data.accounts.filter((a) => a.role === role && a.refId === refId && a.active).map((a) => a.id);
}

function cancelOrder(d: Draft, ctx: WsCtx, input: Input) {
  requireRole(ctx, 'owner', 'retailer');
  const o = find(d.data, 'orders', input.id, 'Order');
  if (ctx.actor.role === 'retailer' && (o.retailerId !== ctx.actor.refId || o.status !== 'placed')) {
    fail('forbidden', 'You can cancel only your own orders that are not approved yet');
  }
  if (o.status === 'delivered' || o.status === 'cancelled') fail('conflict', `${o.number} is already ${o.status}`);
  if (o.invoiceId && invoicePaid(d.data, o.invoiceId) > 0) fail('conflict', 'This bill has payments against it; it cannot be cancelled');
  if (o.status !== 'placed' && o.warehouseId) {
    for (const i of o.items) adjustStock(d, ctx, i.productId, o.warehouseId, i.qty, `Cancelled ${o.number}`);
  }
  if (o.invoiceId) d.del('invoices', o.invoiceId);
  for (const t of d.data.tasks.filter((t) => t.orderId === o.id && t.status !== 'done')) d.del('tasks', t.id);
  const next: Order = { ...o, status: 'cancelled', invoiceId: null };
  d.put('orders', next);
  d.log(`Cancelled ${o.number}`);
  const r = d.data.retailers.find((x) => x.id === o.retailerId);
  if (ctx.actor.role === 'owner') d.notify(accountsFor(d.data, 'retailer', o.retailerId), `Order ${o.number} was cancelled`, 'orders');
  else d.notify(d.ownerIds(), `${r?.shopName} cancelled ${o.number}`, 'orders');
  if (o.deliveryStaffId) d.notify(o.deliveryStaffId, `${o.number} was cancelled; no delivery needed`, 'today');
  return next;
}

function assignDelivery(d: Draft, ctx: WsCtx, input: Input) {
  requireRole(ctx, 'owner');
  const o = find(d.data, 'orders', input.id, 'Order');
  if (o.status !== 'approved' && o.status !== 'out_for_delivery') fail('conflict', `Approve ${o.number} before assigning delivery`);
  const staff = staffAccount(d.data, input.staffId, ['delivery']);
  const r = find(d.data, 'retailers', o.retailerId, 'Shop');
  for (const t of d.data.tasks.filter((t) => t.orderId === o.id && t.status !== 'done')) d.del('tasks', t.id);
  const seq = input.seq === undefined ? null : wholeNumber(input.seq, 'Stop number', { min: 1 });
  const next: Order = { ...o, status: 'out_for_delivery', deliveryStaffId: staff.id, routeSeq: seq };
  d.put('orders', next);
  d.put('tasks', {
    id: ctx.newId('tsk'),
    staffId: staff.id,
    title: `${seq ? `Stop ${seq}: ` : ''}Deliver ${o.number} to ${r.shopName}`,
    details: `${r.address || r.area}${r.phone ? ` · ${r.phone}` : ''}`,
    retailerId: r.id,
    orderId: o.id,
    dueDate: input.date ? isoDate(input.date, 'Delivery date') : istDate(ctx.now),
    status: 'todo',
    note: '',
    createdAt: ctx.now,
    completedAt: null,
  });
  d.log(`${o.number} assigned to ${staff.name} for delivery`);
  d.notify(staff.id, `New delivery: ${o.number} to ${r.shopName}`, 'today');
  d.notify(accountsFor(d.data, 'retailer', r.id), `Your order ${o.number} is out for delivery with ${staff.name}`, 'orders');
  return next;
}

/** Sends out a whole route plan at once: either every stop is assigned or none is. */
function dispatchRoutes(d: Draft, ctx: WsCtx, input: Input) {
  requireRole(ctx, 'owner');
  if (!Array.isArray(input.routes) || input.routes.length === 0) fail('validation', 'There is no route to send');
  const seen = new Set<string>();
  let stops = 0;
  for (const route of input.routes as Input[]) {
    const ids = Array.isArray(route?.orderIds) ? (route.orderIds as unknown[]).map(String) : [];
    ids.forEach((id, i) => {
      if (seen.has(id)) fail('validation', 'An order appears twice in this plan');
      seen.add(id);
      assignDelivery(d, ctx, { id, staffId: route.staffId, date: input.date, seq: i + 1 });
      stops += 1;
    });
  }
  if (!stops) fail('validation', 'There is no stop in this plan');
  return { stops };
}

function markDelivered(d: Draft, ctx: WsCtx, input: Input) {
  requireRole(ctx, 'owner', 'delivery');
  const o = find(d.data, 'orders', input.id, 'Order');
  if (ctx.actor.role === 'staff' && o.deliveryStaffId !== ctx.actor.id) fail('forbidden', 'This delivery is not assigned to you');
  if (o.status !== 'out_for_delivery' && o.status !== 'approved') fail('conflict', `${o.number} is ${o.status.replace(/_/g, ' ')}`);
  const next: Order = { ...o, status: 'delivered', deliveredAt: ctx.now };
  d.put('orders', next);
  for (const t of d.data.tasks.filter((t) => t.orderId === o.id && t.status !== 'done')) {
    d.put('tasks', { ...t, status: 'done', completedAt: ctx.now, note: text(input.note, 'Note', { max: 240 }) || t.note });
  }
  const r = d.data.retailers.find((x) => x.id === o.retailerId);
  d.log(`${o.number} delivered to ${r?.shopName}`);
  d.notify(d.ownerIds(), `${ctx.actor.name} delivered ${o.number} to ${r?.shopName}`, 'orders');
  d.notify(accountsFor(d.data, 'retailer', o.retailerId), `Order ${o.number} was delivered`, 'orders');
  return next;
}

/* ---- Payments, collection & banking ---- */

function allocateOldestFirst(data: WsData, retailerId: string, amount: number, today: string, prefer?: string): { invoiceId: string; amount: number }[] {
  const open = invoiceViews(data, today, retailerId)
    .filter((i) => i.outstanding > 0)
    .sort((a, b) => (a.id === prefer ? -1 : b.id === prefer ? 1 : a.dueDate.localeCompare(b.dueDate) || a.number.localeCompare(b.number)));
  const out: { invoiceId: string; amount: number }[] = [];
  let left = amount;
  for (const i of open) {
    if (left <= 0) break;
    const take = Math.min(left, i.outstanding);
    out.push({ invoiceId: i.id, amount: take });
    left -= take;
  }
  return out;
}

function autoAllocateAdvance(d: Draft, retailerId: string, today: string): void {
  for (const p of d.data.payments.filter((x) => x.retailerId === retailerId)) {
    const free = p.amount - p.allocations.reduce((t, a) => t + a.amount, 0);
    if (free <= 0) continue;
    const extra = allocateOldestFirst(d.data, retailerId, free, today);
    if (extra.length === 0) continue;
    const merged = p.allocations.map((a) => ({ ...a }));
    for (const a of extra) {
      const cur = merged.find((m) => m.invoiceId === a.invoiceId);
      if (cur) cur.amount += a.amount;
      else merged.push({ ...a });
    }
    d.put('payments', { ...p, allocations: merged });
  }
}

function recordPayment(d: Draft, ctx: WsCtx, input: Input) {
  requireRole(ctx, 'owner', 'collection', 'delivery', 'sales');
  const r = find(d.data, 'retailers', input.retailerId, 'Shop');
  const amount = money(input.amount, 'Amount', { min: 100 });
  const mode = (['cash', 'upi', 'cheque', 'bank'] as PayMode[]).find((m) => m === input.mode);
  if (!mode) return fail('validation', 'Mode must be cash, UPI, cheque or bank transfer');
  return savePayment(d, ctx, r, amount, mode, input);
}

function savePayment(d: Draft, ctx: WsCtx, r: Retailer, amount: number, mode: PayMode, input: Input, id = ctx.newId('pay')): Payment {
  const today = istDate(ctx.now);
  const allocations = allocateOldestFirst(d.data, r.id, amount, today, input.invoiceId ? String(input.invoiceId) : undefined);
  // UPI, bank and online payments land in the bank directly; cash and cheques stay with the collector until deposited.
  const direct = mode !== 'cash' && mode !== 'cheque';
  const pay: Payment = {
    id,
    number: nextNumber(d.data.payments, 'RCP'),
    retailerId: r.id,
    amount,
    mode,
    allocations,
    collectedBy: ctx.actor.id,
    collectedByName: ctx.actor.name,
    at: ctx.now,
    date: today,
    status: direct ? 'deposited' : 'with_staff',
    depositedAt: direct ? ctx.now : null,
    depositRef: direct ? text(input.reference, 'Reference', { max: 60 }) || null : null,
    depositedBy: direct ? ctx.actor.id : null,
    note: text(input.note, 'Note', { max: 240 }),
  };
  d.put('payments', pay);
  d.log(`${ctx.actor.name} collected ${formatInr(amount)} (${mode}) from ${r.shopName}`);
  d.notify(d.ownerIds(), `${ctx.actor.name} collected ${formatInr(amount)} by ${mode} from ${r.shopName}`, 'money');
  d.notify(accountsFor(d.data, 'retailer', r.id), `Payment of ${formatInr(amount)} received (${pay.number}). Thank you!`, 'bills');
  return pay;
}

/* ---- Changes made by connected services, never by a login ---- */

function openPaymentLink(d: Draft, _ctx: WsCtx, input: Input) {
  const link = input.link as PaymentLink;
  for (const l of d.data.paymentLinks.filter((l) => l.invoiceId === link.invoiceId && l.status === 'open')) d.put('paymentLinks', { ...l, status: 'closed' });
  d.put('paymentLinks', link);
  return link;
}

function closePaymentLink(d: Draft, _ctx: WsCtx, input: Input) {
  const l = d.data.paymentLinks.find((x) => x.id === input.id);
  if (l && l.status === 'open') d.put('paymentLinks', { ...l, status: 'closed' });
  return { ok: true };
}

/**
 * Books money the gateway says arrived. The payment id comes from the gateway's own id, so the same
 * payment reported by a webhook, its retry and the reconciler is booked exactly once.
 */
function settlePaymentLink(d: Draft, ctx: WsCtx, input: Input) {
  const l = find(d.data, 'paymentLinks', input.id, 'Payment link');
  const id = `pay_${text(input.gatewayPaymentId, 'Payment id', { required: true, max: 60 })}`;
  const already = d.data.payments.find((p) => p.id === id);
  if (already) return { payment: already, duplicate: true };
  const r = find(d.data, 'retailers', l.retailerId, 'Shop');
  const payment = savePayment(d, ctx, r, money(input.amount, 'Amount', { min: 1 }), 'online', { invoiceId: l.invoiceId, reference: input.gatewayPaymentId }, id);
  d.put('paymentLinks', { ...l, status: 'paid', paymentId: id });
  return { payment, duplicate: false };
}

/**
 * Files a shop's WhatsApp message and, when products were recognised, books the order in the same step.
 * A message is filed once by its id, so a repeated webhook cannot book a second order.
 */
function ingestMessage(d: Draft, ctx: WsCtx, input: Input) {
  const m = input.message as InboundMessage;
  if (d.data.messages.some((x) => x.id === m.id)) return { duplicate: true, order: null };
  const shop = d.data.retailers.find((r) => r.id === m.retailerId);
  let order: Order | null = null;
  let status = m.status;
  let note = m.note;
  if (shop && Array.isArray(input.items) && input.items.length) {
    try {
      requireWritable(d.data, istDate(ctx.now));
      const as: Account = { ...ctx.actor, role: 'retailer', refId: shop.id, name: `${shop.shopName} (WhatsApp)` };
      order = createOrder(d, { ...ctx, actor: as }, { items: input.items, note: `WhatsApp: ${m.text}`.slice(0, 240) });
    } catch (err) {
      if (!(err instanceof WsError)) throw err;
      status = 'needs_review';
      note = err.message;
    }
  }
  d.put('messages', { ...m, status, note, orderId: order?.id ?? null });
  if (status !== 'ordered') d.notify(d.ownerIds(), `WhatsApp message to check from ${shop?.shopName || `+${m.from}`}`, 'whatsapp');
  return { duplicate: false, order };
}

function saveSetting(d: Draft, ctx: WsCtx, input: Input) {
  d.put('settings', { id: input.id as Setting['id'], enabled: Boolean(input.enabled) });
  d.log(`${input.enabled ? 'Connected' : 'Disconnected'} ${input.id === 'whatsapp' ? 'WhatsApp' : 'online payments'}`);
  void ctx;
  return { ok: true };
}

function resolveMessage(d: Draft, ctx: WsCtx, input: Input) {
  requireRole(ctx, 'owner');
  const m = find(d.data, 'messages', input.id, 'Message');
  const next: InboundMessage = { ...m, status: 'handled', orderId: input.orderId ? find(d.data, 'orders', input.orderId, 'Order').id : m.orderId };
  d.put('messages', next);
  return next;
}

function depositPayments(d: Draft, ctx: WsCtx, input: Input) {
  requireRole(ctx, 'owner', 'banking');
  const ids = Array.isArray(input.paymentIds) ? (input.paymentIds as unknown[]).map(String) : [];
  if (ids.length === 0) fail('validation', 'Choose the collections you deposited');
  const ref = text(input.reference, 'Bank reference / slip number', { required: true, max: 60 });
  let total = 0;
  for (const id of ids) {
    const p = find(d.data, 'payments', id, 'Collection');
    if (p.status === 'deposited') fail('conflict', `${p.number} is already deposited`);
    d.put('payments', { ...p, status: 'deposited', depositedAt: ctx.now, depositRef: ref, depositedBy: ctx.actor.id });
    total += p.amount;
  }
  d.log(`${ctx.actor.name} deposited ${formatInr(total)} (${ids.length} collection${ids.length > 1 ? 's' : ''}), ref ${ref}`);
  d.notify(d.ownerIds(), `${ctx.actor.name} deposited ${formatInr(total)} in the bank (ref ${ref})`, 'money');
  return { total, count: ids.length };
}

/* ---- Purchase orders ---- */

function createPurchaseOrder(d: Draft, ctx: WsCtx, input: Input) {
  requireRole(ctx, 'owner');
  const m = find(d.data, 'manufacturers', input.manufacturerId, 'Manufacturer');
  if (!Array.isArray(input.items) || input.items.length === 0) fail('validation', 'Add at least one product');
  const items = (input.items as Input[]).map((raw) => {
    const p = find(d.data, 'products', raw?.productId, 'Product');
    if (p.manufacturerId && p.manufacturerId !== m.id) fail('validation', `${p.name} comes from another manufacturer`);
    return { productId: p.id, qty: wholeNumber(raw.qty, `Quantity of ${p.name}`, { min: 1 }), cost: raw.cost !== undefined && raw.cost !== '' ? money(raw.cost, 'Cost') : p.costPrice };
  });
  const po: PurchaseOrder = {
    id: ctx.newId('po'),
    number: nextNumber(d.data.purchaseOrders, 'PO'),
    manufacturerId: m.id,
    items,
    total: items.reduce((t, i) => t + i.qty * i.cost, 0),
    status: 'sent',
    expectedDate: addDays(istDate(ctx.now), m.leadDays),
    warehouseId: input.warehouseId ? find(d.data, 'warehouses', input.warehouseId, 'Warehouse').id : d.data.warehouses[0]?.id || null,
    note: text(input.note, 'Note', { max: 240 }),
    createdAt: ctx.now,
    updatedAt: ctx.now,
  };
  d.put('purchaseOrders', po);
  d.log(`Sent ${po.number} to ${m.name}`);
  d.notify(accountsFor(d.data, 'manufacturer', m.id), `New purchase order ${po.number} from ${d.data.tenant.companyName}`, 'pos');
  return po;
}

function updatePurchaseOrder(d: Draft, ctx: WsCtx, input: Input) {
  requireRole(ctx, 'owner', 'manufacturer', 'labour', 'supervisor');
  const po = find(d.data, 'purchaseOrders', input.id, 'Purchase order');
  const status = input.status as PoStatus;
  const isMfr = ctx.actor.role === 'manufacturer';
  if (isMfr && po.manufacturerId !== ctx.actor.refId) fail('forbidden', 'This purchase order is not addressed to you');
  const allowed: Record<string, PoStatus[]> = {
    // Without a manufacturer login the owner can still receive goods directly.
    sent: isMfr ? ['accepted', 'cancelled'] : ['cancelled', 'received'],
    accepted: isMfr ? ['dispatched'] : ['cancelled', 'received'],
    dispatched: isMfr ? [] : ['received'],
    received: [],
    cancelled: [],
  };
  if (!allowed[po.status].includes(status)) fail('conflict', `${po.number} is ${po.status}; it cannot move to ${status}`);
  if (ctx.actor.role === 'staff' && status !== 'received') fail('forbidden', 'Warehouse staff can only receive goods');
  const next: PurchaseOrder = {
    ...po,
    status,
    updatedAt: ctx.now,
    expectedDate: input.expectedDate ? isoDate(input.expectedDate, 'Expected date') : po.expectedDate,
    note: input.note !== undefined ? text(input.note, 'Note', { max: 240 }) : po.note,
  };
  const m = d.data.manufacturers.find((x) => x.id === po.manufacturerId);
  if (status === 'received') {
    const wh = find(d.data, 'warehouses', input.warehouseId || po.warehouseId, 'Warehouse');
    const received = Array.isArray(input.receivedQty) ? (input.receivedQty as unknown[]) : null;
    po.items.forEach((i, idx) => {
      const qty = received ? wholeNumber(received[idx], 'Received quantity', { min: 0 }) : i.qty;
      if (qty > 0) adjustStock(d, ctx, i.productId, wh.id, qty, `Received ${po.number}`);
    });
    next.warehouseId = wh.id;
    d.notify(accountsFor(d.data, 'manufacturer', po.manufacturerId), `${d.data.tenant.companyName} received ${po.number}`, 'pos');
    if (ctx.actor.role === 'staff') d.notify(d.ownerIds(), `${ctx.actor.name} received ${po.number} into ${wh.name}`, 'purchases');
  }
  if (isMfr) d.notify(d.ownerIds(), `${m?.name} marked ${po.number} as ${status}${next.expectedDate ? ` (expected ${next.expectedDate})` : ''}`, 'purchases');
  if (!isMfr && status === 'cancelled') d.notify(accountsFor(d.data, 'manufacturer', po.manufacturerId), `${po.number} was cancelled`, 'pos');
  d.put('purchaseOrders', next);
  d.log(`${po.number} → ${status}`);
  return next;
}

/* ---- Tasks, attendance, reports ---- */

function assignTask(d: Draft, ctx: WsCtx, input: Input) {
  requireRole(ctx, 'owner', 'supervisor');
  const staff = staffAccount(d.data, input.staffId);
  const retailerId = input.retailerId ? find(d.data, 'retailers', input.retailerId, 'Shop').id : null;
  const task: Task = {
    id: ctx.newId('tsk'),
    staffId: staff.id,
    title: text(input.title, 'Task', { required: true, max: 140 }),
    details: text(input.details, 'Details', { max: 600 }),
    retailerId,
    orderId: null,
    dueDate: input.dueDate ? isoDate(input.dueDate, 'Due date') : istDate(ctx.now),
    status: 'todo',
    note: '',
    createdAt: ctx.now,
    completedAt: null,
  };
  d.put('tasks', task);
  d.log(`Assigned "${task.title}" to ${staff.name}`);
  d.notify(staff.id, `New task for ${task.dueDate === istDate(ctx.now) ? 'today' : task.dueDate}: ${task.title}`, 'today');
  return task;
}

function updateTask(d: Draft, ctx: WsCtx, input: Input) {
  const t = find(d.data, 'tasks', input.id, 'Task');
  if (ctx.actor.role === 'staff' && t.staffId !== ctx.actor.id && ctx.actor.staffCategory !== 'supervisor') fail('forbidden', 'This task is not yours');
  if (ctx.actor.role !== 'staff' && ctx.actor.role !== 'owner') fail('forbidden', 'Not allowed');
  if (input.delete) {
    requireRole(ctx, 'owner');
    d.del('tasks', t.id);
    return { deleted: true };
  }
  const status = (['todo', 'in_progress', 'done'] as TaskStatus[]).find((s) => s === input.status) || t.status;
  const next: Task = { ...t, status, note: input.note !== undefined ? text(input.note, 'Note', { max: 600 }) : t.note, completedAt: status === 'done' ? t.completedAt || ctx.now : null };
  d.put('tasks', next);
  if (status === 'done' && t.status !== 'done' && ctx.actor.role === 'staff') {
    d.notify(d.ownerIds(), `${ctx.actor.name} finished: ${t.title}${next.note ? ` — ${next.note}` : ''}`, 'tasks');
  }
  return next;
}

function checkIn(d: Draft, ctx: WsCtx, input: Input) {
  requireRole(ctx, 'staff');
  const date = istDate(ctx.now);
  const id = `${ctx.actor.id}:${date}`;
  const cur = d.data.attendance.find((a) => a.id === id);
  if (cur?.checkIn) fail('conflict', 'You have already checked in today');
  const rec: Attendance = { id, staffId: ctx.actor.id, date, checkIn: ctx.now, checkOut: null, note: text(input.note, 'Note', { max: 160 }) };
  d.put('attendance', rec);
  return rec;
}

function checkOut(d: Draft, ctx: WsCtx) {
  requireRole(ctx, 'staff');
  const date = istDate(ctx.now);
  const cur = d.data.attendance.find((a) => a.id === `${ctx.actor.id}:${date}`);
  if (!cur?.checkIn) return fail('conflict', 'Check in first');
  if (cur.checkOut) fail('conflict', 'You have already checked out today');
  const rec = { ...cur, checkOut: ctx.now };
  d.put('attendance', rec);
  return rec;
}

/** Everything a staff member did on a day — the base of their end-of-day report. */
export function daySummary(data: WsData, staffId: string, date: string): DaySummary {
  const att = data.attendance.find((a) => a.id === `${staffId}:${date}`);
  const hours = att?.checkIn ? Math.round(((Date.parse(att.checkOut || new Date().toISOString()) - Date.parse(att.checkIn)) / 3600000) * 10) / 10 : null;
  const tasks = data.tasks.filter((t) => t.staffId === staffId && (t.dueDate === date || (t.completedAt && istDate(t.completedAt) === date)));
  const shop = (id: string | null) => data.retailers.find((r) => r.id === id)?.shopName || 'Unknown shop';
  const collections = data.payments.filter((p) => p.collectedBy === staffId && p.date === date);
  const visited = new Set<string>([
    ...collections.map((p) => p.retailerId),
    ...tasks.map((t) => t.retailerId).filter((x): x is string => Boolean(x)),
    ...data.retailers.filter((r) => r.collectorId === staffId).map((r) => r.id),
  ]);
  return {
    date,
    hoursWorked: hours,
    tasksDone: tasks.filter((t) => t.status === 'done').map((t) => ({ id: t.id, title: t.title })),
    tasksPending: tasks.filter((t) => t.status !== 'done').map((t) => ({ id: t.id, title: t.title })),
    deliveries: data.orders
      .filter((o) => o.deliveryStaffId === staffId && o.deliveredAt && istDate(o.deliveredAt) === date)
      .map((o) => ({ orderNumber: o.number, shopName: shop(o.retailerId) })),
    collections: collections.map((p) => ({ shopName: shop(p.retailerId), mode: p.mode, amount: p.amount, number: p.number })),
    collectedTotal: collections.reduce((t, p) => t + p.amount, 0),
    cashInHand: data.payments.filter((p) => p.collectedBy === staffId && p.status === 'with_staff').reduce((t, p) => t + p.amount, 0),
    depositsMade: data.payments
      .filter((p) => p.depositedBy === staffId && p.depositedAt && istDate(p.depositedAt) === date && p.collectedBy !== staffId)
      .map((p) => ({ number: p.number, amount: p.amount, ref: p.depositRef })),
    outstandingAtShops: [...visited]
      .map((id) => ({ shopName: shop(id), outstanding: retailerOutstanding(data, id, date).outstanding }))
      .filter((x) => x.outstanding > 0)
      .sort((a, b) => b.outstanding - a.outstanding),
    ordersBooked: data.orders
      .filter((o) => o.createdBy === staffId && istDate(o.createdAt) === date)
      .map((o) => ({ orderNumber: o.number, shopName: shop(o.retailerId) })),
  };
}

function submitReport(d: Draft, ctx: WsCtx, input: Input) {
  requireRole(ctx, 'staff');
  const date = istDate(ctx.now);
  const id = `${ctx.actor.id}:${date}`;
  const summary = daySummary(d.data, ctx.actor.id, date);
  const rec: DailyReport = { id, staffId: ctx.actor.id, date, submittedAt: ctx.now, notes: text(input.notes, 'Notes', { max: 2000 }), summary };
  d.put('reports', rec);
  const att = d.data.attendance.find((a) => a.id === id);
  if (att?.checkIn && !att.checkOut) d.put('attendance', { ...att, checkOut: ctx.now });
  d.notify(
    d.ownerIds(),
    `${ctx.actor.name} sent the day report: ${summary.tasksDone.length} tasks done${summary.collectedTotal ? `, ${formatInr(summary.collectedTotal)} collected` : ''}${summary.deliveries.length ? `, ${summary.deliveries.length} delivered` : ''}`,
    'reports'
  );
  return rec;
}

/* ---- Money & notifications ---- */

function addExpense(d: Draft, ctx: WsCtx, input: Input) {
  requireRole(ctx, 'owner');
  const rec: Expense = {
    id: ctx.newId('exp'),
    date: input.date ? isoDate(input.date, 'Date') : istDate(ctx.now),
    category: text(input.category, 'Category', { required: true, max: 40 }),
    amount: money(input.amount, 'Amount', { min: 1 }),
    note: text(input.note, 'Note', { max: 200 }),
  };
  d.put('expenses', rec);
  d.log(`Recorded expense ${rec.category} ${formatInr(rec.amount)}`);
  return rec;
}

function readNotifications(d: Draft, ctx: WsCtx) {
  let count = 0;
  for (const n of d.data.notifications.filter((x) => x.to === ctx.actor.id && !x.read)) {
    d.put('notifications', { ...n, read: true });
    count += 1;
  }
  return { count };
}

/* ============================== Dispatcher =============================== */

export type WsCommand =
  | 'updateCompany'
  | 'choosePlan'
  | 'saveWarehouse'
  | 'saveManufacturer'
  | 'saveProduct'
  | 'saveRetailer'
  | 'addStaff'
  | 'updateStaff'
  | 'grantLogin'
  | 'resetPin'
  | 'revokeLogin'
  | 'stockIn'
  | 'adjustStock'
  | 'transferStock'
  | 'createOrder'
  | 'approveOrder'
  | 'cancelOrder'
  | 'assignDelivery'
  | 'markDelivered'
  | 'recordPayment'
  | 'depositPayments'
  | 'createPurchaseOrder'
  | 'updatePurchaseOrder'
  | 'assignTask'
  | 'updateTask'
  | 'checkIn'
  | 'checkOut'
  | 'submitReport'
  | 'addExpense'
  | 'readNotifications'
  | 'setShopLocation'
  | 'dispatchRoutes'
  | 'resolveMessage';

const HANDLERS: Record<WsCommand, (d: Draft, ctx: WsCtx, input: Input) => unknown> = {
  updateCompany,
  choosePlan,
  saveWarehouse,
  saveManufacturer,
  saveProduct,
  saveRetailer,
  addStaff,
  updateStaff,
  grantLogin,
  resetPin,
  revokeLogin,
  stockIn,
  adjustStock: adjustStockCmd,
  transferStock,
  createOrder,
  approveOrder,
  cancelOrder,
  assignDelivery,
  markDelivered,
  recordPayment,
  depositPayments,
  createPurchaseOrder,
  updatePurchaseOrder,
  assignTask,
  updateTask,
  checkIn,
  checkOut,
  submitReport,
  addExpense,
  readNotifications,
  setShopLocation,
  dispatchRoutes,
  resolveMessage,
};

/** Only server code can run these; they are not reachable from a login (see isWsCommand). */
const SYSTEM_HANDLERS = { openPaymentLink, closePaymentLink, settlePaymentLink, ingestMessage, saveSetting };
export type WsSystemCommand = keyof typeof SYSTEM_HANDLERS;

export function runSystemCommand(name: WsSystemCommand, data: WsData, ctx: WsCtx, input: Record<string, unknown>): WsResult {
  const d = new Draft(data, ctx);
  const result = SYSTEM_HANDLERS[name](d, ctx, input);
  return { result, changes: d.changes };
}

/** Commands still allowed after a trial ends (so the owner can pick a plan and people can read). */
const ALWAYS_ALLOWED: WsCommand[] = ['choosePlan', 'readNotifications', 'checkIn', 'checkOut', 'submitReport', 'updateCompany'];

export const isWsCommand = (name: string): name is WsCommand => Object.prototype.hasOwnProperty.call(HANDLERS, name);

/** In the shared public demo, nobody may lock others out or rename the business. */
const DEMO_LOCKED: WsCommand[] = ['resetPin', 'revokeLogin', 'grantLogin', 'updateStaff', 'updateCompany', 'choosePlan'];

export function runWsCommand(name: WsCommand, data: WsData, ctx: WsCtx, input: unknown): WsResult {
  const handler = HANDLERS[name];
  if (!handler) return fail('not_found', `Unknown action ${name}`);
  if (!ctx.actor.active) fail('forbidden', 'This login is switched off');
  if (data.tenant.isDemo && DEMO_LOCKED.includes(name)) fail('forbidden', 'This is turned off in the shared demo so other visitors keep their logins. Start a free trial to try it.');
  if (!ALWAYS_ALLOWED.includes(name)) requireWritable(data, istDate(ctx.now));
  const d = new Draft(data, ctx);
  const result = handler(d, ctx, input && typeof input === 'object' ? (input as Input) : {});
  return { result, changes: d.changes };
}

export function applyWsChanges(data: WsData, changes: WsChange[]): WsData {
  let next = { ...data };
  for (const c of changes) {
    if (c.op === 'tenant') next = { ...next, tenant: c.rec };
    else if (c.op === 'account') {
      const list = next.accounts.filter((a) => a.id !== c.rec.id);
      next = { ...next, accounts: [...list, c.rec] };
    } else if (c.op === 'put') {
      const list = next[c.col] as { id: string }[];
      const i = list.findIndex((x) => x.id === c.rec.id);
      const copy = [...list];
      if (i >= 0) copy[i] = c.rec;
      else copy.push(c.rec);
      next = { ...next, [c.col]: copy };
    } else {
      next = { ...next, [c.col]: (next[c.col] as { id: string }[]).filter((x) => x.id !== c.id) };
    }
  }
  return next;
}

/* ============================ Role projections =========================== */

export type PublicAccount = Omit<Account, 'secretHash'>;
export const publicAccount = ({ secretHash: _s, ...rest }: Account): PublicAccount => rest;

export function ownerDashboard(data: WsData, today: string) {
  const monthStart = `${today.slice(0, 7)}-01`;
  const invoices = invoiceViews(data, today);
  const costById = new Map(data.products.map((p) => [p.id, p.costPrice]));
  const orderById = new Map(data.orders.map((o) => [o.id, o]));
  const cogsOf = (inv: Invoice) => (orderById.get(inv.orderId)?.items || []).reduce((t, i) => t + i.qty * i.cost, 0);
  const monthInv = invoices.filter((i) => i.date >= monthStart);
  const sales = monthInv.reduce((t, i) => t + i.amount, 0);
  const cogs = monthInv.reduce((t, i) => t + cogsOf(i), 0);
  const expenses = data.expenses.filter((e) => e.date >= monthStart).reduce((t, e) => t + e.amount, 0);
  const staff = data.accounts.filter((a) => a.role === 'staff' && a.active);
  const last7 = Array.from({ length: 7 }, (_, k) => addDays(today, k - 6)).map((date) => ({
    date,
    sales: invoices.filter((i) => i.date === date).reduce((t, i) => t + i.amount, 0),
    collected: data.payments.filter((p) => p.date === date).reduce((t, p) => t + p.amount, 0),
  }));
  return {
    today,
    salesToday: invoices.filter((i) => i.date === today).reduce((t, i) => t + i.amount, 0),
    collectedToday: data.payments.filter((p) => p.date === today).reduce((t, p) => t + p.amount, 0),
    cashWithStaff: data.payments.filter((p) => p.status === 'with_staff').reduce((t, p) => t + p.amount, 0),
    outstanding: invoices.reduce((t, i) => t + i.outstanding, 0),
    overdue: invoices.filter((i) => i.daysOverdue > 0).reduce((t, i) => t + i.outstanding, 0),
    stockValue: data.stock.reduce((t, s) => t + s.qty * (costById.get(s.productId) || 0), 0),
    ordersToApprove: data.orders.filter((o) => o.status === 'placed').length,
    deliveriesOpen: data.orders.filter((o) => o.status === 'approved' || o.status === 'out_for_delivery').length,
    lowStock: data.products
      .filter((p) => p.active && p.reorderLevel > 0 && stockOf(data, p.id) <= p.reorderLevel)
      .map((p) => ({ id: p.id, name: p.name, stock: stockOf(data, p.id), reorderLevel: p.reorderLevel })),
    warehouses: data.warehouses.map((w) => ({ ...w, used: warehouseUsage(data, w.id) })),
    staffToday: staff.map((s) => {
      const att = data.attendance.find((a) => a.id === `${s.id}:${today}`);
      const tasks = data.tasks.filter((t) => t.staffId === s.id && t.dueDate <= today && (t.status !== 'done' || (t.completedAt && istDate(t.completedAt) === today)));
      return {
        id: s.id,
        name: s.name,
        category: s.staffCategory,
        checkIn: att?.checkIn || null,
        checkOut: att?.checkOut || null,
        tasksDone: tasks.filter((t) => t.status === 'done').length,
        tasksTotal: tasks.length,
        reported: data.reports.some((r) => r.id === `${s.id}:${today}`),
        cashInHand: data.payments.filter((p) => p.collectedBy === s.id && p.status === 'with_staff').reduce((t, p) => t + p.amount, 0),
      };
    }),
    month: { sales, cogs, grossProfit: sales - cogs, expenses, netProfit: sales - cogs - expenses },
    last7,
    activity: [...data.activity].sort((a, b) => b.at.localeCompare(a.at)).slice(0, 12),
    setup: {
      company: Boolean(data.tenant.city),
      warehouse: data.warehouses.length > 0,
      manufacturer: data.manufacturers.length > 0,
      product: data.products.length > 0,
      stock: data.stock.length > 0,
      retailer: data.retailers.length > 0,
      staff: staff.length > 0,
    },
  };
}

export function profitAndLoss(data: WsData, from: string, to: string) {
  const inv = data.invoices.filter((i) => i.date >= from && i.date <= to);
  const orderById = new Map(data.orders.map((o) => [o.id, o]));
  const byProduct = new Map<string, { name: string; qty: number; sales: number; cost: number }>();
  for (const i of inv) {
    for (const it of orderById.get(i.orderId)?.items || []) {
      const p = data.products.find((x) => x.id === it.productId);
      const cur = byProduct.get(it.productId) || { name: p?.name || it.productId, qty: 0, sales: 0, cost: 0 };
      cur.qty += it.qty;
      cur.sales += it.qty * it.price;
      cur.cost += it.qty * it.cost;
      byProduct.set(it.productId, cur);
    }
  }
  const sales = inv.reduce((t, i) => t + i.amount, 0);
  const cogs = [...byProduct.values()].reduce((t, p) => t + p.cost, 0);
  const expenseRows = data.expenses.filter((e) => e.date >= from && e.date <= to);
  const expByCat = new Map<string, number>();
  for (const e of expenseRows) expByCat.set(e.category, (expByCat.get(e.category) || 0) + e.amount);
  const expenses = expenseRows.reduce((t, e) => t + e.amount, 0);
  return {
    from,
    to,
    sales,
    cogs,
    grossProfit: sales - cogs,
    grossMarginPct: sales ? Math.round(((sales - cogs) / sales) * 1000) / 10 : 0,
    expenses,
    netProfit: sales - cogs - expenses,
    byProduct: [...byProduct.entries()].map(([id, v]) => ({ id, ...v, profit: v.sales - v.cost })).sort((a, b) => b.profit - a.profit),
    expensesByCategory: [...expByCat.entries()].map(([category, amount]) => ({ category, amount })).sort((a, b) => b.amount - a.amount),
    expenseRows: [...expenseRows].sort((a, b) => b.date.localeCompare(a.date)),
  };
}

function myNotifications(data: WsData, accountId: string) {
  return data.notifications
    .filter((n) => n.to === accountId)
    .sort((a, b) => b.at.localeCompare(a.at))
    .slice(0, 50);
}

function tenantPublic(t: Tenant, today: string) {
  return {
    ...t,
    planInfo: planInfo(t.plan),
    trialDaysLeft: t.status === 'trial' && !t.isDemo ? Math.max(0, daysBetween(today, t.trialEndsAt)) : null,
    trialExpired: t.status === 'trial' && !t.isDemo && today > t.trialEndsAt,
  };
}

/**
 * The slice of a tenant's data each login may see. Prices, costs and profit
 * are only in the owner's view.
 */
export function viewFor(data: WsData, actor: Account, nowIso: string) {
  const today = istDate(nowIso);
  const base = {
    today,
    me: publicAccount(actor),
    tenant: tenantPublic(data.tenant, today),
    notifications: myNotifications(data, actor.id),
    staffCategories: STAFF_CATEGORIES,
  };
  const productStock = (p: Product) => ({ id: p.id, sku: p.sku, name: p.name, unit: p.unit, stock: stockOf(data, p.id), reorderLevel: p.reorderLevel, active: p.active });

  if (actor.role === 'owner') {
    const stockLines = new Map<string, StockLine[]>();
    for (const s of data.stock) stockLines.set(s.productId, [...(stockLines.get(s.productId) || []), s]);
    const shopLogins = new Set(data.accounts.filter((a) => a.role === 'retailer' && a.active).map((a) => a.refId));
    return {
      ...base,
      role: 'owner' as const,
      plans: PLANS,
      accounts: data.accounts.map(publicAccount),
      warehouses: data.warehouses.map((w) => ({ ...w, used: warehouseUsage(data, w.id) })),
      manufacturers: data.manufacturers,
      products: data.products.map((p) => ({ ...p, stock: stockOf(data, p.id), byWarehouse: stockLines.get(p.id) || [] })),
      stockMoves: [...data.stockMoves].sort((a, b) => b.at.localeCompare(a.at)).slice(0, 200),
      retailers: data.retailers.map((r) => ({ ...r, ...retailerOutstanding(data, r.id, today), hasLogin: shopLogins.has(r.id) })),
      orders: [...data.orders].sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
      invoices: invoiceViews(data, today).sort((a, b) => b.date.localeCompare(a.date) || b.number.localeCompare(a.number)),
      payments: [...data.payments].sort((a, b) => b.at.localeCompare(a.at)),
      purchaseOrders: [...data.purchaseOrders].sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
      tasks: [...data.tasks].sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
      attendance: data.attendance.filter((a) => a.date >= addDays(today, -30)),
      reports: [...data.reports].sort((a, b) => b.submittedAt.localeCompare(a.submittedAt)).slice(0, 200),
      expenses: [...data.expenses].sort((a, b) => b.date.localeCompare(a.date)),
      dashboard: ownerDashboard(data, today),
      pnl: profitAndLoss(data, `${today.slice(0, 7)}-01`, today),
      paymentLinks: data.paymentLinks,
      messages: [...data.messages].sort((a, b) => b.at.localeCompare(a.at)).slice(0, 100),
      settings: data.settings,
    };
  }

  if (actor.role === 'staff') {
    const cat = actor.staffCategory;
    const handlesMoney = cat === 'delivery' || cat === 'collection' || cat === 'sales' || cat === 'banking';
    const invoiceById = new Map(data.invoices.map((i) => [i.id, i]));
    const myOrders = data.orders.filter((o) => o.deliveryStaffId === actor.id || o.createdBy === actor.id);
    return {
      ...base,
      role: 'staff' as const,
      category: cat,
      tasks: data.tasks.filter((t) => t.staffId === actor.id).sort((a, b) => a.dueDate.localeCompare(b.dueDate)),
      attendance: data.attendance.filter((a) => a.staffId === actor.id).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 31),
      reports: data.reports.filter((r) => r.staffId === actor.id).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 31),
      daySummary: daySummary(data, actor.id, today),
      warehouses: data.warehouses.map((w) => ({ id: w.id, name: w.name, location: w.location })),
      // No selling price or cost: staff see what to move, not what it earns.
      products: data.products.filter((p) => p.active).map(productStock),
      retailers: data.retailers.map((r) => ({
        id: r.id,
        shopName: r.shopName,
        ownerName: r.ownerName,
        phone: r.phone,
        area: r.area,
        address: r.address,
        lat: r.lat ?? null,
        lng: r.lng ?? null,
        mine: r.collectorId === actor.id || r.salesStaffId === actor.id,
        // Amounts due are shown only to people who collect them.
        ...(handlesMoney && cat !== 'banking' ? { outstanding: retailerOutstanding(data, r.id, today).outstanding } : {}),
      })),
      deliveries: data.orders
        .filter((o) => o.deliveryStaffId === actor.id && o.status !== 'cancelled')
        .map((o) => ({
          id: o.id,
          number: o.number,
          retailerId: o.retailerId,
          status: o.status,
          items: o.items.map((i) => ({ productId: i.productId, qty: i.qty })),
          amountDue: o.invoiceId ? Math.max(0, (invoiceById.get(o.invoiceId)?.amount ?? 0) - invoicePaid(data, o.invoiceId)) : 0,
          deliveredAt: o.deliveredAt,
          routeSeq: o.routeSeq ?? null,
        }))
        .sort((a, b) => (a.status === 'delivered' ? 1 : 0) - (b.status === 'delivered' ? 1 : 0) || (a.routeSeq ?? 999) - (b.routeSeq ?? 999)),
      ordersBooked: myOrders
        .filter((o) => o.createdBy === actor.id)
        .map((o) => ({ id: o.id, number: o.number, retailerId: o.retailerId, status: o.status, createdAt: o.createdAt, items: o.items.map((i) => ({ productId: i.productId, qty: i.qty })) })),
      myCollections: handlesMoney ? data.payments.filter((p) => p.collectedBy === actor.id).sort((a, b) => b.at.localeCompare(a.at)).slice(0, 100) : [],
      pendingDeposits: cat === 'banking' ? data.payments.filter((p) => p.status === 'with_staff') : [],
      purchaseOrdersToReceive:
        cat === 'labour' || cat === 'supervisor'
          ? data.purchaseOrders
              .filter((po) => po.status === 'dispatched' || po.status === 'accepted')
              .map((po) => ({ id: po.id, number: po.number, status: po.status, expectedDate: po.expectedDate, warehouseId: po.warehouseId, manufacturer: data.manufacturers.find((m) => m.id === po.manufacturerId)?.name || '', items: po.items.map((i) => ({ productId: i.productId, qty: i.qty })) }))
          : [],
      team: cat === 'supervisor' ? data.accounts.filter((a) => a.role === 'staff' && a.active).map((a) => ({ id: a.id, name: a.name, staffCategory: a.staffCategory })) : [],
    };
  }

  if (actor.role === 'retailer') {
    const r = data.retailers.find((x) => x.id === actor.refId);
    if (!r) return fail('not_found', 'Your shop was removed from this workspace');
    return {
      ...base,
      role: 'retailer' as const,
      shop: { ...r, ...retailerOutstanding(data, r.id, today) },
      onlinePay: data.settings.some((s) => s.id === 'online_pay' && s.enabled),
      catalog: data.products
        .filter((p) => p.active)
        .map((p) => ({ id: p.id, sku: p.sku, name: p.name, unit: p.unit, price: p.sellingPrice, inStock: stockOf(data, p.id) > 0, gstRate: p.gstRate })),
      orders: data.orders.filter((o) => o.retailerId === r.id).sort((a, b) => b.createdAt.localeCompare(a.createdAt)).map(({ items, ...o }) => ({ ...o, items: items.map(({ cost: _c, ...i }) => i) })),
      invoices: invoiceViews(data, today, r.id).sort((a, b) => b.date.localeCompare(a.date)),
      payments: data.payments.filter((p) => p.retailerId === r.id).map((p) => ({ id: p.id, number: p.number, amount: p.amount, mode: p.mode, date: p.date, allocations: p.allocations, collectedByName: p.collectedByName })),
    };
  }

  const m = data.manufacturers.find((x) => x.id === actor.refId);
  if (!m) return fail('not_found', 'Your company was removed from this workspace');
  return {
    ...base,
    role: 'manufacturer' as const,
    manufacturer: m,
    purchaseOrders: data.purchaseOrders.filter((p) => p.manufacturerId === m.id).sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    products: data.products.filter((p) => p.manufacturerId === m.id).map((p) => ({ ...productStock(p), costPrice: p.costPrice })),
    warehouses: data.warehouses.map((w) => ({ id: w.id, name: w.name, location: w.location })),
  };
}

export type WsView = ReturnType<typeof viewFor>;

/* =============================== New tenant ============================== */

export interface SignupInput {
  companyName: string;
  ownerName: string;
  email: string;
  phone: string;
  city: string;
  state?: string;
  plan?: PlanId;
}

export function validateSignup(input: Partial<SignupInput> & { password?: string }): SignupInput & { password: string } {
  const email = text(input.email, 'Email', { required: true, max: 120 }).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) fail('validation', 'Enter a valid email');
  const password = typeof input.password === 'string' ? input.password : '';
  if (password.length < 8 || !/[A-Za-z]/.test(password) || !/\d/.test(password)) fail('validation', 'Password needs at least 8 characters with letters and numbers');
  return {
    companyName: text(input.companyName, 'Business name', { required: true, max: 120 }),
    ownerName: text(input.ownerName, 'Your name', { required: true, max: 80 }),
    email,
    phone: normalizePhone(input.phone),
    city: text(input.city, 'City', { required: true, max: 80 }),
    state: text(input.state, 'State', { max: 60 }),
    plan: PLANS.some((p) => p.id === input.plan) ? (input.plan as PlanId) : 'growth',
    password,
  };
}

/** Short code staff type in to find their workspace, e.g. "SHREE-4821". */
export function workspaceCode(companyName: string, random4: string): string {
  const word = companyName.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 5) || 'CP';
  return `${word}-${random4}`;
}

export function emptyWsData(tenant: Tenant, owner: Account): WsData {
  return {
    tenant,
    accounts: [owner],
    warehouses: [],
    manufacturers: [],
    products: [],
    stock: [],
    stockMoves: [],
    retailers: [],
    orders: [],
    invoices: [],
    payments: [],
    purchaseOrders: [],
    tasks: [],
    attendance: [],
    reports: [],
    notifications: [],
    expenses: [],
    activity: [{ id: `act_${owner.id}`, at: tenant.createdAt, actor: owner.name, text: `Started a ${TRIAL_DAYS}-day free trial of ChannelPro` }],
    paymentLinks: [],
    messages: [],
    settings: [],
  };
}
