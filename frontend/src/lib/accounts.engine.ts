/**
 * ChannelPro Books — a Tally-inspired accounting engine.
 *
 * Pure TypeScript with no I/O, so the backend and the in-browser demo run the
 * exact same rules. This file is mirrored byte-for-byte into
 * frontend/src/lib/accounts.engine.ts (a test checks for drift).
 *
 * Ideas borrowed from Tally, adapted to a distributor's workflow:
 *  - Every transaction is a voucher with balanced double-entry lines.
 *  - Voucher types: sales, purchase, receipt, payment, credit note, debit note,
 *    journal and stock journal. Sales and purchases are derived from invoices
 *    and verified goods receipts, so operations never need double entry.
 *  - Bill-wise settlement: receipts and credit notes are allocated against
 *    specific invoices; anything left over sits "on account" as an advance.
 *  - GST: HSN codes and rates per item, CGST/SGST vs IGST by place of supply,
 *    GSTR-1, GSTR-3B and HSN summaries, e-way bill flags.
 *  - Credit control: credit limit plus credit days per party, warn or block.
 *  - Units of measure with an alternate unit (e.g. 1 Carton = 24 Packs).
 *  - Godowns with stock transfers, and damage write-offs via stock journals.
 *  - Cost centres (salesman, route) for profitability.
 *  - Bank statement reconciliation, CSV import, Tally XML export.
 *  - Audit trail on every change, cancel-not-delete, and period locking.
 *
 * All money values are integer paise. Dates are ISO strings (YYYY-MM-DD).
 */

/* ================================ Errors ================================= */

export type BooksErrorCode = 'validation' | 'not_found' | 'conflict' | 'locked' | 'forbidden';

export class BooksError extends Error {
  readonly code: BooksErrorCode;
  constructor(code: BooksErrorCode, message: string) {
    super(message);
    this.code = code;
    this.name = 'BooksError';
  }
}

const fail = (code: BooksErrorCode, message: string): never => {
  throw new BooksError(code, message);
};

/* ================================ Money ================================== */

export function rupeesToPaise(value: number | string): number {
  const n = typeof value === 'string' ? Number(value.replace(/[₹,\s]/g, '')) : value;
  if (!Number.isFinite(n)) fail('validation', `Invalid amount: ${value}`);
  return Math.round(n * 100);
}

export function paiseToRupees(paise: number): number {
  return Math.round(paise) / 100;
}

export function formatInr(paise: number): string {
  const sign = paise < 0 ? '-' : '';
  return `${sign}₹${(Math.abs(paise) / 100).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

/** Split `total` across `weights` so the parts always add up exactly (largest remainder). */
export function splitByWeights(total: number, weights: number[]): number[] {
  const sum = weights.reduce((a, b) => a + b, 0);
  if (weights.length === 0) return [];
  if (sum <= 0) {
    const parts = weights.map(() => 0);
    parts[0] = total;
    return parts;
  }
  const raw = weights.map((w) => (total * w) / sum);
  const parts = raw.map((r) => Math.floor(r));
  let rest = total - parts.reduce((a, b) => a + b, 0);
  const order = raw.map((r, i) => ({ i, frac: r - Math.floor(r) })).sort((a, b) => b.frac - a.frac);
  for (let k = 0; rest > 0; k = (k + 1) % order.length, rest--) parts[order[k].i] += 1;
  return parts;
}

/* ================================ Dates ================================== */

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function isIsoDate(value: unknown): value is string {
  if (typeof value !== 'string' || !DATE_RE.test(value)) return false;
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

export function toIsoDate(value: string | Date): string {
  const d = typeof value === 'string' ? new Date(value) : value;
  if (Number.isNaN(d.getTime())) fail('validation', `Invalid date: ${String(value)}`);
  return d.toISOString().slice(0, 10);
}

export function daysBetween(fromIso: string, toIso: string): number {
  const a = Date.UTC(+fromIso.slice(0, 4), +fromIso.slice(5, 7) - 1, +fromIso.slice(8, 10));
  const b = Date.UTC(+toIso.slice(0, 4), +toIso.slice(5, 7) - 1, +toIso.slice(8, 10));
  return Math.round((b - a) / 86400000);
}

export function addDays(iso: string, days: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Indian financial year label, April to March: 2026-12-17 -> "26-27". */
export function financialYear(iso: string): string {
  const y = +iso.slice(0, 4);
  const start = +iso.slice(5, 7) >= 4 ? y : y - 1;
  return `${String(start % 100).padStart(2, '0')}-${String((start + 1) % 100).padStart(2, '0')}`;
}

/* ============================ Chart of accounts ========================== */

export type LedgerGroup =
  | 'Sundry Debtors'
  | 'Sundry Creditors'
  | 'Sales Accounts'
  | 'Purchase Accounts'
  | 'Duties & Taxes'
  | 'Bank Accounts'
  | 'Cash-in-Hand'
  | 'Direct Expenses'
  | 'Indirect Expenses'
  | 'Indirect Incomes'
  | 'Capital Account';

export interface LedgerDef {
  key: string;
  group: LedgerGroup;
}

/** Fixed ledgers. Party ledgers are keyed "party:<retailerId>" and "supplier:<manufacturerId>". */
export const FIXED_LEDGERS: LedgerDef[] = [
  { key: 'Sales Account', group: 'Sales Accounts' },
  { key: 'Sales Returns', group: 'Sales Accounts' },
  { key: 'Purchase Account', group: 'Purchase Accounts' },
  { key: 'Purchase Returns', group: 'Purchase Accounts' },
  { key: 'Output CGST', group: 'Duties & Taxes' },
  { key: 'Output SGST', group: 'Duties & Taxes' },
  { key: 'Output IGST', group: 'Duties & Taxes' },
  { key: 'Input CGST', group: 'Duties & Taxes' },
  { key: 'Input SGST', group: 'Duties & Taxes' },
  { key: 'Input IGST', group: 'Duties & Taxes' },
  { key: 'Cash', group: 'Cash-in-Hand' },
  { key: 'Bank Account', group: 'Bank Accounts' },
  { key: 'UPI Collections', group: 'Bank Accounts' },
  { key: 'Freight Inward', group: 'Direct Expenses' },
  { key: 'Delivery Expenses', group: 'Indirect Expenses' },
  { key: 'Salesman Incentives', group: 'Indirect Expenses' },
  { key: 'Rent', group: 'Indirect Expenses' },
  { key: 'Salaries', group: 'Indirect Expenses' },
  { key: 'Discount Allowed', group: 'Indirect Expenses' },
  { key: 'Loss by Damage', group: 'Indirect Expenses' },
  { key: 'Bad Debts Written Off', group: 'Indirect Expenses' },
  { key: 'Discount Received', group: 'Indirect Incomes' },
  { key: 'Capital', group: 'Capital Account' },
];

const FIXED_LEDGER_MAP = new Map(FIXED_LEDGERS.map((l) => [l.key, l]));

export const LEDGER_GROUP_ORDER: LedgerGroup[] = [
  'Capital Account',
  'Sundry Creditors',
  'Duties & Taxes',
  'Sundry Debtors',
  'Bank Accounts',
  'Cash-in-Hand',
  'Sales Accounts',
  'Purchase Accounts',
  'Direct Expenses',
  'Indirect Expenses',
  'Indirect Incomes',
];

export type PaymentMode = 'cash' | 'bank' | 'upi';
const MODE_LEDGER: Record<PaymentMode, string> = { cash: 'Cash', bank: 'Bank Account', upi: 'UPI Collections' };

/* ================================ Types ================================== */

export type VoucherType =
  | 'sales'
  | 'purchase'
  | 'receipt'
  | 'payment'
  | 'credit_note'
  | 'debit_note'
  | 'journal'
  | 'stock_journal';

export const VOUCHER_LABELS: Record<VoucherType, string> = {
  sales: 'Sales',
  purchase: 'Purchase',
  receipt: 'Receipt',
  payment: 'Payment',
  credit_note: 'Credit Note',
  debit_note: 'Debit Note',
  journal: 'Journal',
  stock_journal: 'Stock Journal',
};

const VOUCHER_PREFIX: Record<VoucherType, string> = {
  sales: 'SAL',
  purchase: 'PUR',
  receipt: 'RCT',
  payment: 'PMT',
  credit_note: 'CRN',
  debit_note: 'DBN',
  journal: 'JRN',
  stock_journal: 'STJ',
};

export interface LedgerLine {
  ledger: string;
  debit: number;
  credit: number;
}

export interface BillAllocation {
  invoiceId: string;
  amount: number;
}

export interface VoucherItem {
  sku: string;
  qty: number;
  rate: number;
  taxable: number;
  tax: number;
  gstRate: number;
  hsn: string | null;
}

export interface VoucherMeta {
  mode?: PaymentMode;
  bankRef?: string;
  againstInvoiceId?: string;
  stockAction?: 'transfer' | 'write_off';
  fromGodownId?: string;
  toGodownId?: string;
  reason?: string;
  legacy?: boolean;
}

export interface Voucher {
  id: string;
  number: string;
  type: VoucherType;
  date: string;
  partyLedger: string | null;
  amount: number;
  narration: string;
  costCentreId: string | null;
  status: 'active' | 'cancelled';
  derived: boolean;
  createdBy: string;
  createdAt: string;
  cancelledAt: string | null;
  cancelReason: string | null;
  entries: LedgerLine[];
  allocations: BillAllocation[];
  onAccount: number;
  items: VoucherItem[];
  meta: VoucherMeta;
}

export interface BooksSettings {
  lockedUntil: string | null;
  companyName: string;
  companyGstin: string;
  companyState: string;
  defaultCreditDays: number;
}

export interface PartyProfile {
  retailerId: string;
  gstin: string | null;
  state: string | null;
  creditDays: number | null;
  blockOnOverdue: boolean;
}

export interface ItemProfile {
  sku: string;
  hsn: string | null;
  gstRate: number | null;
  altUnit: string | null;
  altConversion: number | null;
}

export interface Godown {
  id: string;
  name: string;
  location: string;
}

export interface GodownStockLine {
  godownId: string;
  sku: string;
  qty: number;
}

export type CostCentreCategory = 'Salesman' | 'Route' | 'Other';

export interface CostCentre {
  id: string;
  name: string;
  category: CostCentreCategory;
}

export interface OrderCostCentre {
  orderId: string;
  costCentreId: string;
}

export interface AuditEntry {
  id: string;
  at: string;
  actor: string;
  action: string;
  entityType: string;
  entityId: string;
  summary: string;
}

/** Everything the books own and persist. */
export interface BooksState {
  vouchers: Voucher[];
  audit: AuditEntry[];
  settings: BooksSettings;
  parties: PartyProfile[];
  items: ItemProfile[];
  godowns: Godown[];
  godownStock: GodownStockLine[];
  costCentres: CostCentre[];
  orderCostCentres: OrderCostCentre[];
}

/* Operational data the books read but do not own (money in paise). */
export interface SourceRetailer {
  id: string;
  name: string;
  city: string;
  phone: string;
  paymentMode: string;
  creditLimit: number;
}
export interface SourceProduct {
  sku: string;
  name: string;
  category: string;
  manufacturerId: string | null;
  unitPrice: number;
  costPrice: number;
  unitOfMeasure: string;
  currentStock: number;
}
export interface SourceManufacturer {
  id: string;
  name: string;
}
export interface SourceOrder {
  id: string;
  retailerId: string;
  date: string;
  status: string;
  total: number;
  items: { sku: string; qty: number; unitPrice: number }[];
}
export interface SourceInvoice {
  id: string;
  orderId: string;
  retailerId: string;
  amount: number;
  status: string;
  date: string;
  dueDate: string;
}
export interface SourceGoodsReceipt {
  id: string;
  poId: string;
  sku: string;
  manufacturerId: string | null;
  qty: number;
  status: string;
  date: string;
}
export interface BooksSource {
  today: string;
  retailers: SourceRetailer[];
  products: SourceProduct[];
  manufacturers: SourceManufacturer[];
  orders: SourceOrder[];
  invoices: SourceInvoice[];
  goodsReceipts: SourceGoodsReceipt[];
}

/** A change the caller must persist. */
export type BooksMutation =
  | { kind: 'voucher.create'; voucher: Voucher }
  | { kind: 'voucher.cancel'; voucherId: string; at: string; reason: string }
  | { kind: 'voucher.allocations'; voucherId: string; allocations: BillAllocation[]; onAccount: number }
  | { kind: 'audit'; entry: AuditEntry }
  | { kind: 'settings'; settings: BooksSettings }
  | { kind: 'party.upsert'; profile: PartyProfile }
  | { kind: 'item.upsert'; profile: ItemProfile }
  | { kind: 'godown.upsert'; godown: Godown }
  | { kind: 'godownStock.set'; line: GodownStockLine }
  | { kind: 'costCentre.upsert'; costCentre: CostCentre }
  | { kind: 'orderCostCentre.set'; orderId: string; category: CostCentreCategory; costCentreId: string | null };

/** A change to operational data the caller must apply through its own store. */
export type BooksEffect =
  | { kind: 'invoice.paid'; invoiceId: string }
  | { kind: 'stock.adjust'; sku: string; delta: number; label: string; referenceId: string }
  | {
      kind: 'products.upsert';
      products: {
        sku: string;
        name: string;
        category: string;
        manufacturerId: string | null;
        unitPrice: number;
        costPrice: number;
        unitOfMeasure: string;
      }[];
    }
  | {
      kind: 'retailers.upsert';
      retailers: {
        id: string;
        name: string;
        city: string;
        phone: string;
        paymentMode: 'prepaid-only' | 'credit-limit' | 'cash-on-delivery';
        creditLimit: number;
      }[];
    };

export interface CommandContext {
  now: string;
  actor: string;
  newId: (prefix: string) => string;
}

export interface CommandResult<T = unknown> {
  result: T;
  mutations: BooksMutation[];
  effects: BooksEffect[];
}

/* ============================ Masters helpers =========================== */

export const GST_RATES = [0, 0.25, 3, 5, 12, 18, 28];
export const DEFAULT_GST_RATE = 18;
export const EWAY_BILL_THRESHOLD = 5000000; // ₹50,000 in paise

/** GST state codes (first two digits of a GSTIN). */
export const GST_STATE_CODES: Record<string, string> = {
  '01': 'Jammu and Kashmir', '02': 'Himachal Pradesh', '03': 'Punjab', '04': 'Chandigarh',
  '05': 'Uttarakhand', '06': 'Haryana', '07': 'Delhi', '08': 'Rajasthan', '09': 'Uttar Pradesh',
  '10': 'Bihar', '11': 'Sikkim', '12': 'Arunachal Pradesh', '13': 'Nagaland', '14': 'Manipur',
  '15': 'Mizoram', '16': 'Tripura', '17': 'Meghalaya', '18': 'Assam', '19': 'West Bengal',
  '20': 'Jharkhand', '21': 'Odisha', '22': 'Chhattisgarh', '23': 'Madhya Pradesh', '24': 'Gujarat',
  '26': 'Dadra and Nagar Haveli and Daman and Diu', '27': 'Maharashtra', '29': 'Karnataka',
  '30': 'Goa', '31': 'Lakshadweep', '32': 'Kerala', '33': 'Tamil Nadu', '34': 'Puducherry',
  '35': 'Andaman and Nicobar Islands', '36': 'Telangana', '37': 'Andhra Pradesh', '38': 'Ladakh',
};

export function stateCodeOf(state: string): string | null {
  const wanted = state.trim().toLowerCase();
  for (const [code, name] of Object.entries(GST_STATE_CODES)) {
    if (name.toLowerCase() === wanted) return code;
  }
  return null;
}

const GSTIN_CHARS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';

export function gstinCheckDigit(first14: string): string {
  let sum = 0;
  for (let i = 0; i < 14; i++) {
    const value = GSTIN_CHARS.indexOf(first14[i]);
    const product = value * (i % 2 === 0 ? 1 : 2);
    sum += Math.floor(product / 36) + (product % 36);
  }
  return GSTIN_CHARS[(36 - (sum % 36)) % 36];
}

/** Returns an error message, or null when the GSTIN is well formed and its check digit matches. */
export function validateGstin(gstin: string): string | null {
  const g = gstin.trim().toUpperCase();
  if (!/^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(g)) return 'GSTIN must look like 29ABCDE1234F1Z5';
  if (!GST_STATE_CODES[g.slice(0, 2)]) return `Unknown state code ${g.slice(0, 2)}`;
  if (gstinCheckDigit(g.slice(0, 14)) !== g[14]) return 'GSTIN check digit does not match';
  return null;
}

export function itemProfileOf(state: BooksState, sku: string): ItemProfile {
  return (
    state.items.find((i) => i.sku === sku) || { sku, hsn: null, gstRate: null, altUnit: null, altConversion: null }
  );
}

export function gstRateOf(state: BooksState, sku: string | null): number {
  if (!sku) return DEFAULT_GST_RATE;
  const rate = itemProfileOf(state, sku).gstRate;
  return rate === null || rate === undefined ? DEFAULT_GST_RATE : rate;
}

export function partyProfileOf(state: BooksState, retailerId: string): PartyProfile {
  return (
    state.parties.find((p) => p.retailerId === retailerId) || {
      retailerId,
      gstin: null,
      state: null,
      creditDays: null,
      blockOnOverdue: false,
    }
  );
}

/** Place of supply: GSTIN state code first, then the profile's state, then the company state. */
export function placeOfSupply(state: BooksState, retailerId: string): string {
  const p = partyProfileOf(state, retailerId);
  if (p.gstin && GST_STATE_CODES[p.gstin.slice(0, 2)]) return GST_STATE_CODES[p.gstin.slice(0, 2)];
  return p.state || state.settings.companyState;
}

export function isInterState(state: BooksState, retailerId: string): boolean {
  return placeOfSupply(state, retailerId).toLowerCase() !== state.settings.companyState.toLowerCase();
}

export interface TaxSplit {
  cgst: number;
  sgst: number;
  igst: number;
}

export function splitTax(tax: number, interState: boolean): TaxSplit {
  if (interState) return { cgst: 0, sgst: 0, igst: tax };
  const cgst = Math.floor(tax / 2);
  return { cgst, sgst: tax - cgst, igst: 0 };
}

/** Taxable value inside a GST-inclusive gross amount. */
export function taxableFromInclusive(gross: number, rate: number): number {
  return Math.round((gross * 100) / (100 + rate));
}

/* ================================ Units ================================== */

/** Convert a quantity entered in the base unit or the alternate unit into base units. */
export function toBaseQty(state: BooksState, product: SourceProduct, qty: number, unit?: string | null): number {
  if (!Number.isFinite(qty) || qty <= 0) fail('validation', 'Quantity must be positive');
  if (!unit || unit.toLowerCase() === product.unitOfMeasure.toLowerCase()) return Math.round(qty);
  const p = itemProfileOf(state, product.sku);
  if (p.altUnit && p.altConversion && unit.toLowerCase() === p.altUnit.toLowerCase()) {
    return Math.round(qty * p.altConversion);
  }
  return fail('validation', `${product.sku} has no unit "${unit}" (use ${product.unitOfMeasure}${p.altUnit ? ` or ${p.altUnit}` : ''})`);
}

/** "3 Carton 4 Packs" style display, like Tally's compound units. */
export function formatQty(state: BooksState, product: SourceProduct, baseQty: number): string {
  const p = itemProfileOf(state, product.sku);
  if (!p.altUnit || !p.altConversion || p.altConversion <= 1 || Math.abs(baseQty) < p.altConversion) {
    return `${baseQty} ${product.unitOfMeasure}`;
  }
  const sign = baseQty < 0 ? '-' : '';
  const abs = Math.abs(baseQty);
  const alt = Math.floor(abs / p.altConversion);
  const rest = abs % p.altConversion;
  return `${sign}${alt} ${p.altUnit}${rest ? ` ${rest} ${product.unitOfMeasure}` : ''}`;
}

/* ============================== Ledger names ============================= */

export function ledgerGroup(key: string): LedgerGroup | null {
  if (key.startsWith('party:')) return 'Sundry Debtors';
  if (key.startsWith('supplier:')) return 'Sundry Creditors';
  return FIXED_LEDGER_MAP.get(key)?.group || null;
}

export function ledgerLabel(source: BooksSource, key: string): string {
  if (key.startsWith('party:')) {
    const id = key.slice(6);
    return source.retailers.find((r) => r.id === id)?.name || id;
  }
  if (key.startsWith('supplier:')) {
    const id = key.slice(9);
    return source.manufacturers.find((m) => m.id === id)?.name || id;
  }
  return key;
}

export function listLedgers(source: BooksSource): { key: string; label: string; group: LedgerGroup }[] {
  return [
    ...FIXED_LEDGERS.map((l) => ({ key: l.key, label: l.key, group: l.group })),
    ...source.retailers.map((r) => ({ key: `party:${r.id}`, label: r.name, group: 'Sundry Debtors' as LedgerGroup })),
    ...source.manufacturers.map((m) => ({
      key: `supplier:${m.id}`,
      label: m.name,
      group: 'Sundry Creditors' as LedgerGroup,
    })),
  ];
}

function assertLedger(source: BooksSource, key: string): void {
  if (key.startsWith('party:')) {
    if (!source.retailers.some((r) => r.id === key.slice(6))) fail('validation', `Unknown party ledger ${key}`);
    return;
  }
  if (key.startsWith('supplier:')) {
    if (!source.manufacturers.some((m) => m.id === key.slice(9))) fail('validation', `Unknown supplier ledger ${key}`);
    return;
  }
  if (!FIXED_LEDGER_MAP.has(key)) fail('validation', `Unknown ledger "${key}"`);
}

/* ======================= Derived (system) vouchers ======================= */

export interface InvoiceLine {
  sku: string | null;
  name: string;
  hsn: string | null;
  gstRate: number;
  qty: number;
  gross: number;
  taxable: number;
  tax: number;
}

/** Break an invoice into GST lines. Invoice amounts are treated as GST-inclusive. */
export function invoiceLines(state: BooksState, source: BooksSource, invoice: SourceInvoice): InvoiceLine[] {
  const order = source.orders.find((o) => o.id === invoice.orderId);
  const items = (order?.items || []).filter((i) => i.qty > 0);
  if (items.length === 0) {
    const taxable = taxableFromInclusive(invoice.amount, DEFAULT_GST_RATE);
    return [
      {
        sku: null,
        name: 'Goods (no item detail)',
        hsn: null,
        gstRate: DEFAULT_GST_RATE,
        qty: 0,
        gross: invoice.amount,
        taxable,
        tax: invoice.amount - taxable,
      },
    ];
  }
  const grosses = splitByWeights(
    invoice.amount,
    items.map((i) => i.qty * i.unitPrice)
  );
  return items.map((item, idx) => {
    const rate = gstRateOf(state, item.sku);
    const taxable = taxableFromInclusive(grosses[idx], rate);
    return {
      sku: item.sku,
      name: source.products.find((p) => p.sku === item.sku)?.name || item.sku,
      hsn: itemProfileOf(state, item.sku).hsn,
      gstRate: rate,
      qty: item.qty,
      gross: grosses[idx],
      taxable,
      tax: grosses[idx] - taxable,
    };
  });
}

function taxLines(prefix: 'Output' | 'Input', split: TaxSplit, side: 'debit' | 'credit'): LedgerLine[] {
  const lines: LedgerLine[] = [];
  const push = (name: string, amt: number) => {
    if (amt > 0) lines.push({ ledger: `${prefix} ${name}`, debit: side === 'debit' ? amt : 0, credit: side === 'credit' ? amt : 0 });
  };
  push('CGST', split.cgst);
  push('SGST', split.sgst);
  push('IGST', split.igst);
  return lines;
}

function sumSplits(lines: { tax: number }[], interState: boolean): TaxSplit {
  // Split per line, then add, so every line's CGST+SGST adds up exactly.
  return lines.reduce<TaxSplit>(
    (acc, l) => {
      const s = splitTax(l.tax, interState);
      return { cgst: acc.cgst + s.cgst, sgst: acc.sgst + s.sgst, igst: acc.igst + s.igst };
    },
    { cgst: 0, sgst: 0, igst: 0 }
  );
}

function baseVoucher(partial: Partial<Voucher> & Pick<Voucher, 'id' | 'number' | 'type' | 'date'>): Voucher {
  return {
    partyLedger: null,
    amount: 0,
    narration: '',
    costCentreId: null,
    status: 'active',
    derived: false,
    createdBy: 'system',
    createdAt: `${partial.date}T00:00:00.000Z`,
    cancelledAt: null,
    cancelReason: null,
    entries: [],
    allocations: [],
    onAccount: 0,
    items: [],
    meta: {},
    ...partial,
  };
}

/** Which invoices have ever had a stored voucher allocated against them. */
function invoicesTouchedByBooks(state: BooksState): Set<string> {
  const touched = new Set<string>();
  for (const v of state.vouchers) for (const a of v.allocations) touched.add(a.invoiceId);
  return touched;
}

/**
 * Sales vouchers from invoices, purchase vouchers from verified goods receipts,
 * and a "legacy receipt" for invoices paid before the books existed.
 */
export function deriveSystemVouchers(state: BooksState, source: BooksSource): Voucher[] {
  const out: Voucher[] = [];
  const touched = invoicesTouchedByBooks(state);

  for (const inv of source.invoices) {
    const lines = invoiceLines(state, source, inv);
    const inter = isInterState(state, inv.retailerId);
    const taxable = lines.reduce((s, l) => s + l.taxable, 0);
    const split = sumSplits(lines, inter);
    out.push(
      baseVoucher({
        id: `SAL:${inv.id}`,
        number: inv.id,
        type: 'sales',
        date: inv.date,
        partyLedger: `party:${inv.retailerId}`,
        amount: inv.amount,
        narration: `Sales invoice for order ${inv.orderId}`,
        derived: true,
        entries: [
          { ledger: `party:${inv.retailerId}`, debit: inv.amount, credit: 0 },
          { ledger: 'Sales Account', debit: 0, credit: taxable },
          ...taxLines('Output', split, 'credit'),
        ],
        items: lines
          .filter((l) => l.sku)
          .map((l) => ({
            sku: l.sku as string,
            qty: l.qty,
            rate: l.qty ? Math.round(l.gross / l.qty) : 0,
            taxable: l.taxable,
            tax: l.tax,
            gstRate: l.gstRate,
            hsn: l.hsn,
          })),
      })
    );

    if (inv.status === 'paid' && !touched.has(inv.id)) {
      const date = inv.dueDate <= source.today ? (inv.dueDate < inv.date ? inv.date : inv.dueDate) : source.today;
      out.push(
        baseVoucher({
          id: `RCT:legacy:${inv.id}`,
          number: `LEGACY-${inv.id}`,
          type: 'receipt',
          date,
          partyLedger: `party:${inv.retailerId}`,
          amount: inv.amount,
          narration: `Settled before the books were kept (${inv.id})`,
          derived: true,
          entries: [
            { ledger: 'Bank Account', debit: inv.amount, credit: 0 },
            { ledger: `party:${inv.retailerId}`, debit: 0, credit: inv.amount },
          ],
          allocations: [{ invoiceId: inv.id, amount: inv.amount }],
          meta: { mode: 'bank', legacy: true },
        })
      );
    }
  }

  for (const gr of source.goodsReceipts) {
    if (gr.qty <= 0 || (gr.status !== 'verified' && gr.status !== 'discrepancy_flagged')) continue;
    const product = source.products.find((p) => p.sku === gr.sku);
    const supplierId = gr.manufacturerId || product?.manufacturerId;
    if (!product || !supplierId) continue;
    const rate = gstRateOf(state, gr.sku);
    const taxable = gr.qty * product.costPrice;
    const tax = Math.round((taxable * rate) / 100);
    const split = splitTax(tax, false);
    out.push(
      baseVoucher({
        id: `PUR:${gr.id}`,
        number: gr.id,
        type: 'purchase',
        date: gr.date,
        partyLedger: `supplier:${supplierId}`,
        amount: taxable + tax,
        narration: `Goods received against ${gr.poId}`,
        derived: true,
        entries: [
          { ledger: 'Purchase Account', debit: taxable, credit: 0 },
          ...taxLines('Input', split, 'debit'),
          { ledger: `supplier:${supplierId}`, debit: 0, credit: taxable + tax },
        ],
        items: [
          { sku: gr.sku, qty: gr.qty, rate: product.costPrice, taxable, tax, gstRate: rate, hsn: itemProfileOf(state, gr.sku).hsn },
        ],
      })
    );
  }
  return out;
}

export function allVouchers(state: BooksState, source: BooksSource): Voucher[] {
  return [...deriveSystemVouchers(state, source), ...state.vouchers].sort(
    (a, b) => a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt) || a.number.localeCompare(b.number)
  );
}

/* ============================== Bill-wise =============================== */

export interface OpenBill {
  invoiceId: string;
  retailerId: string;
  partyName: string;
  date: string;
  dueDate: string;
  gross: number;
  settled: number;
  outstanding: number;
  daysPastDue: number;
  ageDays: number;
  status: string;
}

export function billStatus(state: BooksState, source: BooksSource): OpenBill[] {
  const touched = invoicesTouchedByBooks(state);
  const settledBy = new Map<string, number>();
  for (const v of state.vouchers) {
    if (v.status !== 'active') continue;
    for (const a of v.allocations) settledBy.set(a.invoiceId, (settledBy.get(a.invoiceId) || 0) + a.amount);
  }
  return source.invoices.map((inv) => {
    const settled = inv.status === 'paid' && !touched.has(inv.id) ? inv.amount : Math.min(inv.amount, settledBy.get(inv.id) || 0);
    return {
      invoiceId: inv.id,
      retailerId: inv.retailerId,
      partyName: ledgerLabel(source, `party:${inv.retailerId}`),
      date: inv.date,
      dueDate: inv.dueDate,
      gross: inv.amount,
      settled,
      outstanding: inv.amount - settled,
      daysPastDue: daysBetween(inv.dueDate, source.today),
      ageDays: daysBetween(inv.date, source.today),
      status: inv.status,
    };
  });
}

export function openBillsFor(state: BooksState, source: BooksSource, retailerId: string): OpenBill[] {
  return billStatus(state, source)
    .filter((b) => b.retailerId === retailerId && b.outstanding > 0)
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate) || a.invoiceId.localeCompare(b.invoiceId));
}

export function onAccountBalance(state: BooksState, retailerId: string): number {
  return state.vouchers
    .filter((v) => v.status === 'active' && v.partyLedger === `party:${retailerId}` && (v.type === 'receipt' || v.type === 'credit_note'))
    .reduce((s, v) => s + v.onAccount, 0);
}

/**
 * Allocate an amount against open bills. With no explicit allocations the
 * oldest due bill is settled first (FIFO), like Tally's auto allocation.
 */
export function allocateAgainstBills(
  bills: OpenBill[],
  amount: number,
  requested?: BillAllocation[] | null
): { allocations: BillAllocation[]; onAccount: number } {
  if (!requested || requested.length === 0) {
    let left = amount;
    const allocations: BillAllocation[] = [];
    for (const b of bills) {
      if (left <= 0) break;
      const take = Math.min(left, b.outstanding);
      if (take > 0) allocations.push({ invoiceId: b.invoiceId, amount: take });
      left -= take;
    }
    return { allocations, onAccount: left };
  }
  const seen = new Set<string>();
  let total = 0;
  const allocations = requested
    .filter((a) => a.amount > 0)
    .map((a) => {
      if (!Number.isInteger(a.amount)) fail('validation', 'Allocation amounts must be whole paise');
      if (seen.has(a.invoiceId)) fail('validation', `${a.invoiceId} appears twice`);
      seen.add(a.invoiceId);
      const bill = bills.find((b) => b.invoiceId === a.invoiceId);
      if (!bill) fail('validation', `${a.invoiceId} is not an open bill of this party`);
      if (a.amount > (bill as OpenBill).outstanding) {
        fail('validation', `${a.invoiceId} has only ${formatInr((bill as OpenBill).outstanding)} outstanding`);
      }
      total += a.amount;
      return { invoiceId: a.invoiceId, amount: a.amount };
    });
  if (total > amount) fail('validation', `Allocations (${formatInr(total)}) exceed the amount (${formatInr(amount)})`);
  return { allocations, onAccount: amount - total };
}

/* =========================== Credit control ============================= */

export type CreditStatus = 'ok' | 'warn' | 'block';

export interface CreditCheck {
  retailerId: string;
  partyName: string;
  status: CreditStatus;
  reasons: string[];
  creditLimit: number;
  creditDays: number;
  outstanding: number;
  onAccount: number;
  available: number;
  oldestBillAgeDays: number;
  overdueAmount: number;
  blockOnOverdue: boolean;
}

export function creditCheck(state: BooksState, source: BooksSource, retailerId: string, newOrderAmount = 0): CreditCheck {
  const retailer = source.retailers.find((r) => r.id === retailerId);
  if (!retailer) return fail('not_found', `Party ${retailerId} not found`);
  const profile = partyProfileOf(state, retailerId);
  const creditDays = profile.creditDays ?? state.settings.defaultCreditDays;
  const bills = openBillsFor(state, source, retailerId);
  const onAccount = onAccountBalance(state, retailerId);
  const outstanding = bills.reduce((s, b) => s + b.outstanding, 0) - onAccount;
  const overdueBills = bills.filter((b) => b.ageDays > creditDays);
  const overdueAmount = overdueBills.reduce((s, b) => s + b.outstanding, 0);
  const oldest = bills.reduce((m, b) => Math.max(m, b.ageDays), 0);
  const reasons: string[] = [];
  let status: CreditStatus = 'ok';
  const raise = (s: CreditStatus) => {
    if (s === 'block' || (s === 'warn' && status === 'ok')) status = s;
  };

  if (retailer.creditLimit > 0 && outstanding + newOrderAmount > retailer.creditLimit) {
    reasons.push(
      `Over credit limit: ${formatInr(outstanding + newOrderAmount)} against a limit of ${formatInr(retailer.creditLimit)}`
    );
    raise('warn');
  }
  if (overdueBills.length > 0) {
    reasons.push(
      `${overdueBills.length} bill(s) older than ${creditDays} credit days (${formatInr(overdueAmount)}, oldest ${oldest} days)`
    );
    raise(profile.blockOnOverdue ? 'block' : 'warn');
  }
  const badDebt = bills.filter((b) => b.status === 'bad_debt');
  if (badDebt.length > 0) {
    reasons.push(`${badDebt.length} bill(s) flagged as bad debt`);
    raise(profile.blockOnOverdue ? 'block' : 'warn');
  }
  return {
    retailerId,
    partyName: retailer.name,
    status,
    reasons,
    creditLimit: retailer.creditLimit,
    creditDays,
    outstanding,
    onAccount,
    available: retailer.creditLimit > 0 ? Math.max(0, retailer.creditLimit - outstanding) : 0,
    oldestBillAgeDays: oldest,
    overdueAmount,
    blockOnOverdue: profile.blockOnOverdue,
  };
}

/* ========================= Voucher construction ========================= */

function assertBalanced(entries: LedgerLine[]): void {
  let dr = 0;
  let cr = 0;
  for (const e of entries) {
    if (!Number.isInteger(e.debit) || !Number.isInteger(e.credit) || e.debit < 0 || e.credit < 0) {
      fail('validation', 'Ledger amounts must be non-negative whole paise');
    }
    if (e.debit > 0 && e.credit > 0) fail('validation', `${e.ledger} cannot be both debit and credit on one line`);
    dr += e.debit;
    cr += e.credit;
  }
  if (dr === 0) fail('validation', 'A voucher needs at least one non-zero amount');
  if (dr !== cr) fail('validation', `Debits (${formatInr(dr)}) and credits (${formatInr(cr)}) must be equal`);
}

function assertOpenPeriod(state: BooksState, date: string): void {
  if (!isIsoDate(date)) fail('validation', `Invalid date "${date}" (use YYYY-MM-DD)`);
  if (state.settings.lockedUntil && date <= state.settings.lockedUntil) {
    fail('locked', `Books are locked up to ${state.settings.lockedUntil}. Unlock the period to post on ${date}.`);
  }
}

function nextNumber(state: BooksState, type: VoucherType, date: string, pending: Voucher[] = []): string {
  const fy = financialYear(date);
  const prefix = `${VOUCHER_PREFIX[type]}/${fy}/`;
  const used = [...state.vouchers, ...pending]
    .filter((v) => v.number.startsWith(prefix))
    .map((v) => Number(v.number.slice(prefix.length)) || 0);
  const n = used.length ? Math.max(...used) + 1 : 1;
  return `${prefix}${String(n).padStart(4, '0')}`;
}

function assertAmount(value: unknown, what: string): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value <= 0) {
    fail('validation', `${what} must be a positive amount in paise`);
  }
  return value as number;
}

function assertCostCentre(state: BooksState, id: string | null | undefined): string | null {
  if (!id) return null;
  if (!state.costCentres.some((c) => c.id === id)) fail('validation', `Unknown cost centre ${id}`);
  return id;
}

function audit(ctx: CommandContext, action: string, entityType: string, entityId: string, summary: string): BooksMutation {
  return {
    kind: 'audit',
    entry: { id: ctx.newId('aud'), at: ctx.now, actor: ctx.actor, action, entityType, entityId, summary },
  };
}

function settledEffects(state: BooksState, source: BooksSource, allocations: BillAllocation[]): BooksEffect[] {
  const bills = billStatus(state, source);
  const effects: BooksEffect[] = [];
  for (const a of allocations) {
    const bill = bills.find((b) => b.invoiceId === a.invoiceId);
    if (bill && bill.outstanding - a.amount <= 0 && bill.status !== 'paid') {
      effects.push({ kind: 'invoice.paid', invoiceId: a.invoiceId });
    }
  }
  return effects;
}

function newVoucher(
  state: BooksState,
  ctx: CommandContext,
  fields: Omit<Voucher, 'id' | 'number' | 'status' | 'derived' | 'createdBy' | 'createdAt' | 'cancelledAt' | 'cancelReason'>
): Voucher {
  return {
    ...fields,
    id: ctx.newId('vch'),
    number: nextNumber(state, fields.type, fields.date),
    status: 'active',
    derived: false,
    createdBy: ctx.actor,
    createdAt: ctx.now,
    cancelledAt: null,
    cancelReason: null,
  };
}

function created(
  ctx: CommandContext,
  voucher: Voucher,
  extraMutations: BooksMutation[] = [],
  effects: BooksEffect[] = []
): CommandResult<Voucher> {
  return {
    result: voucher,
    mutations: [
      { kind: 'voucher.create', voucher },
      ...extraMutations,
      audit(ctx, 'create', 'voucher', voucher.number, `${VOUCHER_LABELS[voucher.type]} ${voucher.number} for ${formatInr(voucher.amount)}`),
    ],
    effects,
  };
}

/* ----------------------------- Receipts --------------------------------- */

export interface ReceiptInput {
  retailerId: string;
  amount: number;
  mode: PaymentMode;
  date: string;
  allocations?: BillAllocation[] | null;
  narration?: string;
  bankRef?: string;
  costCentreId?: string | null;
}

export function recordReceipt(state: BooksState, source: BooksSource, ctx: CommandContext, input: ReceiptInput): CommandResult<Voucher> {
  assertOpenPeriod(state, input.date);
  const amount = assertAmount(input.amount, 'Receipt amount');
  if (!MODE_LEDGER[input.mode]) fail('validation', 'mode must be cash, bank or upi');
  const party = `party:${input.retailerId}`;
  assertLedger(source, party);
  if (input.bankRef && state.vouchers.some((v) => v.status === 'active' && v.meta.bankRef === input.bankRef)) {
    fail('conflict', `Bank reference ${input.bankRef} is already recorded`);
  }
  const bills = openBillsFor(state, source, input.retailerId);
  const { allocations, onAccount } = allocateAgainstBills(bills, amount, input.allocations);
  const voucher = newVoucher(state, ctx, {
    type: 'receipt',
    date: input.date,
    partyLedger: party,
    amount,
    narration:
      input.narration?.trim() ||
      `Received ${formatInr(amount)} by ${input.mode}${allocations.length ? ` against ${allocations.map((a) => a.invoiceId).join(', ')}` : ' on account'}`,
    costCentreId: assertCostCentre(state, input.costCentreId),
    entries: [
      { ledger: MODE_LEDGER[input.mode], debit: amount, credit: 0 },
      { ledger: party, debit: 0, credit: amount },
    ],
    allocations,
    onAccount,
    items: [],
    meta: { mode: input.mode, ...(input.bankRef ? { bankRef: input.bankRef } : {}) },
  });
  return created(ctx, voucher, [], settledEffects(state, source, allocations));
}

/** Apply an existing advance (on-account money) of a receipt or credit note to open bills. */
export function adjustAdvance(
  state: BooksState,
  source: BooksSource,
  ctx: CommandContext,
  input: { voucherId: string; allocations?: BillAllocation[] | null }
): CommandResult<Voucher> {
  const v = state.vouchers.find((x) => x.id === input.voucherId);
  if (!v) return fail('not_found', 'Voucher not found');
  if (v.status !== 'active') fail('conflict', 'Cancelled vouchers cannot be adjusted');
  if (v.onAccount <= 0 || !v.partyLedger?.startsWith('party:')) fail('validation', 'This voucher has no advance to adjust');
  assertOpenPeriod(state, v.date);
  const bills = openBillsFor(state, source, (v.partyLedger as string).slice(6));
  const split = allocateAgainstBills(bills, v.onAccount, input.allocations);
  if (split.allocations.length === 0) fail('validation', 'No open bills to adjust against');
  const merged = [...v.allocations];
  for (const a of split.allocations) {
    const existing = merged.find((m) => m.invoiceId === a.invoiceId);
    if (existing) existing.amount += a.amount;
    else merged.push({ ...a });
  }
  const updated: Voucher = { ...v, allocations: merged, onAccount: split.onAccount };
  return {
    result: updated,
    mutations: [
      { kind: 'voucher.allocations', voucherId: v.id, allocations: merged, onAccount: split.onAccount },
      audit(ctx, 'adjust_advance', 'voucher', v.number, `Adjusted ${formatInr(v.onAccount - split.onAccount)} of advance against ${split.allocations.map((a) => a.invoiceId).join(', ')}`),
    ],
    effects: settledEffects(state, source, split.allocations),
  };
}

/* ----------------------------- Payments --------------------------------- */

export interface PaymentInput {
  payTo: string; // "supplier:<id>" or an expense ledger
  amount: number;
  mode: PaymentMode;
  date: string;
  narration?: string;
  costCentreId?: string | null;
}

export function recordPayment(state: BooksState, source: BooksSource, ctx: CommandContext, input: PaymentInput): CommandResult<Voucher> {
  assertOpenPeriod(state, input.date);
  const amount = assertAmount(input.amount, 'Payment amount');
  if (!MODE_LEDGER[input.mode]) fail('validation', 'mode must be cash, bank or upi');
  assertLedger(source, input.payTo);
  const group = ledgerGroup(input.payTo);
  if (group !== 'Sundry Creditors' && group !== 'Direct Expenses' && group !== 'Indirect Expenses') {
    fail('validation', 'Payments go to a supplier or an expense ledger');
  }
  const voucher = newVoucher(state, ctx, {
    type: 'payment',
    date: input.date,
    partyLedger: input.payTo.startsWith('supplier:') ? input.payTo : null,
    amount,
    narration: input.narration?.trim() || `Paid ${formatInr(amount)} to ${ledgerLabel(source, input.payTo)} by ${input.mode}`,
    costCentreId: assertCostCentre(state, input.costCentreId),
    entries: [
      { ledger: input.payTo, debit: amount, credit: 0 },
      { ledger: MODE_LEDGER[input.mode], debit: 0, credit: amount },
    ],
    allocations: [],
    onAccount: 0,
    items: [],
    meta: { mode: input.mode },
  });
  return created(ctx, voucher);
}

/* ------------------------- Credit and debit notes ------------------------ */

export interface NoteLineInput {
  sku: string;
  qty: number;
  unit?: string | null;
  rate?: number | null;
}

export interface CreditNoteInput {
  retailerId: string;
  date: string;
  lines: NoteLineInput[];
  againstInvoiceId?: string | null;
  reason: string;
}

/** Sales return / rate difference. Rates are GST-inclusive selling prices. */
export function recordCreditNote(state: BooksState, source: BooksSource, ctx: CommandContext, input: CreditNoteInput): CommandResult<Voucher> {
  assertOpenPeriod(state, input.date);
  const party = `party:${input.retailerId}`;
  assertLedger(source, party);
  if (!input.reason?.trim()) fail('validation', 'Give a reason for the credit note');
  if (!Array.isArray(input.lines) || input.lines.length === 0) fail('validation', 'Add at least one returned item');
  const inter = isInterState(state, input.retailerId);
  let invoiceLineRates: InvoiceLine[] = [];
  if (input.againstInvoiceId) {
    const inv = source.invoices.find((i) => i.id === input.againstInvoiceId);
    if (!inv || inv.retailerId !== input.retailerId) fail('validation', `${input.againstInvoiceId} is not a bill of this party`);
    invoiceLineRates = invoiceLines(state, source, inv as SourceInvoice);
  }
  const items: VoucherItem[] = input.lines.map((l) => {
    const product = source.products.find((p) => p.sku === l.sku);
    if (!product) return fail('validation', `Unknown item ${l.sku}`);
    const qty = toBaseQty(state, product, l.qty, l.unit);
    const fromInvoice = invoiceLineRates.find((x) => x.sku === l.sku && x.qty > 0);
    const rate = l.rate && l.rate > 0 ? Math.round(l.rate) : fromInvoice ? Math.round(fromInvoice.gross / fromInvoice.qty) : product.unitPrice;
    const gstRate = gstRateOf(state, l.sku);
    const gross = rate * qty;
    const taxable = taxableFromInclusive(gross, gstRate);
    return { sku: l.sku, qty, rate, taxable, tax: gross - taxable, gstRate, hsn: itemProfileOf(state, l.sku).hsn };
  });
  const taxable = items.reduce((s, i) => s + i.taxable, 0);
  const gross = items.reduce((s, i) => s + i.taxable + i.tax, 0);
  const split = sumSplits(items, inter);
  const bills = openBillsFor(state, source, input.retailerId);
  let allocations: BillAllocation[] = [];
  let onAccount = gross;
  if (input.againstInvoiceId) {
    const bill = bills.find((b) => b.invoiceId === input.againstInvoiceId);
    const take = Math.min(gross, bill ? bill.outstanding : 0);
    allocations = take > 0 ? [{ invoiceId: input.againstInvoiceId, amount: take }] : [];
    onAccount = gross - take;
  }
  const voucher = newVoucher(state, ctx, {
    type: 'credit_note',
    date: input.date,
    partyLedger: party,
    amount: gross,
    narration: input.reason.trim(),
    costCentreId: null,
    entries: [
      { ledger: 'Sales Returns', debit: taxable, credit: 0 },
      ...taxLines('Output', split, 'debit'),
      { ledger: party, debit: 0, credit: gross },
    ],
    allocations,
    onAccount,
    items,
    meta: { reason: input.reason.trim(), ...(input.againstInvoiceId ? { againstInvoiceId: input.againstInvoiceId } : {}) },
  });
  assertBalanced(voucher.entries);
  return created(ctx, voucher, [], settledEffects(state, source, allocations));
}

export interface DebitNoteInput {
  manufacturerId: string;
  date: string;
  lines: NoteLineInput[];
  reason: string;
}

/** Purchase return to a manufacturer. Rates are cost prices before GST. */
export function recordDebitNote(state: BooksState, source: BooksSource, ctx: CommandContext, input: DebitNoteInput): CommandResult<Voucher> {
  assertOpenPeriod(state, input.date);
  const supplier = `supplier:${input.manufacturerId}`;
  assertLedger(source, supplier);
  if (!input.reason?.trim()) fail('validation', 'Give a reason for the debit note');
  if (!Array.isArray(input.lines) || input.lines.length === 0) fail('validation', 'Add at least one returned item');
  const items: VoucherItem[] = input.lines.map((l) => {
    const product = source.products.find((p) => p.sku === l.sku);
    if (!product) return fail('validation', `Unknown item ${l.sku}`);
    const qty = toBaseQty(state, product, l.qty, l.unit);
    const rate = l.rate && l.rate > 0 ? Math.round(l.rate) : product.costPrice;
    const gstRate = gstRateOf(state, l.sku);
    const taxable = rate * qty;
    return { sku: l.sku, qty, rate, taxable, tax: Math.round((taxable * gstRate) / 100), gstRate, hsn: itemProfileOf(state, l.sku).hsn };
  });
  const taxable = items.reduce((s, i) => s + i.taxable, 0);
  const gross = items.reduce((s, i) => s + i.taxable + i.tax, 0);
  const split = sumSplits(items, false);
  const voucher = newVoucher(state, ctx, {
    type: 'debit_note',
    date: input.date,
    partyLedger: supplier,
    amount: gross,
    narration: input.reason.trim(),
    costCentreId: null,
    entries: [
      { ledger: supplier, debit: gross, credit: 0 },
      { ledger: 'Purchase Returns', debit: 0, credit: taxable },
      ...taxLines('Input', split, 'credit'),
    ],
    allocations: [],
    onAccount: 0,
    items,
    meta: { reason: input.reason.trim() },
  });
  assertBalanced(voucher.entries);
  return created(ctx, voucher);
}

/* ------------------------------- Journal -------------------------------- */

export interface JournalInput {
  date: string;
  entries: LedgerLine[];
  narration: string;
  costCentreId?: string | null;
}

export function recordJournal(state: BooksState, source: BooksSource, ctx: CommandContext, input: JournalInput): CommandResult<Voucher> {
  assertOpenPeriod(state, input.date);
  if (!input.narration?.trim()) fail('validation', 'A journal needs a narration');
  if (!Array.isArray(input.entries) || input.entries.length < 2) fail('validation', 'A journal needs at least two lines');
  const entries = input.entries.map((e) => ({ ledger: e.ledger, debit: Math.round(e.debit || 0), credit: Math.round(e.credit || 0) }));
  entries.forEach((e) => assertLedger(source, e.ledger));
  assertBalanced(entries);
  const amount = entries.reduce((s, e) => s + e.debit, 0);
  const voucher = newVoucher(state, ctx, {
    type: 'journal',
    date: input.date,
    partyLedger: entries.find((e) => e.ledger.startsWith('party:') || e.ledger.startsWith('supplier:'))?.ledger || null,
    amount,
    narration: input.narration.trim(),
    costCentreId: assertCostCentre(state, input.costCentreId),
    entries,
    allocations: [],
    onAccount: 0,
    items: [],
    meta: {},
  });
  return created(ctx, voucher);
}

/* ---------------------------- Godowns & stock ---------------------------- */

export const MAIN_GODOWN_ID = 'gd_main';

export interface GodownStockRow {
  sku: string;
  name: string;
  unit: string;
  altUnit: string | null;
  altConversion: number | null;
  total: number;
  byGodown: Record<string, number>;
  display: Record<string, string>;
  valueAtCost: number;
}

/** Stock per godown. Main godown holds whatever is not placed in another godown. */
export function stockByGodown(state: BooksState, source: BooksSource): { godowns: Godown[]; rows: GodownStockRow[] } {
  const godowns = state.godowns.some((g) => g.id === MAIN_GODOWN_ID)
    ? state.godowns
    : [{ id: MAIN_GODOWN_ID, name: 'Main Godown', location: '' }, ...state.godowns];
  const rows = source.products.map((p) => {
    const byGodown: Record<string, number> = {};
    let elsewhere = 0;
    for (const g of godowns) {
      if (g.id === MAIN_GODOWN_ID) continue;
      const q = state.godownStock.find((l) => l.godownId === g.id && l.sku === p.sku)?.qty || 0;
      byGodown[g.id] = q;
      elsewhere += q;
    }
    byGodown[MAIN_GODOWN_ID] = p.currentStock - elsewhere;
    const display: Record<string, string> = {};
    for (const [gid, q] of Object.entries(byGodown)) display[gid] = formatQty(state, p, q);
    const prof = itemProfileOf(state, p.sku);
    return {
      sku: p.sku,
      name: p.name,
      unit: p.unitOfMeasure,
      altUnit: prof.altUnit,
      altConversion: prof.altConversion,
      total: p.currentStock,
      byGodown,
      display,
      valueAtCost: p.currentStock * p.costPrice,
    };
  });
  return { godowns, rows };
}

export interface StockTransferInput {
  sku: string;
  qty: number;
  unit?: string | null;
  fromGodownId: string;
  toGodownId: string;
  date: string;
  narration?: string;
}

export function transferStock(state: BooksState, source: BooksSource, ctx: CommandContext, input: StockTransferInput): CommandResult<Voucher> {
  assertOpenPeriod(state, input.date);
  const product = source.products.find((p) => p.sku === input.sku);
  if (!product) return fail('validation', `Unknown item ${input.sku}`);
  if (input.fromGodownId === input.toGodownId) fail('validation', 'Choose two different godowns');
  const { godowns, rows } = stockByGodown(state, source);
  if (!godowns.some((g) => g.id === input.fromGodownId) || !godowns.some((g) => g.id === input.toGodownId)) {
    fail('validation', 'Unknown godown');
  }
  const qty = toBaseQty(state, product, input.qty, input.unit);
  const row = rows.find((r) => r.sku === input.sku) as GodownStockRow;
  const available = row.byGodown[input.fromGodownId] || 0;
  if (qty > available) fail('conflict', `Only ${formatQty(state, product, available)} available in that godown`);
  const mutations: BooksMutation[] = [];
  for (const [gid, delta] of [
    [input.fromGodownId, -qty],
    [input.toGodownId, qty],
  ] as [string, number][]) {
    if (gid === MAIN_GODOWN_ID) continue;
    mutations.push({ kind: 'godownStock.set', line: { godownId: gid, sku: input.sku, qty: (row.byGodown[gid] || 0) + delta } });
  }
  const name = (id: string) => godowns.find((g) => g.id === id)?.name || id;
  const voucher = newVoucher(state, ctx, {
    type: 'stock_journal',
    date: input.date,
    partyLedger: null,
    amount: qty * product.costPrice,
    narration: input.narration?.trim() || `Moved ${formatQty(state, product, qty)} of ${product.name} from ${name(input.fromGodownId)} to ${name(input.toGodownId)}`,
    costCentreId: null,
    entries: [],
    allocations: [],
    onAccount: 0,
    items: [{ sku: input.sku, qty, rate: product.costPrice, taxable: qty * product.costPrice, tax: 0, gstRate: 0, hsn: null }],
    meta: { stockAction: 'transfer', fromGodownId: input.fromGodownId, toGodownId: input.toGodownId },
  });
  return created(ctx, voucher, mutations);
}

export interface WriteOffInput {
  sku: string;
  qty: number;
  unit?: string | null;
  godownId?: string | null;
  date: string;
  reason: string;
}

/** Damage / expiry write-off: stock goes out, and "Loss by Damage Dr, Purchases Cr" at cost. */
export function writeOffStock(state: BooksState, source: BooksSource, ctx: CommandContext, input: WriteOffInput): CommandResult<Voucher> {
  assertOpenPeriod(state, input.date);
  if (!input.reason?.trim()) fail('validation', 'Give a reason for the write-off');
  const product = source.products.find((p) => p.sku === input.sku);
  if (!product) return fail('validation', `Unknown item ${input.sku}`);
  const godownId = input.godownId || MAIN_GODOWN_ID;
  const { rows, godowns } = stockByGodown(state, source);
  if (!godowns.some((g) => g.id === godownId)) fail('validation', 'Unknown godown');
  const qty = toBaseQty(state, product, input.qty, input.unit);
  const row = rows.find((r) => r.sku === input.sku) as GodownStockRow;
  if (qty > (row.byGodown[godownId] || 0)) fail('conflict', `Only ${formatQty(state, product, row.byGodown[godownId] || 0)} in that godown`);
  const value = qty * product.costPrice;
  const voucher = newVoucher(state, ctx, {
    type: 'stock_journal',
    date: input.date,
    partyLedger: null,
    amount: value,
    narration: `Wrote off ${formatQty(state, product, qty)} of ${product.name}: ${input.reason.trim()}`,
    costCentreId: null,
    entries: [
      { ledger: 'Loss by Damage', debit: value, credit: 0 },
      { ledger: 'Purchase Account', debit: 0, credit: value },
    ],
    allocations: [],
    onAccount: 0,
    items: [{ sku: input.sku, qty, rate: product.costPrice, taxable: value, tax: 0, gstRate: 0, hsn: null }],
    meta: { stockAction: 'write_off', fromGodownId: godownId, reason: input.reason.trim() },
  });
  const mutations: BooksMutation[] =
    godownId === MAIN_GODOWN_ID ? [] : [{ kind: 'godownStock.set', line: { godownId, sku: input.sku, qty: (row.byGodown[godownId] || 0) - qty } }];
  return created(ctx, voucher, mutations, [
    { kind: 'stock.adjust', sku: input.sku, delta: -qty, label: `Write-off ${voucher.number}: ${input.reason.trim()}`, referenceId: voucher.number },
  ]);
}

/* ------------------------------- Cancel --------------------------------- */

/** Tally-style cancel: the voucher stays in the day book, marked cancelled, with no effect on balances. */
export function cancelVoucher(
  state: BooksState,
  source: BooksSource,
  ctx: CommandContext,
  input: { voucherId: string; reason: string }
): CommandResult<{ voucherId: string }> {
  if (input.voucherId.includes(':')) fail('validation', 'Sales and purchase vouchers come from invoices and goods receipts; change those instead');
  const v = state.vouchers.find((x) => x.id === input.voucherId);
  if (!v) return fail('not_found', 'Voucher not found');
  if (v.status === 'cancelled') fail('conflict', 'Voucher is already cancelled');
  if (!input.reason?.trim()) fail('validation', 'Give a reason for cancelling');
  assertOpenPeriod(state, v.date);
  const mutations: BooksMutation[] = [{ kind: 'voucher.cancel', voucherId: v.id, at: ctx.now, reason: input.reason.trim() }];
  const effects: BooksEffect[] = [];
  if (v.type === 'stock_journal') {
    const item = v.items[0];
    const { rows } = stockByGodown(state, source);
    const row = rows.find((r) => r.sku === item?.sku);
    if (item && row && v.meta.stockAction === 'transfer' && v.meta.fromGodownId && v.meta.toGodownId) {
      if ((row.byGodown[v.meta.toGodownId] || 0) < item.qty) fail('conflict', 'That stock has already moved on; transfer it back instead');
      for (const [gid, delta] of [
        [v.meta.fromGodownId, item.qty],
        [v.meta.toGodownId, -item.qty],
      ] as [string, number][]) {
        if (gid !== MAIN_GODOWN_ID) mutations.push({ kind: 'godownStock.set', line: { godownId: gid, sku: item.sku, qty: (row.byGodown[gid] || 0) + delta } });
      }
    }
    if (item && row && v.meta.stockAction === 'write_off') {
      const gid = v.meta.fromGodownId || MAIN_GODOWN_ID;
      if (gid !== MAIN_GODOWN_ID) mutations.push({ kind: 'godownStock.set', line: { godownId: gid, sku: item.sku, qty: (row.byGodown[gid] || 0) + item.qty } });
      effects.push({ kind: 'stock.adjust', sku: item.sku, delta: item.qty, label: `Cancelled write-off ${v.number}`, referenceId: v.number });
    }
  }
  mutations.push(audit(ctx, 'cancel', 'voucher', v.number, `Cancelled ${VOUCHER_LABELS[v.type]} ${v.number}: ${input.reason.trim()}`));
  return { result: { voucherId: v.id }, mutations, effects };
}

/* ============================ Masters commands =========================== */

export function setPeriodLock(state: BooksState, ctx: CommandContext, input: { lockedUntil: string | null }): CommandResult<BooksSettings> {
  if (input.lockedUntil !== null && !isIsoDate(input.lockedUntil)) fail('validation', 'lockedUntil must be YYYY-MM-DD or null');
  const settings = { ...state.settings, lockedUntil: input.lockedUntil };
  return {
    result: settings,
    mutations: [
      { kind: 'settings', settings },
      audit(ctx, input.lockedUntil ? 'lock' : 'unlock', 'settings', 'period_lock', input.lockedUntil ? `Locked books up to ${input.lockedUntil}` : 'Unlocked all periods'),
    ],
    effects: [],
  };
}

export function updateCompany(
  state: BooksState,
  ctx: CommandContext,
  input: Partial<Pick<BooksSettings, 'companyName' | 'companyGstin' | 'companyState' | 'defaultCreditDays'>>
): CommandResult<BooksSettings> {
  const settings = { ...state.settings };
  if (input.companyName !== undefined) {
    if (!input.companyName.trim()) fail('validation', 'Company name is required');
    settings.companyName = input.companyName.trim();
  }
  if (input.companyGstin !== undefined) {
    const err = validateGstin(input.companyGstin);
    if (err) fail('validation', err);
    settings.companyGstin = input.companyGstin.trim().toUpperCase();
    settings.companyState = GST_STATE_CODES[settings.companyGstin.slice(0, 2)];
  } else if (input.companyState !== undefined) {
    if (!stateCodeOf(input.companyState)) fail('validation', `Unknown state ${input.companyState}`);
    settings.companyState = input.companyState;
  }
  if (input.defaultCreditDays !== undefined) {
    if (!Number.isInteger(input.defaultCreditDays) || input.defaultCreditDays < 0 || input.defaultCreditDays > 365) {
      fail('validation', 'Credit days must be between 0 and 365');
    }
    settings.defaultCreditDays = input.defaultCreditDays;
  }
  return {
    result: settings,
    mutations: [{ kind: 'settings', settings }, audit(ctx, 'update', 'settings', 'company', 'Updated company settings')],
    effects: [],
  };
}

export function upsertPartyProfile(
  state: BooksState,
  source: BooksSource,
  ctx: CommandContext,
  input: Partial<PartyProfile> & { retailerId: string }
): CommandResult<PartyProfile> {
  if (!source.retailers.some((r) => r.id === input.retailerId)) fail('not_found', `Party ${input.retailerId} not found`);
  const current = partyProfileOf(state, input.retailerId);
  const next: PartyProfile = { ...current };
  if (input.gstin !== undefined) {
    const g = input.gstin ? input.gstin.trim().toUpperCase() : '';
    if (g) {
      const err = validateGstin(g);
      if (err) fail('validation', err);
    }
    next.gstin = g || null;
    if (g) next.state = GST_STATE_CODES[g.slice(0, 2)];
  }
  if (input.state !== undefined && !(next.gstin && input.gstin !== undefined)) {
    if (input.state && !stateCodeOf(input.state)) fail('validation', `Unknown state ${input.state}`);
    if (next.gstin && input.state && GST_STATE_CODES[next.gstin.slice(0, 2)] !== input.state) {
      fail('validation', 'State must match the GSTIN state code');
    }
    next.state = input.state || null;
  }
  if (input.creditDays !== undefined) {
    if (input.creditDays !== null && (!Number.isInteger(input.creditDays) || input.creditDays < 0 || input.creditDays > 365)) {
      fail('validation', 'Credit days must be between 0 and 365');
    }
    next.creditDays = input.creditDays;
  }
  if (input.blockOnOverdue !== undefined) next.blockOnOverdue = Boolean(input.blockOnOverdue);
  return {
    result: next,
    mutations: [
      { kind: 'party.upsert', profile: next },
      audit(ctx, 'update', 'party', input.retailerId, `Updated ${ledgerLabel(source, `party:${input.retailerId}`)}: credit ${next.creditDays ?? state.settings.defaultCreditDays} days${next.blockOnOverdue ? ', block on overdue' : ''}${next.gstin ? `, GSTIN ${next.gstin}` : ''}`),
    ],
    effects: [],
  };
}

function validateItemFields(input: Partial<ItemProfile>): void {
  if (input.hsn !== undefined && input.hsn !== null && input.hsn !== '' && !/^\d{4}(\d{2}){0,2}$/.test(input.hsn.trim())) {
    fail('validation', 'HSN must be 4, 6 or 8 digits');
  }
  if (input.gstRate !== undefined && input.gstRate !== null && !GST_RATES.includes(input.gstRate)) {
    fail('validation', `GST rate must be one of ${GST_RATES.join(', ')}`);
  }
  if (input.altConversion !== undefined && input.altConversion !== null && (!Number.isInteger(input.altConversion) || input.altConversion < 2)) {
    fail('validation', 'Alternate unit conversion must be a whole number of at least 2');
  }
}

export function upsertItemProfile(
  state: BooksState,
  source: BooksSource,
  ctx: CommandContext,
  input: Partial<ItemProfile> & { sku: string }
): CommandResult<ItemProfile> {
  if (!source.products.some((p) => p.sku === input.sku)) fail('not_found', `Item ${input.sku} not found`);
  validateItemFields(input);
  const current = itemProfileOf(state, input.sku);
  const next: ItemProfile = {
    sku: input.sku,
    hsn: input.hsn !== undefined ? (input.hsn ? input.hsn.trim() : null) : current.hsn,
    gstRate: input.gstRate !== undefined ? input.gstRate : current.gstRate,
    altUnit: input.altUnit !== undefined ? (input.altUnit ? input.altUnit.trim() : null) : current.altUnit,
    altConversion: input.altConversion !== undefined ? input.altConversion : current.altConversion,
  };
  if ((next.altUnit && !next.altConversion) || (!next.altUnit && next.altConversion)) {
    fail('validation', 'Give both the alternate unit and its conversion, or neither');
  }
  return {
    result: next,
    mutations: [
      { kind: 'item.upsert', profile: next },
      audit(ctx, 'update', 'item', input.sku, `Updated ${input.sku}: HSN ${next.hsn || '-'}, GST ${next.gstRate ?? DEFAULT_GST_RATE}%${next.altUnit ? `, 1 ${next.altUnit} = ${next.altConversion}` : ''}`),
    ],
    effects: [],
  };
}

export function createGodown(state: BooksState, ctx: CommandContext, input: { name: string; location?: string }): CommandResult<Godown> {
  const name = input.name?.trim();
  if (!name) fail('validation', 'Godown name is required');
  if (state.godowns.some((g) => g.name.toLowerCase() === (name as string).toLowerCase())) fail('conflict', 'A godown with that name exists');
  const godown = { id: ctx.newId('gd'), name: name as string, location: input.location?.trim() || '' };
  return {
    result: godown,
    mutations: [{ kind: 'godown.upsert', godown }, audit(ctx, 'create', 'godown', godown.id, `Created godown ${godown.name}`)],
    effects: [],
  };
}

export const COST_CENTRE_CATEGORIES: CostCentreCategory[] = ['Salesman', 'Route', 'Other'];

export function createCostCentre(state: BooksState, ctx: CommandContext, input: { name: string; category: CostCentreCategory }): CommandResult<CostCentre> {
  const name = input.name?.trim();
  if (!name) fail('validation', 'Cost centre name is required');
  if (!COST_CENTRE_CATEGORIES.includes(input.category)) fail('validation', 'Category must be Salesman, Route or Other');
  if (state.costCentres.some((c) => c.name.toLowerCase() === (name as string).toLowerCase())) fail('conflict', 'A cost centre with that name exists');
  const cc = { id: ctx.newId('cc'), name: name as string, category: input.category };
  return {
    result: cc,
    mutations: [{ kind: 'costCentre.upsert', costCentre: cc }, audit(ctx, 'create', 'cost_centre', cc.id, `Created ${cc.category} cost centre ${cc.name}`)],
    effects: [],
  };
}

export function assignOrderCostCentre(
  state: BooksState,
  source: BooksSource,
  ctx: CommandContext,
  input: { orderId: string; category: CostCentreCategory; costCentreId: string | null }
): CommandResult<{ orderId: string; category: CostCentreCategory; costCentreId: string | null }> {
  if (!source.orders.some((o) => o.id === input.orderId)) fail('not_found', `Order ${input.orderId} not found`);
  if (!COST_CENTRE_CATEGORIES.includes(input.category)) fail('validation', 'Unknown cost centre category');
  if (input.costCentreId) {
    const cc = state.costCentres.find((c) => c.id === input.costCentreId);
    if (!cc) fail('validation', 'Unknown cost centre');
    if ((cc as CostCentre).category !== input.category) fail('validation', 'Cost centre is in a different category');
  }
  const ccName = state.costCentres.find((c) => c.id === input.costCentreId)?.name;
  return {
    result: input,
    mutations: [
      { kind: 'orderCostCentre.set', orderId: input.orderId, category: input.category, costCentreId: input.costCentreId },
      audit(ctx, 'assign', 'order', input.orderId, ccName ? `Tagged ${input.orderId} to ${ccName}` : `Cleared ${input.category} on ${input.orderId}`),
    ],
    effects: [],
  };
}

/* ================================ Reports ================================ */

export interface VoucherView extends Voucher {
  typeLabel: string;
  partyName: string | null;
  entriesView: (LedgerLine & { label: string; group: LedgerGroup | null })[];
  costCentreName: string | null;
  locked: boolean;
}

export function viewVoucher(state: BooksState, source: BooksSource, v: Voucher): VoucherView {
  return {
    ...v,
    typeLabel: VOUCHER_LABELS[v.type],
    partyName: v.partyLedger ? ledgerLabel(source, v.partyLedger) : null,
    entriesView: v.entries.map((e) => ({ ...e, label: ledgerLabel(source, e.ledger), group: ledgerGroup(e.ledger) })),
    costCentreName: state.costCentres.find((c) => c.id === v.costCentreId)?.name || null,
    locked: Boolean(state.settings.lockedUntil && v.date <= state.settings.lockedUntil),
  };
}

export interface DayBookFilter {
  from?: string;
  to?: string;
  type?: VoucherType | 'all';
  ledger?: string;
  includeCancelled?: boolean;
}

export function dayBook(state: BooksState, source: BooksSource, filter: DayBookFilter = {}) {
  const vouchers = allVouchers(state, source)
    .filter((v) => (!filter.from || v.date >= filter.from) && (!filter.to || v.date <= filter.to))
    .filter((v) => !filter.type || filter.type === 'all' || v.type === filter.type)
    .filter((v) => !filter.ledger || v.entries.some((e) => e.ledger === filter.ledger) || v.partyLedger === filter.ledger)
    .filter((v) => filter.includeCancelled !== false || v.status === 'active')
    .map((v) => viewVoucher(state, source, v))
    .reverse();
  const totals: Record<string, { count: number; amount: number }> = {};
  for (const v of vouchers) {
    if (v.status !== 'active') continue;
    totals[v.type] = totals[v.type] || { count: 0, amount: 0 };
    totals[v.type].count += 1;
    totals[v.type].amount += v.amount;
  }
  return { vouchers, totals };
}

export function findVoucher(state: BooksState, source: BooksSource, id: string): VoucherView {
  const v = allVouchers(state, source).find((x) => x.id === id || x.number === id);
  if (!v) return fail('not_found', `Voucher ${id} not found`);
  return viewVoucher(state, source, v);
}

function activeLines(state: BooksState, source: BooksSource, from?: string, to?: string) {
  const out: { v: Voucher; e: LedgerLine }[] = [];
  for (const v of allVouchers(state, source)) {
    if (v.status !== 'active') continue;
    if ((from && v.date < from) || (to && v.date > to)) continue;
    for (const e of v.entries) out.push({ v, e });
  }
  return out;
}

export interface TrialBalanceRow {
  ledger: string;
  label: string;
  group: LedgerGroup;
  debit: number;
  credit: number;
}

export function trialBalance(state: BooksState, source: BooksSource, asOf?: string) {
  const sums = new Map<string, number>();
  for (const { e } of activeLines(state, source, undefined, asOf)) {
    sums.set(e.ledger, (sums.get(e.ledger) || 0) + e.debit - e.credit);
  }
  const rows: TrialBalanceRow[] = [...sums.entries()]
    .filter(([, bal]) => bal !== 0)
    .map(([ledger, bal]) => ({
      ledger,
      label: ledgerLabel(source, ledger),
      group: ledgerGroup(ledger) || 'Indirect Expenses',
      debit: bal > 0 ? bal : 0,
      credit: bal < 0 ? -bal : 0,
    }))
    .sort((a, b) => LEDGER_GROUP_ORDER.indexOf(a.group) - LEDGER_GROUP_ORDER.indexOf(b.group) || a.label.localeCompare(b.label));
  const groups = LEDGER_GROUP_ORDER.map((group) => {
    const g = rows.filter((r) => r.group === group);
    const net = g.reduce((s, r) => s + r.debit - r.credit, 0);
    return { group, debit: net > 0 ? net : 0, credit: net < 0 ? -net : 0, rows: g };
  }).filter((g) => g.rows.length > 0);
  const totalDebit = rows.reduce((s, r) => s + r.debit, 0);
  const totalCredit = rows.reduce((s, r) => s + r.credit, 0);
  return { asOf: asOf || source.today, groups, rows, totalDebit, totalCredit, balanced: totalDebit === totalCredit };
}

export function ledgerStatement(state: BooksState, source: BooksSource, ledger: string, from?: string, to?: string) {
  const group = ledgerGroup(ledger);
  if (!group) return fail('not_found', `Unknown ledger ${ledger}`);
  let opening = 0;
  const lines: {
    voucherId: string;
    number: string;
    date: string;
    type: VoucherType;
    typeLabel: string;
    narration: string;
    debit: number;
    credit: number;
    balance: number;
  }[] = [];
  let running = 0;
  for (const { v, e } of activeLines(state, source, undefined, to)) {
    if (e.ledger !== ledger) continue;
    if (from && v.date < from) {
      opening += e.debit - e.credit;
      continue;
    }
    if (lines.length === 0) running = opening;
    running += e.debit - e.credit;
    lines.push({
      voucherId: v.id,
      number: v.number,
      date: v.date,
      type: v.type,
      typeLabel: VOUCHER_LABELS[v.type],
      narration: v.narration,
      debit: e.debit,
      credit: e.credit,
      balance: running,
    });
  }
  const closing = lines.length ? running : opening;
  return {
    ledger,
    label: ledgerLabel(source, ledger),
    group,
    opening,
    closing,
    totalDebit: lines.reduce((s, l) => s + l.debit, 0),
    totalCredit: lines.reduce((s, l) => s + l.credit, 0),
    lines,
  };
}

export function billwiseReport(state: BooksState, source: BooksSource, retailerId?: string) {
  const bills = billStatus(state, source).filter((b) => b.outstanding > 0 && (!retailerId || b.retailerId === retailerId));
  const parties = source.retailers
    .filter((r) => !retailerId || r.id === retailerId)
    .map((r) => {
      const mine = bills.filter((b) => b.retailerId === r.id);
      const outstanding = mine.reduce((s, b) => s + b.outstanding, 0);
      const advances = state.vouchers
        .filter((v) => v.status === 'active' && v.partyLedger === `party:${r.id}` && v.onAccount > 0)
        .map((v) => ({ voucherId: v.id, number: v.number, date: v.date, amount: v.onAccount }));
      const onAccount = advances.reduce((s, a) => s + a.amount, 0);
      return { retailerId: r.id, partyName: r.name, bills: mine, outstanding, onAccount, net: outstanding - onAccount, advances };
    })
    .filter((p) => p.outstanding > 0 || p.onAccount > 0 || retailerId);
  return {
    parties,
    totalOutstanding: parties.reduce((s, p) => s + p.outstanding, 0),
    totalOnAccount: parties.reduce((s, p) => s + p.onAccount, 0),
  };
}

export function creditControlReport(state: BooksState, source: BooksSource) {
  return source.retailers.map((r) => {
    const check = creditCheck(state, source, r.id, 0);
    const profile = partyProfileOf(state, r.id);
    return { ...check, paymentMode: r.paymentMode, gstin: profile.gstin, state: profile.state, profileCreditDays: profile.creditDays };
  });
}

/* --------------------------------- GST ---------------------------------- */

export interface GstInvoiceRow {
  invoiceId: string;
  date: string;
  retailerId: string;
  partyName: string;
  gstin: string | null;
  placeOfSupply: string;
  rate: number;
  taxable: number;
  cgst: number;
  sgst: number;
  igst: number;
  total: number;
}

export function monthRange(month: string): { from: string; to: string } {
  if (!/^\d{4}-\d{2}$/.test(month)) fail('validation', 'month must be YYYY-MM');
  const y = +month.slice(0, 4);
  const m = +month.slice(5, 7);
  if (m < 1 || m > 12) fail('validation', 'month must be YYYY-MM');
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return { from: `${month}-01`, to: `${month}-${String(last).padStart(2, '0')}` };
}

export function gstReport(state: BooksState, source: BooksSource, month: string) {
  const { from, to } = monthRange(month);
  const warnings: string[] = [];
  const rows: GstInvoiceRow[] = [];
  const hsn = new Map<string, { hsn: string; description: string; uqc: string; rate: number; qty: number; taxable: number; cgst: number; sgst: number; igst: number }>();
  const ewayBills: { invoiceId: string; partyName: string; total: number; date: string }[] = [];

  const addHsn = (key: string | null, desc: string, uqc: string, rate: number, qty: number, taxable: number, s: TaxSplit, sign: 1 | -1) => {
    const k = `${key || 'MISSING'}@${rate}`;
    const cur = hsn.get(k) || { hsn: key || 'MISSING', description: desc, uqc, rate, qty: 0, taxable: 0, cgst: 0, sgst: 0, igst: 0 };
    cur.qty += sign * qty;
    cur.taxable += sign * taxable;
    cur.cgst += sign * s.cgst;
    cur.sgst += sign * s.sgst;
    cur.igst += sign * s.igst;
    hsn.set(k, cur);
  };

  for (const inv of source.invoices) {
    if (inv.date < from || inv.date > to) continue;
    const party = partyProfileOf(state, inv.retailerId);
    const pos = placeOfSupply(state, inv.retailerId);
    const inter = isInterState(state, inv.retailerId);
    const lines = invoiceLines(state, source, inv);
    const byRate = new Map<number, InvoiceLine[]>();
    for (const l of lines) byRate.set(l.gstRate, [...(byRate.get(l.gstRate) || []), l]);
    for (const [rate, ls] of byRate) {
      const s = sumSplits(ls, inter);
      const taxable = ls.reduce((a, l) => a + l.taxable, 0);
      rows.push({
        invoiceId: inv.id,
        date: inv.date,
        retailerId: inv.retailerId,
        partyName: ledgerLabel(source, `party:${inv.retailerId}`),
        gstin: party.gstin,
        placeOfSupply: pos,
        rate,
        taxable,
        cgst: s.cgst,
        sgst: s.sgst,
        igst: s.igst,
        total: taxable + s.cgst + s.sgst + s.igst,
      });
    }
    for (const l of lines) {
      const product = source.products.find((p) => p.sku === l.sku);
      addHsn(l.hsn, product?.name || l.name, product?.unitOfMeasure || 'NOS', l.gstRate, l.qty, l.taxable, splitTax(l.tax, inter), 1);
      if (!l.hsn) warnings.push(`${inv.id}: ${l.sku || 'line'} has no HSN code`);
    }
    if (inv.amount >= EWAY_BILL_THRESHOLD) {
      ewayBills.push({ invoiceId: inv.id, partyName: ledgerLabel(source, `party:${inv.retailerId}`), total: inv.amount, date: inv.date });
    }
  }

  const creditNotes = state.vouchers.filter((v) => v.status === 'active' && v.type === 'credit_note' && v.date >= from && v.date <= to);
  const cdnr = creditNotes.map((v) => {
    const retailerId = (v.partyLedger || '').slice(6);
    const inter = isInterState(state, retailerId);
    const s = sumSplits(v.items, inter);
    for (const it of v.items) {
      const product = source.products.find((p) => p.sku === it.sku);
      addHsn(it.hsn, product?.name || it.sku, product?.unitOfMeasure || 'NOS', it.gstRate, it.qty, it.taxable, splitTax(it.tax, inter), -1);
    }
    return {
      number: v.number,
      date: v.date,
      partyName: ledgerLabel(source, v.partyLedger || ''),
      gstin: partyProfileOf(state, retailerId).gstin,
      againstInvoiceId: v.meta.againstInvoiceId || null,
      taxable: v.items.reduce((a, i) => a + i.taxable, 0),
      ...s,
      total: v.amount,
    };
  });

  const b2b = rows.filter((r) => r.gstin);
  const b2csMap = new Map<string, { placeOfSupply: string; rate: number; taxable: number; cgst: number; sgst: number; igst: number }>();
  for (const r of rows.filter((x) => !x.gstin)) {
    const k = `${r.placeOfSupply}@${r.rate}`;
    const cur = b2csMap.get(k) || { placeOfSupply: r.placeOfSupply, rate: r.rate, taxable: 0, cgst: 0, sgst: 0, igst: 0 };
    cur.taxable += r.taxable;
    cur.cgst += r.cgst;
    cur.sgst += r.sgst;
    cur.igst += r.igst;
    b2csMap.set(k, cur);
  }

  const purchases = deriveSystemVouchers(state, source).filter((v) => v.type === 'purchase' && v.date >= from && v.date <= to);
  const debitNotes = state.vouchers.filter((v) => v.status === 'active' && v.type === 'debit_note' && v.date >= from && v.date <= to);
  const sumHead = (vs: Voucher[], ledger: string, side: 'debit' | 'credit') =>
    vs.reduce((s, v) => s + v.entries.filter((e) => e.ledger === ledger).reduce((a, e) => a + e[side], 0), 0);

  const outward = {
    taxable: rows.reduce((s, r) => s + r.taxable, 0) - cdnr.reduce((s, c) => s + c.taxable, 0),
    cgst: rows.reduce((s, r) => s + r.cgst, 0) - cdnr.reduce((s, c) => s + c.cgst, 0),
    sgst: rows.reduce((s, r) => s + r.sgst, 0) - cdnr.reduce((s, c) => s + c.sgst, 0),
    igst: rows.reduce((s, r) => s + r.igst, 0) - cdnr.reduce((s, c) => s + c.igst, 0),
  };
  const itc = {
    cgst: sumHead(purchases, 'Input CGST', 'debit') - sumHead(debitNotes, 'Input CGST', 'credit'),
    sgst: sumHead(purchases, 'Input SGST', 'debit') - sumHead(debitNotes, 'Input SGST', 'credit'),
    igst: sumHead(purchases, 'Input IGST', 'debit') - sumHead(debitNotes, 'Input IGST', 'credit'),
  };
  // Simplified set-off: IGST credit first against IGST, then CGST, then SGST; CGST/SGST against their own head.
  let igstCredit = itc.igst;
  const pay = { igst: outward.igst, cgst: outward.cgst, sgst: outward.sgst };
  const use = (head: 'igst' | 'cgst' | 'sgst') => {
    const take = Math.min(igstCredit, Math.max(0, pay[head]));
    pay[head] -= take;
    igstCredit -= take;
  };
  use('igst');
  use('cgst');
  use('sgst');
  pay.cgst = Math.max(0, pay.cgst - itc.cgst);
  pay.sgst = Math.max(0, pay.sgst - itc.sgst);
  pay.igst = Math.max(0, pay.igst);

  for (const r of source.retailers) {
    const p = partyProfileOf(state, r.id);
    if (p.gstin && validateGstin(p.gstin)) warnings.push(`${r.name}: GSTIN ${p.gstin} is invalid`);
  }

  return {
    month,
    from,
    to,
    company: { name: state.settings.companyName, gstin: state.settings.companyGstin, state: state.settings.companyState },
    gstr1: { b2b, b2cs: [...b2csMap.values()], cdnr, hsn: [...hsn.values()].sort((a, b) => a.hsn.localeCompare(b.hsn) || a.rate - b.rate) },
    gstr3b: {
      outward,
      itc,
      netPayable: pay,
      totalPayable: pay.cgst + pay.sgst + pay.igst,
    },
    ewayBills,
    warnings: [...new Set(warnings)],
  };
}

/* ----------------------------- Cost centres ------------------------------ */

export function costCentreReport(state: BooksState, source: BooksSource, category: CostCentreCategory, from?: string, to?: string) {
  const centres = state.costCentres.filter((c) => c.category === category);
  const tagFor = (orderId: string) =>
    state.orderCostCentres.find((t) => t.orderId === orderId && centres.some((c) => c.id === t.costCentreId))?.costCentreId || null;
  type Row = { costCentreId: string | null; name: string; orders: number; sales: number; cost: number; grossMargin: number; expenses: number; net: number };
  const rows = new Map<string | null, Row>();
  const row = (id: string | null): Row => {
    if (!rows.has(id)) {
      rows.set(id, {
        costCentreId: id,
        name: id ? centres.find((c) => c.id === id)?.name || id : 'Not tagged',
        orders: 0,
        sales: 0,
        cost: 0,
        grossMargin: 0,
        expenses: 0,
        net: 0,
      });
    }
    return rows.get(id) as Row;
  };
  centres.forEach((c) => row(c.id));
  for (const inv of source.invoices) {
    if ((from && inv.date < from) || (to && inv.date > to)) continue;
    const order = source.orders.find((o) => o.id === inv.orderId);
    const r = row(tagFor(inv.orderId));
    const lines = invoiceLines(state, source, inv);
    r.orders += 1;
    r.sales += lines.reduce((s, l) => s + l.taxable, 0);
    let cost = 0;
    for (const it of order?.items || []) {
      cost += it.qty * (source.products.find((p) => p.sku === it.sku)?.costPrice || 0);
    }
    if (!order || order.items.length === 0) cost = Math.round(lines.reduce((s, l) => s + l.taxable, 0) * 0.8);
    r.cost += cost;
  }
  for (const v of state.vouchers) {
    if (v.status !== 'active' || !v.costCentreId || !centres.some((c) => c.id === v.costCentreId)) continue;
    if ((from && v.date < from) || (to && v.date > to)) continue;
    const exp = v.entries
      .filter((e) => ['Direct Expenses', 'Indirect Expenses'].includes(ledgerGroup(e.ledger) || ''))
      .reduce((s, e) => s + e.debit - e.credit, 0);
    row(v.costCentreId).expenses += exp;
  }
  const list = [...rows.values()].map((r) => ({ ...r, grossMargin: r.sales - r.cost, net: r.sales - r.cost - r.expenses }));
  list.sort((a, b) => (a.costCentreId === null ? 1 : b.costCentreId === null ? -1 : b.net - a.net));
  return { category, rows: list.filter((r) => r.costCentreId !== null || r.orders > 0) };
}

/* ============================== CSV & import ============================== */

/** Minimal RFC 4180 CSV parser (quoted fields, escaped quotes, CRLF). */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  const src = text.replace(/^\uFEFF/, '');
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (quoted) {
      if (c === '"') {
        if (src[i + 1] === '"') {
          field += '"';
          i++;
        } else quoted = false;
      } else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') {
      row.push(field);
      field = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && src[i + 1] === '\n') i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else field += c;
  }
  if (field !== '' || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => r.some((f) => f.trim() !== ''));
}

export function toCsv(rows: (string | number | null | undefined)[][]): string {
  return rows
    .map((r) =>
      r
        .map((v) => {
          const s = v === null || v === undefined ? '' : String(v);
          return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
        })
        .join(',')
    )
    .join('\r\n');
}

function csvObjects(text: string): Record<string, string>[] {
  const rows = parseCsv(text);
  if (rows.length < 2) fail('validation', 'CSV needs a header row and at least one data row');
  const header = rows[0].map((h) => h.trim().toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, ''));
  return rows.slice(1).map((r) => Object.fromEntries(header.map((h, i) => [h, (r[i] || '').trim()])));
}

const pick = (o: Record<string, string>, ...keys: string[]) => {
  for (const k of keys) if (o[k] !== undefined && o[k] !== '') return o[k];
  return '';
};

export interface ImportPreview<T> {
  rows: (T & { line: number; action: 'create' | 'update' })[];
  errors: { line: number; message: string }[];
}

export const ITEM_IMPORT_HEADER = 'sku,name,category,unit_price,cost_price,uom,hsn,gst_rate,alt_unit,alt_conversion,manufacturer_id';
export const PARTY_IMPORT_HEADER = 'id,name,city,phone,payment_mode,credit_limit,credit_days,gstin,state,block_on_overdue';

export function importItems(
  state: BooksState,
  source: BooksSource,
  ctx: CommandContext,
  input: { csv: string; dryRun?: boolean }
): CommandResult<ImportPreview<{ sku: string; name: string }>> {
  const objs = csvObjects(input.csv);
  const preview: ImportPreview<{ sku: string; name: string }> = { rows: [], errors: [] };
  const products: Extract<BooksEffect, { kind: 'products.upsert' }>['products'] = [];
  const mutations: BooksMutation[] = [];
  const seen = new Set<string>();
  objs.forEach((o, idx) => {
    const line = idx + 2;
    try {
      const sku = pick(o, 'sku', 'item_code', 'stock_item', 'code').toUpperCase();
      if (!/^[A-Z0-9][A-Z0-9-]{1,63}$/.test(sku)) fail('validation', 'sku must be letters, digits and dashes');
      if (seen.has(sku)) fail('validation', `${sku} appears twice`);
      seen.add(sku);
      const existing = source.products.find((p) => p.sku === sku);
      const name = pick(o, 'name', 'item_name', 'stock_item_name') || existing?.name || '';
      if (!name) fail('validation', 'name is required for new items');
      const priceRaw = pick(o, 'unit_price', 'rate', 'selling_price', 'mrp');
      const costRaw = pick(o, 'cost_price', 'purchase_rate', 'cost');
      const unitPrice = priceRaw ? rupeesToPaise(priceRaw) : existing?.unitPrice;
      const costPrice = costRaw ? rupeesToPaise(costRaw) : existing?.costPrice;
      if (!unitPrice || unitPrice <= 0) fail('validation', 'unit_price must be a positive amount');
      if (!costPrice || costPrice <= 0) fail('validation', 'cost_price must be a positive amount');
      const gstRaw = pick(o, 'gst_rate', 'gst', 'tax_rate').replace('%', '');
      const altConvRaw = pick(o, 'alt_conversion', 'conversion');
      const profile: Partial<ItemProfile> = {
        hsn: pick(o, 'hsn', 'hsn_code', 'hsn_sac') || undefined,
        gstRate: gstRaw ? Number(gstRaw) : undefined,
        altUnit: pick(o, 'alt_unit', 'alternate_unit') || undefined,
        altConversion: altConvRaw ? Number(altConvRaw) : undefined,
      };
      validateItemFields(profile);
      const manufacturerId = pick(o, 'manufacturer_id', 'supplier_id') || existing?.manufacturerId || null;
      if (manufacturerId && !source.manufacturers.some((m) => m.id === manufacturerId)) fail('validation', `Unknown manufacturer ${manufacturerId}`);
      products.push({
        sku,
        name,
        category: pick(o, 'category', 'stock_group', 'group') || existing?.category || 'General',
        manufacturerId,
        unitPrice: unitPrice as number,
        costPrice: costPrice as number,
        unitOfMeasure: pick(o, 'uom', 'unit', 'base_unit') || existing?.unitOfMeasure || 'Units',
      });
      const cur = itemProfileOf(state, sku);
      const next: ItemProfile = {
        sku,
        hsn: profile.hsn ?? cur.hsn,
        gstRate: profile.gstRate ?? cur.gstRate,
        altUnit: profile.altUnit ?? cur.altUnit,
        altConversion: profile.altConversion ?? cur.altConversion,
      };
      if ((next.altUnit && !next.altConversion) || (!next.altUnit && next.altConversion)) fail('validation', 'alt_unit and alt_conversion go together');
      mutations.push({ kind: 'item.upsert', profile: next });
      preview.rows.push({ line, action: existing ? 'update' : 'create', sku, name });
    } catch (err) {
      preview.errors.push({ line, message: err instanceof Error ? err.message : String(err) });
    }
  });
  if (input.dryRun || preview.errors.length > 0 || products.length === 0) return { result: preview, mutations: [], effects: [] };
  mutations.push(audit(ctx, 'import', 'item', `${products.length} items`, `Imported ${products.length} items from CSV`));
  return { result: preview, mutations, effects: [{ kind: 'products.upsert', products }] };
}

const PAYMENT_MODES: Record<string, 'prepaid-only' | 'credit-limit' | 'cash-on-delivery'> = {
  'prepaid-only': 'prepaid-only',
  prepaid: 'prepaid-only',
  'credit-limit': 'credit-limit',
  credit: 'credit-limit',
  'cash-on-delivery': 'cash-on-delivery',
  cod: 'cash-on-delivery',
};

export function importParties(
  state: BooksState,
  source: BooksSource,
  ctx: CommandContext,
  input: { csv: string; dryRun?: boolean }
): CommandResult<ImportPreview<{ id: string; name: string }>> {
  const objs = csvObjects(input.csv);
  const preview: ImportPreview<{ id: string; name: string }> = { rows: [], errors: [] };
  const retailers: Extract<BooksEffect, { kind: 'retailers.upsert' }>['retailers'] = [];
  const mutations: BooksMutation[] = [];
  const seen = new Set<string>();
  objs.forEach((o, idx) => {
    const line = idx + 2;
    try {
      const name = pick(o, 'name', 'party_name', 'ledger_name');
      let id = pick(o, 'id', 'party_id', 'code');
      const existing = id
        ? source.retailers.find((r) => r.id === id)
        : source.retailers.find((r) => r.name.toLowerCase() === name.toLowerCase());
      if (!existing && !name) fail('validation', 'name is required for new parties');
      if (!id) id = existing?.id || ctx.newId('ret');
      if (!/^[A-Za-z0-9_-]{2,64}$/.test(id)) fail('validation', 'id must be letters, digits, _ or -');
      if (seen.has(id)) fail('validation', `${id} appears twice`);
      seen.add(id);
      const modeRaw = pick(o, 'payment_mode', 'mode', 'terms').toLowerCase();
      const paymentMode = modeRaw ? PAYMENT_MODES[modeRaw] : ((existing?.paymentMode as 'credit-limit') || 'credit-limit');
      if (!paymentMode) fail('validation', 'payment_mode must be credit, prepaid or cod');
      const limitRaw = pick(o, 'credit_limit', 'limit');
      const creditLimit = limitRaw ? rupeesToPaise(limitRaw) : existing?.creditLimit || 0;
      if (creditLimit < 0) fail('validation', 'credit_limit cannot be negative');
      const gstin = pick(o, 'gstin', 'gst_no', 'gst_number').toUpperCase();
      if (gstin) {
        const err = validateGstin(gstin);
        if (err) fail('validation', err);
      }
      const st = pick(o, 'state');
      if (st && !stateCodeOf(st)) fail('validation', `Unknown state ${st}`);
      const daysRaw = pick(o, 'credit_days', 'credit_period');
      const creditDays = daysRaw ? Number(daysRaw) : null;
      if (creditDays !== null && (!Number.isInteger(creditDays) || creditDays < 0 || creditDays > 365)) fail('validation', 'credit_days must be 0 to 365');
      retailers.push({
        id,
        name: name || (existing?.name as string),
        city: pick(o, 'city', 'address') || existing?.city || '',
        phone: pick(o, 'phone', 'mobile') || existing?.phone || '',
        paymentMode,
        creditLimit,
      });
      const cur = partyProfileOf(state, id);
      mutations.push({
        kind: 'party.upsert',
        profile: {
          retailerId: id,
          gstin: gstin || cur.gstin,
          state: gstin ? GST_STATE_CODES[gstin.slice(0, 2)] : st || cur.state,
          creditDays: creditDays ?? cur.creditDays,
          blockOnOverdue: ['yes', 'true', '1', 'y'].includes(pick(o, 'block_on_overdue', 'block').toLowerCase()) || cur.blockOnOverdue,
        },
      });
      preview.rows.push({ line, action: existing ? 'update' : 'create', id, name: name || (existing?.name as string) });
    } catch (err) {
      preview.errors.push({ line, message: err instanceof Error ? err.message : String(err) });
    }
  });
  if (input.dryRun || preview.errors.length > 0 || retailers.length === 0) return { result: preview, mutations: [], effects: [] };
  mutations.push(audit(ctx, 'import', 'party', `${retailers.length} parties`, `Imported ${retailers.length} parties from CSV`));
  return { result: preview, mutations, effects: [{ kind: 'retailers.upsert', retailers }] };
}

/* ========================= Bank reconciliation ========================== */

export interface BankLine {
  line: number;
  date: string;
  description: string;
  reference: string;
  amount: number; // + credit (money in), - debit
}

export function parseBankStatement(csv: string): { lines: BankLine[]; errors: { line: number; message: string }[] } {
  const objs = csvObjects(csv);
  const lines: BankLine[] = [];
  const errors: { line: number; message: string }[] = [];
  objs.forEach((o, idx) => {
    const line = idx + 2;
    try {
      const rawDate = pick(o, 'date', 'txn_date', 'value_date', 'transaction_date');
      let date = rawDate;
      const dmy = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/.exec(rawDate);
      if (dmy) date = `${dmy[3]}-${dmy[2].padStart(2, '0')}-${dmy[1].padStart(2, '0')}`;
      if (!isIsoDate(date)) fail('validation', `Unreadable date "${rawDate}" (use YYYY-MM-DD or DD/MM/YYYY)`);
      const credit = pick(o, 'credit', 'deposit', 'cr');
      const debit = pick(o, 'debit', 'withdrawal', 'dr');
      const amt = pick(o, 'amount');
      let amount = 0;
      if (credit) amount = rupeesToPaise(credit);
      else if (debit) amount = -rupeesToPaise(debit);
      else if (amt) amount = rupeesToPaise(amt);
      if (!amount) fail('validation', 'No amount on this line');
      lines.push({
        line,
        date,
        description: pick(o, 'description', 'narration', 'particulars', 'remarks'),
        reference: pick(o, 'reference', 'ref', 'ref_no', 'utr', 'cheque_no', 'chq_ref_no') || `L${line}-${date}-${amount}`,
        amount,
      });
    } catch (err) {
      errors.push({ line, message: err instanceof Error ? err.message : String(err) });
    }
  });
  return { lines, errors };
}

export interface BankMatch {
  line: BankLine;
  status: 'matched' | 'suggested' | 'unmatched' | 'already_recorded' | 'outgoing';
  retailerId: string | null;
  partyName: string | null;
  allocations: BillAllocation[];
  confidence: number;
  why: string;
}

/**
 * Match money-in lines to parties and open bills. Signals: an invoice number in
 * the narration, a party name in the narration, and an amount equal to one bill
 * or to a party's total outstanding.
 */
export function matchBankStatement(state: BooksState, source: BooksSource, csv: string) {
  const { lines, errors } = parseBankStatement(csv);
  const bills = billStatus(state, source).filter((b) => b.outstanding > 0);
  const recorded = new Set(state.vouchers.filter((v) => v.status === 'active' && v.meta.bankRef).map((v) => v.meta.bankRef as string));
  const claimed = new Map<string, number>();
  const words = (s: string) => s.toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').split(/\s+/).filter((w) => w.length > 2);
  const matches: BankMatch[] = lines.map((line) => {
    const base = { line, retailerId: null, partyName: null, allocations: [], confidence: 0 };
    if (recorded.has(line.reference)) return { ...base, status: 'already_recorded', why: 'This bank reference is already in the books' };
    if (line.amount < 0) return { ...base, status: 'outgoing', why: 'Money out: record it as a payment voucher' };
    const desc = line.description.toLowerCase();
    const descWords = new Set(words(line.description));
    let best: { retailerId: string; score: number; allocations: BillAllocation[]; why: string[] } | null = null;
    for (const r of source.retailers) {
      const open = bills
        .filter((b) => b.retailerId === r.id)
        .map((b) => ({ ...b, outstanding: b.outstanding - (claimed.get(b.invoiceId) || 0) }))
        .filter((b) => b.outstanding > 0)
        .sort((a, b) => a.dueDate.localeCompare(b.dueDate));
      let score = 0;
      const why: string[] = [];
      const nameWords = words(r.name);
      const hits = nameWords.filter((w) => descWords.has(w)).length;
      if (nameWords.length && hits / nameWords.length >= 0.5) {
        score += 35;
        why.push('party name in narration');
      }
      const named = open.filter((b) => desc.includes(b.invoiceId.toLowerCase()));
      if (named.length) {
        score += 50;
        why.push(`mentions ${named.map((b) => b.invoiceId).join(', ')}`);
      }
      const exact = open.find((b) => b.outstanding === line.amount);
      const total = open.reduce((s, b) => s + b.outstanding, 0);
      if (exact) {
        score += 30;
        why.push(`equals ${exact.invoiceId}`);
      } else if (total === line.amount && open.length) {
        score += 25;
        why.push('equals total outstanding');
      }
      if (score === 0) continue;
      let allocations: BillAllocation[];
      if (named.length) allocations = allocateAgainstBills(named, line.amount).allocations;
      else if (exact) allocations = [{ invoiceId: exact.invoiceId, amount: line.amount }];
      else allocations = allocateAgainstBills(open, line.amount).allocations;
      if (!best || score > best.score) best = { retailerId: r.id, score, allocations, why };
    }
    if (!best || best.score < 30) return { ...base, status: 'unmatched', why: 'No party or bill matched' };
    for (const a of best.allocations) claimed.set(a.invoiceId, (claimed.get(a.invoiceId) || 0) + a.amount);
    return {
      line,
      status: best.score >= 60 ? 'matched' : 'suggested',
      retailerId: best.retailerId,
      partyName: ledgerLabel(source, `party:${best.retailerId}`),
      allocations: best.allocations,
      confidence: Math.min(100, best.score),
      why: best.why.join('; '),
    };
  });
  return { matches, errors };
}

export function confirmBankMatches(
  state: BooksState,
  source: BooksSource,
  ctx: CommandContext,
  input: { matches: { date: string; amount: number; reference: string; retailerId: string; allocations?: BillAllocation[]; description?: string }[] }
): CommandResult<Voucher[]> {
  if (!Array.isArray(input.matches) || input.matches.length === 0) fail('validation', 'Nothing to confirm');
  const vouchers: Voucher[] = [];
  const mutations: BooksMutation[] = [];
  const effects: BooksEffect[] = [];
  let working: BooksState = state;
  for (const m of input.matches) {
    const res = recordReceipt(working, source, ctx, {
      retailerId: m.retailerId,
      amount: m.amount,
      mode: 'bank',
      date: m.date,
      allocations: m.allocations,
      bankRef: m.reference,
      narration: `Bank: ${m.description || m.reference}`,
    });
    vouchers.push(res.result);
    mutations.push(...res.mutations);
    effects.push(...res.effects);
    working = applyMutations(working, res.mutations);
  }
  return { result: vouchers, mutations, effects };
}

/* ============================ Tally XML export =========================== */

const xmlEscape = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');

const TALLY_VCH_TYPE: Record<VoucherType, string> = {
  sales: 'Sales',
  purchase: 'Purchase',
  receipt: 'Receipt',
  payment: 'Payment',
  credit_note: 'Credit Note',
  debit_note: 'Debit Note',
  journal: 'Journal',
  stock_journal: 'Stock Journal',
};

/**
 * Vouchers in Tally's XML import format (ENVELOPE / IMPORTDATA). Tally treats
 * a debit as a negative AMOUNT with ISDEEMEDPOSITIVE=Yes. Stock journals carry
 * no ledger lines here, so they are skipped.
 */
export function toTallyXml(state: BooksState, source: BooksSource, filter: DayBookFilter = {}): string {
  const vouchers = dayBook(state, source, { ...filter, includeCancelled: false }).vouchers.filter((v) => v.entries.length > 0).reverse();
  const body = vouchers
    .map((v) => {
      const lines = v.entriesView
        .map((e) => {
          const isDebit = e.debit > 0;
          const amt = paiseToRupees(isDebit ? -e.debit : e.credit).toFixed(2);
          return [
            '      <ALLLEDGERENTRIES.LIST>',
            `        <LEDGERNAME>${xmlEscape(e.label)}</LEDGERNAME>`,
            `        <ISDEEMEDPOSITIVE>${isDebit ? 'Yes' : 'No'}</ISDEEMEDPOSITIVE>`,
            `        <AMOUNT>${amt}</AMOUNT>`,
            '      </ALLLEDGERENTRIES.LIST>',
          ].join('\n');
        })
        .join('\n');
      return [
        `    <TALLYMESSAGE xmlns:UDF="TallyUDF">`,
        `     <VOUCHER VCHTYPE="${TALLY_VCH_TYPE[v.type]}" ACTION="Create">`,
        `      <DATE>${v.date.replace(/-/g, '')}</DATE>`,
        `      <VOUCHERTYPENAME>${TALLY_VCH_TYPE[v.type]}</VOUCHERTYPENAME>`,
        `      <VOUCHERNUMBER>${xmlEscape(v.number)}</VOUCHERNUMBER>`,
        v.partyName ? `      <PARTYLEDGERNAME>${xmlEscape(v.partyName)}</PARTYLEDGERNAME>` : '',
        `      <NARRATION>${xmlEscape(v.narration)}</NARRATION>`,
        lines,
        '     </VOUCHER>',
        '    </TALLYMESSAGE>',
      ]
        .filter(Boolean)
        .join('\n');
    })
    .join('\n');
  return [
    '<ENVELOPE>',
    ' <HEADER><TALLYREQUEST>Import Data</TALLYREQUEST></HEADER>',
    ' <BODY>',
    '  <IMPORTDATA>',
    '   <REQUESTDESC><REPORTNAME>Vouchers</REPORTNAME>',
    `    <STATICVARIABLES><SVCURRENTCOMPANY>${xmlEscape(state.settings.companyName)}</SVCURRENTCOMPANY></STATICVARIABLES>`,
    '   </REQUESTDESC>',
    '   <REQUESTDATA>',
    body,
    '   </REQUESTDATA>',
    '  </IMPORTDATA>',
    ' </BODY>',
    '</ENVELOPE>',
    '',
  ].join('\n');
}

export function dayBookCsv(state: BooksState, source: BooksSource, filter: DayBookFilter = {}): string {
  const { vouchers } = dayBook(state, source, filter);
  const rows: (string | number | null)[][] = [['Date', 'Voucher No', 'Type', 'Party', 'Ledger', 'Debit', 'Credit', 'Narration', 'Status']];
  for (const v of [...vouchers].reverse()) {
    if (v.entriesView.length === 0) {
      rows.push([v.date, v.number, v.typeLabel, v.partyName, '', '', '', v.narration, v.status]);
    }
    for (const e of v.entriesView) {
      rows.push([
        v.date,
        v.number,
        v.typeLabel,
        v.partyName,
        e.label,
        e.debit ? paiseToRupees(e.debit).toFixed(2) : '',
        e.credit ? paiseToRupees(e.credit).toFixed(2) : '',
        v.narration,
        v.status,
      ]);
    }
  }
  return toCsv(rows);
}

export function gstr1Csv(report: ReturnType<typeof gstReport>, section: 'b2b' | 'hsn'): string {
  const r = (p: number) => paiseToRupees(p).toFixed(2);
  if (section === 'b2b') {
    return toCsv([
      ['GSTIN of Recipient', 'Receiver Name', 'Invoice Number', 'Invoice date', 'Invoice Value', 'Place Of Supply', 'Rate', 'Taxable Value', 'IGST', 'CGST', 'SGST'],
      ...report.gstr1.b2b.map((x) => [
        x.gstin,
        x.partyName,
        x.invoiceId,
        x.date,
        r(x.total),
        `${stateCodeOf(x.placeOfSupply) || ''}-${x.placeOfSupply}`,
        x.rate,
        r(x.taxable),
        r(x.igst),
        r(x.cgst),
        r(x.sgst),
      ]),
    ]);
  }
  return toCsv([
    ['HSN', 'Description', 'UQC', 'Total Quantity', 'Rate', 'Taxable Value', 'Integrated Tax', 'Central Tax', 'State/UT Tax'],
    ...report.gstr1.hsn.map((h) => [h.hsn, h.description, h.uqc, h.qty, h.rate, r(h.taxable), r(h.igst), r(h.cgst), r(h.sgst)]),
  ]);
}

/* ============================ State helpers ============================== */

/** Apply mutations to an in-memory state (used by the memory store and the browser demo). */
export function applyMutations(state: BooksState, mutations: BooksMutation[]): BooksState {
  const next: BooksState = {
    vouchers: [...state.vouchers],
    audit: [...state.audit],
    settings: { ...state.settings },
    parties: [...state.parties],
    items: [...state.items],
    godowns: [...state.godowns],
    godownStock: [...state.godownStock],
    costCentres: [...state.costCentres],
    orderCostCentres: [...state.orderCostCentres],
  };
  const upsert = <T>(list: T[], match: (x: T) => boolean, value: T) => {
    const i = list.findIndex(match);
    if (i >= 0) list[i] = value;
    else list.push(value);
  };
  for (const m of mutations) {
    switch (m.kind) {
      case 'voucher.create':
        next.vouchers.push(m.voucher);
        break;
      case 'voucher.cancel':
        next.vouchers = next.vouchers.map((v) => (v.id === m.voucherId ? { ...v, status: 'cancelled', cancelledAt: m.at, cancelReason: m.reason } : v));
        break;
      case 'voucher.allocations':
        next.vouchers = next.vouchers.map((v) => (v.id === m.voucherId ? { ...v, allocations: m.allocations.map((a) => ({ ...a })), onAccount: m.onAccount } : v));
        break;
      case 'audit':
        next.audit.push(m.entry);
        break;
      case 'settings':
        next.settings = { ...m.settings };
        break;
      case 'party.upsert':
        upsert(next.parties, (p) => p.retailerId === m.profile.retailerId, { ...m.profile });
        break;
      case 'item.upsert':
        upsert(next.items, (p) => p.sku === m.profile.sku, { ...m.profile });
        break;
      case 'godown.upsert':
        upsert(next.godowns, (g) => g.id === m.godown.id, { ...m.godown });
        break;
      case 'godownStock.set':
        next.godownStock = next.godownStock.filter((l) => !(l.godownId === m.line.godownId && l.sku === m.line.sku));
        if (m.line.qty !== 0) next.godownStock.push({ ...m.line });
        break;
      case 'costCentre.upsert':
        upsert(next.costCentres, (c) => c.id === m.costCentre.id, { ...m.costCentre });
        break;
      case 'orderCostCentre.set': {
        const inCategory = new Set(next.costCentres.filter((c) => c.category === m.category).map((c) => c.id));
        next.orderCostCentres = next.orderCostCentres.filter((t) => !(t.orderId === m.orderId && inCategory.has(t.costCentreId)));
        if (m.costCentreId) next.orderCostCentres.push({ orderId: m.orderId, costCentreId: m.costCentreId });
        break;
      }
    }
  }
  return next;
}

/* ============================== Dispatcher =============================== */

export type BooksCommandName =
  | 'receipt'
  | 'adjustAdvance'
  | 'payment'
  | 'creditNote'
  | 'debitNote'
  | 'journal'
  | 'stockTransfer'
  | 'stockWriteOff'
  | 'cancel'
  | 'periodLock'
  | 'company'
  | 'party'
  | 'item'
  | 'godown'
  | 'costCentre'
  | 'tagOrder'
  | 'importItems'
  | 'importParties'
  | 'bankConfirm';

/** Commands warehouse staff may run; everything else is distributor-only. */
export const WAREHOUSE_COMMANDS: BooksCommandName[] = ['stockTransfer', 'stockWriteOff'];

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function runCommand(name: BooksCommandName, state: BooksState, source: BooksSource, ctx: CommandContext, input: any): CommandResult {
  const body = input && typeof input === 'object' ? input : {};
  switch (name) {
    case 'receipt':
      return recordReceipt(state, source, ctx, body);
    case 'adjustAdvance':
      return adjustAdvance(state, source, ctx, body);
    case 'payment':
      return recordPayment(state, source, ctx, body);
    case 'creditNote':
      return recordCreditNote(state, source, ctx, body);
    case 'debitNote':
      return recordDebitNote(state, source, ctx, body);
    case 'journal':
      return recordJournal(state, source, ctx, body);
    case 'stockTransfer':
      return transferStock(state, source, ctx, body);
    case 'stockWriteOff':
      return writeOffStock(state, source, ctx, body);
    case 'cancel':
      return cancelVoucher(state, source, ctx, body);
    case 'periodLock':
      return setPeriodLock(state, ctx, body);
    case 'company':
      return updateCompany(state, ctx, body);
    case 'party':
      return upsertPartyProfile(state, source, ctx, body);
    case 'item':
      return upsertItemProfile(state, source, ctx, body);
    case 'godown':
      return createGodown(state, ctx, body);
    case 'costCentre':
      return createCostCentre(state, ctx, body);
    case 'tagOrder':
      return assignOrderCostCentre(state, source, ctx, body);
    case 'importItems':
      return importItems(state, source, ctx, body);
    case 'importParties':
      return importParties(state, source, ctx, body);
    case 'bankConfirm':
      return confirmBankMatches(state, source, ctx, body);
    default:
      return fail('not_found', `Unknown command ${String(name)}`);
  }
}

export type BooksReportName =
  | 'overview'
  | 'dayBook'
  | 'voucher'
  | 'trialBalance'
  | 'ledger'
  | 'billwise'
  | 'creditControl'
  | 'creditCheck'
  | 'gst'
  | 'stock'
  | 'costCentres'
  | 'masters'
  | 'audit'
  | 'bankMatch'
  | 'tallyXml'
  | 'dayBookCsv';

export const WAREHOUSE_REPORTS: BooksReportName[] = ['stock', 'masters'];

const str = (v: unknown): string | undefined => (typeof v === 'string' && v.trim() !== '' ? v.trim() : undefined);

/** Masters and settings in one payload, for forms and dropdowns. */
export function mastersReport(state: BooksState, source: BooksSource) {
  return {
    settings: state.settings,
    ledgers: listLedgers(source),
    parties: source.retailers.map((r) => ({ ...r, profile: partyProfileOf(state, r.id), placeOfSupply: placeOfSupply(state, r.id) })),
    items: source.products.map((p) => ({ ...p, profile: itemProfileOf(state, p.sku), effectiveGstRate: gstRateOf(state, p.sku) })),
    manufacturers: source.manufacturers,
    godowns: stockByGodown(state, source).godowns,
    costCentres: state.costCentres,
    orders: source.orders.map((o) => ({
      id: o.id,
      retailerId: o.retailerId,
      partyName: ledgerLabel(source, `party:${o.retailerId}`),
      date: o.date,
      total: o.total,
      status: o.status,
      costCentreIds: state.orderCostCentres.filter((t) => t.orderId === o.id).map((t) => t.costCentreId),
    })),
    gstRates: GST_RATES,
    states: Object.values(GST_STATE_CODES),
    today: source.today,
  };
}

/** Headline numbers for the accounts home and dashboard drill-downs. */
export function overviewReport(state: BooksState, source: BooksSource) {
  const tb = trialBalance(state, source);
  const bal = (ledger: string) => {
    const r = tb.rows.find((x) => x.ledger === ledger);
    return r ? r.debit - r.credit : 0;
  };
  const bw = billwiseReport(state, source);
  const cc = creditControlReport(state, source);
  const month = source.today.slice(0, 7);
  const gst = gstReport(state, source, month);
  const payables = tb.rows.filter((r) => r.group === 'Sundry Creditors').reduce((s, r) => s + r.credit - r.debit, 0);
  return {
    today: source.today,
    receivables: bw.totalOutstanding,
    advances: bw.totalOnAccount,
    payables,
    cashAndBank: bal('Cash') + bal('Bank Account') + bal('UPI Collections'),
    gstPayableThisMonth: gst.gstr3b.totalPayable,
    blockedParties: cc.filter((c) => c.status === 'block').length,
    warnParties: cc.filter((c) => c.status === 'warn').length,
    vouchersToday: allVouchers(state, source).filter((v) => v.date === source.today && v.status === 'active').length,
    lockedUntil: state.settings.lockedUntil,
    trialBalanced: tb.balanced,
    gstWarnings: gst.warnings.length,
  };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function runReport(name: BooksReportName, state: BooksState, source: BooksSource, params: Record<string, any> = {}): unknown {
  switch (name) {
    case 'overview':
      return overviewReport(state, source);
    case 'dayBook':
      return dayBook(state, source, {
        from: str(params.from),
        to: str(params.to),
        type: str(params.type) as VoucherType | undefined,
        ledger: str(params.ledger),
        includeCancelled: params.includeCancelled !== 'false' && params.includeCancelled !== false,
      });
    case 'voucher':
      return findVoucher(state, source, str(params.id) || '');
    case 'trialBalance':
      return trialBalance(state, source, str(params.asOf));
    case 'ledger':
      return ledgerStatement(state, source, str(params.ledger) || '', str(params.from), str(params.to));
    case 'billwise':
      return billwiseReport(state, source, str(params.retailerId));
    case 'creditControl':
      return creditControlReport(state, source);
    case 'creditCheck':
      return creditCheck(state, source, str(params.retailerId) || '', Number(params.amount) || 0);
    case 'gst':
      return gstReport(state, source, str(params.month) || source.today.slice(0, 7));
    case 'stock':
      return stockByGodown(state, source);
    case 'costCentres':
      return costCentreReport(state, source, (str(params.category) as CostCentreCategory) || 'Salesman', str(params.from), str(params.to));
    case 'masters':
      return mastersReport(state, source);
    case 'audit':
      return { entries: [...state.audit].reverse().slice(0, Math.min(500, Number(params.limit) || 200)), settings: state.settings };
    case 'bankMatch':
      return matchBankStatement(state, source, typeof params.csv === 'string' ? params.csv : '');
    case 'tallyXml':
      return toTallyXml(state, source, { from: str(params.from), to: str(params.to) });
    case 'dayBookCsv':
      return dayBookCsv(state, source, { from: str(params.from), to: str(params.to), type: str(params.type) as VoucherType | undefined });
    default:
      return fail('not_found', `Unknown report ${String(name)}`);
  }
}

/* =============================== Seed books ============================== */

/**
 * Demo masters and a few vouchers, mirrored in database/seed.sql. GSTINs are
 * fictional but carry valid check digits. HSN codes and rates are
 * illustrative; confirm real ones with a tax adviser.
 */
export function createSeedBooks(today: string): BooksState {
  const at = (days: number) => addDays(today, days);
  const v = (partial: Partial<Voucher> & Pick<Voucher, 'id' | 'number' | 'type' | 'date'>) =>
    baseVoucher({ createdBy: 'Seed data', createdAt: `${partial.date}T10:00:00.000Z`, ...partial });
  const openDate = at(-150);
  const rctDate = at(-20);
  const jrnDate = at(-10);
  const pmtDate = at(-3);
  const jrnNo = financialYear(openDate) === financialYear(jrnDate) ? '0002' : '0001';
  return {
    settings: {
      lockedUntil: null,
      companyName: 'Shree Ganesh Distributors',
      companyGstin: '29AAKFS1234M1ZT',
      companyState: 'Karnataka',
      defaultCreditDays: 15,
    },
    parties: [
      { retailerId: 'ret_01', gstin: '29AAPFS4321K1ZQ', state: 'Karnataka', creditDays: 21, blockOnOverdue: false },
      { retailerId: 'ret_02', gstin: null, state: 'Karnataka', creditDays: 0, blockOnOverdue: false },
      { retailerId: 'ret_03', gstin: '29AAHFR5566P1Z8', state: 'Karnataka', creditDays: 30, blockOnOverdue: true },
      { retailerId: 'ret_04', gstin: '29AACFV7788Q1ZV', state: 'Karnataka', creditDays: 30, blockOnOverdue: false },
      { retailerId: 'ret_05', gstin: null, state: 'Karnataka', creditDays: 0, blockOnOverdue: false },
    ],
    items: [
      { sku: 'GC-SOAP-75G', hsn: '3401', gstRate: 18, altUnit: 'Carton', altConversion: 24 },
      { sku: 'GC-HIT-400ML', hsn: '3808', gstRate: 18, altUnit: 'Box', altConversion: 12 },
      { sku: 'CH-ORSL-200ML', hsn: '3004', gstRate: 12, altUnit: 'Case', altConversion: 27 },
      { sku: 'CH-NICO-4MG', hsn: '2404', gstRate: 18, altUnit: 'Box', altConversion: 10 },
      { sku: 'DB-HONEY-500G', hsn: '0409', gstRate: 5, altUnit: 'Case', altConversion: 12 },
    ],
    godowns: [
      { id: MAIN_GODOWN_ID, name: 'Main Godown', location: 'Peenya, Bengaluru' },
      { id: 'gd_hubli', name: 'Hubballi Depot', location: 'Hubballi' },
    ],
    godownStock: [{ godownId: 'gd_hubli', sku: 'CH-ORSL-200ML', qty: 54 }],
    costCentres: [
      { id: 'cc_ravi', name: 'Ravi Kumar', category: 'Salesman' },
      { id: 'cc_imran', name: 'Imran Pasha', category: 'Salesman' },
      { id: 'cc_blr', name: 'Bengaluru City', category: 'Route' },
      { id: 'cc_nk', name: 'North Karnataka', category: 'Route' },
    ],
    orderCostCentres: [
      { orderId: 'PO-2214', costCentreId: 'cc_ravi' },
      { orderId: 'PO-2214', costCentreId: 'cc_blr' },
      { orderId: 'PO-2217', costCentreId: 'cc_imran' },
      { orderId: 'PO-2217', costCentreId: 'cc_nk' },
      { orderId: 'PO-2200', costCentreId: 'cc_ravi' },
      { orderId: 'PO-2200', costCentreId: 'cc_blr' },
      { orderId: 'PO-2150', costCentreId: 'cc_imran' },
      { orderId: 'PO-2150', costCentreId: 'cc_blr' },
    ],
    vouchers: [
      v({
        id: 'vch_seed_0',
        number: `JRN/${financialYear(openDate)}/0001`,
        type: 'journal',
        date: openDate,
        amount: 50000000,
        narration: 'Opening balances: capital brought in, held in bank and cash',
        entries: [
          { ledger: 'Bank Account', debit: 45000000, credit: 0 },
          { ledger: 'Cash', debit: 5000000, credit: 0 },
          { ledger: 'Capital', debit: 0, credit: 50000000 },
        ],
      }),
      v({
        id: 'vch_seed_1',
        number: `RCT/${financialYear(rctDate)}/0001`,
        type: 'receipt',
        date: rctDate,
        partyLedger: 'party:ret_03',
        amount: 500000,
        narration: 'Part payment by NEFT against INV-8750',
        entries: [
          { ledger: 'Bank Account', debit: 500000, credit: 0 },
          { ledger: 'party:ret_03', debit: 0, credit: 500000 },
        ],
        allocations: [{ invoiceId: 'INV-8750', amount: 500000 }],
        meta: { mode: 'bank', bankRef: 'NEFT-SEED-0001' },
      }),
      v({
        id: 'vch_seed_2',
        number: `JRN/${financialYear(jrnDate)}/${jrnNo}`,
        type: 'journal',
        date: jrnDate,
        amount: 240000,
        narration: 'Van fuel and loading charges, North Karnataka route',
        costCentreId: 'cc_nk',
        entries: [
          { ledger: 'Delivery Expenses', debit: 240000, credit: 0 },
          { ledger: 'Cash', debit: 0, credit: 240000 },
        ],
      }),
      v({
        id: 'vch_seed_3',
        number: `PMT/${financialYear(pmtDate)}/0001`,
        type: 'payment',
        date: pmtDate,
        amount: 1500000,
        narration: 'Godown rent for the month',
        entries: [
          { ledger: 'Rent', debit: 1500000, credit: 0 },
          { ledger: 'Bank Account', debit: 0, credit: 1500000 },
        ],
        meta: { mode: 'bank' },
      }),
    ],
    audit: [
      {
        id: 'aud_seed_1',
        at: `${today}T03:30:00.000Z`,
        actor: 'Seed data',
        action: 'create',
        entityType: 'books',
        entityId: 'seed',
        summary: 'Opened books with demo masters, opening balances, three vouchers and GST settings',
      },
    ],
  };
}
