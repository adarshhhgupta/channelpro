/**
 * ChannelPro insights engine — pure, dependency-free business logic shared by the
 * Express backend and the React frontend's offline demo mode.
 *
 * THIS FILE IS MIRRORED at frontend/src/lib/insights.engine.ts.
 * Edit one copy, then copy it over the other; a backend test fails if they drift.
 *
 * Covers:
 *  1. Demand forecasting (Holt's linear exponential smoothing + backtest)
 *  2. Auto-reorder suggestions (lead-time demand + safety stock)
 *  3. Aging / near-expiry clearance discounts (FEFO-aware)
 *  4. Receivables ageing buckets, reminder tiers and UPI payment links
 *  5. WhatsApp-style free-text order parsing
 */

const DAY_MS = 86_400_000;

function toPaise(rupees: number): number {
  return Math.round(rupees * 100);
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

/* ------------------------------------------------------------------------ */
/* 1. Demand forecasting                                                     */
/* ------------------------------------------------------------------------ */

export interface DemandEvent {
  date: string | Date;
  quantity: number;
}

/** Buckets demand events into `weeks` weekly totals, oldest first, ending at `now`. */
export function buildWeeklyDemand(events: DemandEvent[], weeks = 12, now: Date = new Date()): number[] {
  const series = new Array<number>(weeks).fill(0);
  const end = now.getTime();
  for (const ev of events) {
    const t = new Date(ev.date).getTime();
    if (!Number.isFinite(t) || t > end) continue;
    const weeksAgo = Math.floor((end - t) / (7 * DAY_MS));
    if (weeksAgo < weeks) series[weeks - 1 - weeksAgo] += Math.max(0, ev.quantity);
  }
  return series;
}

function hashString(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/**
 * Deterministic demo demand history used when a SKU has too little real order
 * history to fit a model. Results are always labelled `synthetic-demo`.
 */
export function synthesizeWeeklyDemand(sku: string, weeklyBaseline: number, weeks = 12): number[] {
  let seed = hashString(sku) || 1;
  const rand = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const base = Math.max(5, weeklyBaseline);
  const trendPerWeek = base * (rand() * 0.04 - 0.01); // -1% .. +3% per week
  const out: number[] = [];
  for (let i = 0; i < weeks; i++) {
    const seasonal = 1 + 0.12 * Math.sin((2 * Math.PI * i) / 4); // month-end retail cycle
    const noise = 1 + (rand() - 0.5) * 0.3;
    out.push(Math.max(0, Math.round((base + trendPerWeek * i) * seasonal * noise)));
  }
  return out;
}

export interface HoltFit {
  fitted: (number | null)[];
  forecast: number[];
  level: number;
  trend: number;
}

/** Holt's linear (double) exponential smoothing. */
export function holtForecast(series: number[], horizon = 4, alpha = 0.4, beta = 0.2): HoltFit {
  if (series.length === 0) {
    return { fitted: [], forecast: new Array(horizon).fill(0), level: 0, trend: 0 };
  }
  if (series.length === 1) {
    return { fitted: [null], forecast: new Array(horizon).fill(Math.max(0, series[0])), level: series[0], trend: 0 };
  }
  let level = series[0];
  let trend = series[1] - series[0];
  const fitted: (number | null)[] = [null];
  for (let t = 1; t < series.length; t++) {
    const oneStep = level + trend;
    fitted.push(round2(Math.max(0, oneStep)));
    const prevLevel = level;
    level = alpha * series[t] + (1 - alpha) * (level + trend);
    trend = beta * (level - prevLevel) + (1 - beta) * trend;
  }
  const forecast: number[] = [];
  for (let h = 1; h <= horizon; h++) forecast.push(Math.max(0, Math.round(level + h * trend)));
  return { fitted, forecast, level: round2(level), trend: round2(trend) };
}

export interface ForecastResult {
  sku: string;
  source: 'orders' | 'synthetic-demo';
  history: number[];
  fitted: (number | null)[];
  forecast: number[];
  backtest: { predicted: number[]; actual: number[]; mape: number | null };
  avgWeeklyForecast: number;
  level: number;
  trend: number;
  alpha: number;
  beta: number;
}

/** Mean absolute percentage error over points with non-zero actuals. */
export function mape(actual: number[], predicted: number[]): number | null {
  let sum = 0;
  let n = 0;
  for (let i = 0; i < Math.min(actual.length, predicted.length); i++) {
    if (actual[i] > 0) {
      sum += Math.abs(actual[i] - predicted[i]) / actual[i];
      n++;
    }
  }
  return n === 0 ? null : round2((sum / n) * 100);
}

export function forecastSku(input: {
  sku: string;
  events: DemandEvent[];
  weeks?: number;
  horizon?: number;
  fallbackWeeklyBaseline?: number;
  now?: Date;
  alpha?: number;
  beta?: number;
}): ForecastResult {
  const weeks = input.weeks ?? 12;
  const horizon = input.horizon ?? 4;
  const alpha = input.alpha ?? 0.4;
  const beta = input.beta ?? 0.2;

  let history = buildWeeklyDemand(input.events, weeks, input.now);
  let source: ForecastResult['source'] = 'orders';
  const nonZeroWeeks = history.filter((v) => v > 0).length;
  if (nonZeroWeeks < 4) {
    const realTotal = history.reduce((a, b) => a + b, 0);
    const baseline = input.fallbackWeeklyBaseline ?? Math.max(10, realTotal / Math.max(1, nonZeroWeeks));
    history = synthesizeWeeklyDemand(input.sku, baseline, weeks);
    source = 'synthetic-demo';
  }

  const holdout = Math.min(4, Math.max(1, Math.floor(history.length / 3)));
  const train = history.slice(0, history.length - holdout);
  const actual = history.slice(history.length - holdout);
  const predicted = holtForecast(train, holdout, alpha, beta).forecast;

  const full = holtForecast(history, horizon, alpha, beta);
  const avg = full.forecast.reduce((a, b) => a + b, 0) / Math.max(1, full.forecast.length);

  return {
    sku: input.sku,
    source,
    history,
    fitted: full.fitted,
    forecast: full.forecast,
    backtest: { predicted, actual, mape: mape(actual, predicted) },
    avgWeeklyForecast: round2(avg),
    level: full.level,
    trend: full.trend,
    alpha,
    beta,
  };
}

/* ------------------------------------------------------------------------ */
/* 2. Auto-reorder                                                           */
/* ------------------------------------------------------------------------ */

export interface ReorderInput {
  sku: string;
  currentStock: number;
  onOrder: number;
  reorderPoint: number;
  safetyStock: number;
  leadTimeDays: number;
  avgWeeklyForecast: number;
  /** Round suggested quantities up to this case size. */
  caseSize?: number;
}

export interface ReorderSuggestion {
  sku: string;
  needsReorder: boolean;
  availablePosition: number;
  leadTimeDemand: number;
  targetStock: number;
  suggestedQty: number;
  reason: string;
}

/**
 * Reorder when (on hand + already on order) <= reorder point.
 * Target = demand over lead time + one weekly review cycle + safety stock.
 */
export function suggestReorder(input: ReorderInput): ReorderSuggestion {
  const caseSize = Math.max(1, input.caseSize ?? 10);
  const dailyDemand = Math.max(0, input.avgWeeklyForecast) / 7;
  const leadTimeDemand = Math.ceil(dailyDemand * Math.max(0, input.leadTimeDays));
  const reviewCycleDemand = Math.ceil(dailyDemand * 7);
  const targetStock = Math.max(input.reorderPoint, leadTimeDemand + reviewCycleDemand + input.safetyStock);
  const availablePosition = input.currentStock + input.onOrder;
  const needsReorder = availablePosition <= input.reorderPoint;

  let suggestedQty = 0;
  if (needsReorder) {
    const gap = Math.max(0, targetStock - availablePosition);
    suggestedQty = Math.max(caseSize, Math.ceil(gap / caseSize) * caseSize);
  }

  const reason = needsReorder
    ? `Position ${availablePosition} ≤ reorder point ${input.reorderPoint}. Lead-time demand ${leadTimeDemand} + review ${reviewCycleDemand} + safety ${input.safetyStock} → target ${targetStock}.`
    : `Position ${availablePosition} above reorder point ${input.reorderPoint}.`;

  return { sku: input.sku, needsReorder, availablePosition, leadTimeDemand, targetStock, suggestedQty, reason };
}

/* ------------------------------------------------------------------------ */
/* 3. Clearance discounts for aging / near-expiry stock                      */
/* ------------------------------------------------------------------------ */

export interface DiscountRule {
  minAgeDays: number;
  maxAgeDays: number;
  discountPercent: number;
  description: string;
}

/** Mirrors database/seed.sql discount_rules. */
export const DEFAULT_DISCOUNT_RULES: DiscountRule[] = [
  { minAgeDays: 0, maxAgeDays: 30, discountPercent: 0, description: 'Standard Fresh Stock' },
  { minAgeDays: 31, maxAgeDays: 60, discountPercent: 5, description: '5% Aging Stock Incentive' },
  { minAgeDays: 61, maxAgeDays: 90, discountPercent: 12, description: '12% Fast Clearance Coupon' },
  { minAgeDays: 91, maxAgeDays: 9999, discountPercent: 20, description: '20% Critical Aging Clearance' },
];

/** Near-expiry overrides: whichever discount is larger (age or expiry) wins. */
export const EXPIRY_DISCOUNT_RULES = [
  { maxDaysToExpiry: 30, discountPercent: 25, description: 'Expires within 30 days' },
  { maxDaysToExpiry: 60, discountPercent: 10, description: 'Expires within 60 days' },
];

export interface StockBatchInput {
  id: string;
  sku: string;
  quantity: number;
  receivedDate: string | Date;
  expiryDate?: string | Date | null;
}

export interface BatchClearance extends StockBatchInput {
  ageDays: number;
  daysToExpiry: number | null;
  discountPercent: number;
  reason: string;
}

export function evaluateBatch(
  batch: StockBatchInput,
  rules: DiscountRule[] = DEFAULT_DISCOUNT_RULES,
  now: Date = new Date()
): BatchClearance {
  const ageDays = Math.max(0, Math.floor((now.getTime() - new Date(batch.receivedDate).getTime()) / DAY_MS));
  const daysToExpiry = batch.expiryDate
    ? Math.floor((new Date(batch.expiryDate).getTime() - now.getTime()) / DAY_MS)
    : null;

  let discountPercent = 0;
  let reason = 'Fresh stock';
  const ageRule = rules.find((r) => ageDays >= r.minAgeDays && ageDays <= r.maxAgeDays);
  if (ageRule && ageRule.discountPercent > 0) {
    discountPercent = ageRule.discountPercent;
    reason = `${ageRule.description} (${ageDays} days in warehouse)`;
  }
  if (daysToExpiry !== null) {
    if (daysToExpiry < 0) {
      return { ...batch, ageDays, daysToExpiry, discountPercent: 0, reason: 'Expired — quarantine, do not sell' };
    }
    for (const er of EXPIRY_DISCOUNT_RULES) {
      if (daysToExpiry <= er.maxDaysToExpiry && er.discountPercent > discountPercent) {
        discountPercent = er.discountPercent;
        reason = `${er.description} (${daysToExpiry} days left)`;
        break;
      }
    }
  }
  return { ...batch, ageDays, daysToExpiry, discountPercent, reason };
}

/** FEFO pick order: earliest expiry first, then oldest receipt. Expired batches are excluded. */
export function fefoOrder(batches: BatchClearance[]): BatchClearance[] {
  return batches
    .filter((b) => b.quantity > 0 && (b.daysToExpiry === null || b.daysToExpiry >= 0))
    .sort((a, b) => {
      const ea = a.daysToExpiry ?? Number.MAX_SAFE_INTEGER;
      const eb = b.daysToExpiry ?? Number.MAX_SAFE_INTEGER;
      if (ea !== eb) return ea - eb;
      return b.ageDays - a.ageDays;
    });
}

export interface ClearancePricedLine {
  sku: string;
  quantity: number;
  listUnitPricePaise: number;
  subtotalPaise: number;
  effectiveUnitPricePaise: number;
  discountedUnits: number;
  savingsPaise: number;
}

/**
 * Prices a line by walking batches in FEFO order: units drawn from a discounted
 * batch get that batch's discount; the rest are billed at list price.
 */
export function priceLineWithClearance(input: {
  sku: string;
  quantity: number;
  listUnitPrice: number;
  batches: StockBatchInput[];
  rules?: DiscountRule[];
  now?: Date;
}): ClearancePricedLine {
  const listPaise = toPaise(input.listUnitPrice);
  const evaluated = fefoOrder(
    input.batches.filter((b) => b.sku === input.sku).map((b) => evaluateBatch(b, input.rules, input.now))
  );
  let remaining = input.quantity;
  let subtotal = 0;
  let discountedUnits = 0;
  for (const b of evaluated) {
    if (remaining <= 0) break;
    const take = Math.min(remaining, b.quantity);
    const unit = Math.round((listPaise * (100 - b.discountPercent)) / 100);
    subtotal += unit * take;
    if (b.discountPercent > 0) discountedUnits += take;
    remaining -= take;
  }
  subtotal += remaining * listPaise;
  const listTotal = listPaise * input.quantity;
  return {
    sku: input.sku,
    quantity: input.quantity,
    listUnitPricePaise: listPaise,
    subtotalPaise: subtotal,
    effectiveUnitPricePaise: input.quantity > 0 ? Math.round(subtotal / input.quantity) : listPaise,
    discountedUnits,
    savingsPaise: listTotal - subtotal,
  };
}

export interface ClearanceOffer {
  sku: string;
  batchId: string;
  quantity: number;
  ageDays: number;
  daysToExpiry: number | null;
  discountPercent: number;
  listUnitPrice: number;
  clearanceUnitPrice: number;
  reason: string;
}

export function buildClearanceOffers(
  products: { sku: string; unitPrice: number }[],
  batches: StockBatchInput[],
  rules: DiscountRule[] = DEFAULT_DISCOUNT_RULES,
  now: Date = new Date()
): { offers: ClearanceOffer[]; batches: BatchClearance[] } {
  const evaluated = batches.map((b) => evaluateBatch(b, rules, now));
  const offers: ClearanceOffer[] = [];
  for (const b of evaluated) {
    if (b.discountPercent <= 0 || b.quantity <= 0) continue;
    const prod = products.find((p) => p.sku === b.sku);
    if (!prod) continue;
    offers.push({
      sku: b.sku,
      batchId: b.id,
      quantity: b.quantity,
      ageDays: b.ageDays,
      daysToExpiry: b.daysToExpiry,
      discountPercent: b.discountPercent,
      listUnitPrice: prod.unitPrice,
      clearanceUnitPrice: round2((prod.unitPrice * (100 - b.discountPercent)) / 100),
      reason: b.reason,
    });
  }
  offers.sort((a, b) => b.discountPercent - a.discountPercent);
  return { offers, batches: evaluated };
}

/* ------------------------------------------------------------------------ */
/* 4. Receivables ageing, reminders and UPI links                            */
/* ------------------------------------------------------------------------ */

export type AgeingBucket = 'not_due' | '1_30' | '31_60' | '61_90' | '90_plus';

export const AGEING_BUCKET_LABELS: Record<AgeingBucket, string> = {
  not_due: 'Not yet due',
  '1_30': '1–30 days',
  '31_60': '31–60 days',
  '61_90': '61–90 days',
  '90_plus': '90+ days',
};

export interface ReceivableInvoice {
  id: string;
  retailerId: string;
  retailerName: string;
  amount: number;
  status: string;
  dueDate: string;
  phone?: string;
}

export type ReminderTier = 'none' | 'gentle' | 'firm' | 'final';

export interface AgedInvoice extends ReceivableInvoice {
  daysPastDue: number;
  bucket: AgeingBucket;
  reminderTier: ReminderTier;
}

export function bucketFor(daysPastDue: number): AgeingBucket {
  if (daysPastDue <= 0) return 'not_due';
  if (daysPastDue <= 30) return '1_30';
  if (daysPastDue <= 60) return '31_60';
  if (daysPastDue <= 90) return '61_90';
  return '90_plus';
}

export function reminderTierFor(daysPastDue: number): ReminderTier {
  if (daysPastDue < -3) return 'none';
  if (daysPastDue <= 15) return 'gentle';
  if (daysPastDue <= 45) return 'firm';
  return 'final';
}

export interface ReceivablesReport {
  totalOutstanding: number;
  totals: Record<AgeingBucket, number>;
  byRetailer: { retailerId: string; retailerName: string; total: number; oldestDaysPastDue: number; buckets: Record<AgeingBucket, number> }[];
  invoices: AgedInvoice[];
}

function emptyBuckets(): Record<AgeingBucket, number> {
  return { not_due: 0, '1_30': 0, '31_60': 0, '61_90': 0, '90_plus': 0 };
}

export function buildReceivablesReport(invoices: ReceivableInvoice[], now: Date = new Date()): ReceivablesReport {
  const open = invoices.filter((i) => i.status !== 'paid');
  const totals = emptyBuckets();
  const retailerMap = new Map<string, ReceivablesReport['byRetailer'][number]>();
  const aged: AgedInvoice[] = open.map((inv) => {
    const due = new Date(inv.dueDate);
    const dueDay = Date.UTC(due.getUTCFullYear(), due.getUTCMonth(), due.getUTCDate());
    const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
    const daysPastDue = Math.floor((today - dueDay) / DAY_MS);
    const bucket = bucketFor(daysPastDue);
    totals[bucket] = round2(totals[bucket] + inv.amount);
    const r = retailerMap.get(inv.retailerId) || {
      retailerId: inv.retailerId,
      retailerName: inv.retailerName,
      total: 0,
      oldestDaysPastDue: Number.NEGATIVE_INFINITY,
      buckets: emptyBuckets(),
    };
    r.total = round2(r.total + inv.amount);
    r.buckets[bucket] = round2(r.buckets[bucket] + inv.amount);
    r.oldestDaysPastDue = Math.max(r.oldestDaysPastDue, daysPastDue);
    retailerMap.set(inv.retailerId, r);
    return { ...inv, daysPastDue, bucket, reminderTier: reminderTierFor(daysPastDue) };
  });
  aged.sort((a, b) => b.daysPastDue - a.daysPastDue);
  const byRetailer = Array.from(retailerMap.values()).sort((a, b) => b.total - a.total);
  const totalOutstanding = round2(aged.reduce((s, i) => s + i.amount, 0));
  return { totalOutstanding, totals, byRetailer, invoices: aged };
}

/**
 * Builds a standard UPI deep link (NPCI `upi://pay` format). The default payee
 * is a non-routable demo VPA so nothing can actually be paid from the demo.
 */
export function buildUpiLink(input: { payeeVpa: string; payeeName: string; amount: number; invoiceId: string }): string {
  const params = [
    ['pa', input.payeeVpa],
    ['pn', input.payeeName],
    ['am', input.amount.toFixed(2)],
    ['cu', 'INR'],
    ['tn', `Invoice ${input.invoiceId}`],
    ['tr', input.invoiceId],
  ];
  return 'upi://pay?' + params.map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&');
}

export function buildReminderMessage(inv: AgedInvoice, distributorName: string, upiLink: string): string {
  const amount = `₹${inv.amount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const when =
    inv.daysPastDue <= 0
      ? `is due on ${inv.dueDate}`
      : `was due on ${inv.dueDate} (${inv.daysPastDue} day${inv.daysPastDue === 1 ? '' : 's'} overdue)`;
  switch (inv.reminderTier) {
    case 'final':
      return `FINAL REMINDER — ${inv.retailerName}: invoice ${inv.id} for ${amount} ${when}. New dispatches are on hold until this is cleared. Pay now: ${upiLink} — ${distributorName}`;
    case 'firm':
      return `Reminder — ${inv.retailerName}: invoice ${inv.id} for ${amount} ${when}. Please clear it this week to keep your credit line active. Pay: ${upiLink} — ${distributorName}`;
    default:
      return `Hi ${inv.retailerName}, a friendly reminder that invoice ${inv.id} for ${amount} ${when}. Pay via UPI: ${upiLink} — ${distributorName}`;
  }
}

/* ------------------------------------------------------------------------ */
/* 5. WhatsApp-style order parsing                                           */
/* ------------------------------------------------------------------------ */

export interface CatalogItem {
  sku: string;
  name: string;
  aliases?: string[];
}

export interface ParsedOrderLine {
  raw: string;
  quantity: number | null;
  sku: string | null;
  productName: string | null;
  confidence: number;
  alternatives: { sku: string; productName: string; confidence: number }[];
}

export interface ParsedOrderMessage {
  lines: ParsedOrderLine[];
  matchedCount: number;
  needsReviewCount: number;
}

const NUMBER_WORDS: Record<string, number> = {
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  eleven: 11, twelve: 12, fifteen: 15, twenty: 20, thirty: 30, forty: 40, fifty: 50, hundred: 100,
  ek: 1, do: 2, teen: 3, char: 4, paanch: 5, panch: 5, das: 10, bees: 20, pachas: 50, sau: 100,
  dozen: 12, darjan: 12,
};

const FILLER = new Set([
  'hi', 'hello', 'sir', 'ji', 'bhai', 'bhaiya', 'please', 'pls', 'plz', 'send', 'need', 'want', 'order',
  'bhejo', 'bhej', 'dena', 'do', 'chahiye', 'kal', 'tak', 'aaj', 'today', 'tomorrow', 'urgent', 'asap',
  'of', 'the', 'a', 'an', 'for', 'me', 'us', 'more', 'also', 'aur', 'and', 'thanks', 'thank', 'you',
  'pcs', 'pc', 'piece', 'pieces', 'nos', 'no', 'units', 'unit', 'packs', 'pack', 'pkt', 'pkts', 'packets',
  'box', 'boxes', 'case', 'cases', 'cartons', 'carton', 'qty', 'quantity', 'x', 'bottles', 'bottle',
  'jars', 'jar', 'strips', 'strip', 'cans', 'can', 'bags', 'bag',
]);

const SIZE_UNIT = /^(\d+(?:\.\d+)?)(g|gm|gms|kg|ml|l|ltr|mg|s)$/;

function normalise(text: string): string {
  return text
    .toLowerCase()
    .replace(/[%()[\]{}"'`*_~]/g, ' ')
    .replace(/(\d)\s+(g|gm|gms|kg|ml|ltr|mg)\b/g, '$1$2')
    .replace(/[^a-z0-9.\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  const dp = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = dp[j];
      dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = tmp;
    }
  }
  return dp[b.length];
}

function tokenMatches(token: string, target: string): number {
  if (token === target) return 1;
  if (token.length >= 3 && target.startsWith(token)) return 0.85;
  if (token.length >= 4 && target.length >= 4 && levenshtein(token, target) <= (token.length >= 7 ? 2 : 1)) return 0.75;
  return 0;
}

/** Splits a chat message into candidate order lines. */
export function splitOrderMessage(text: string): string[] {
  return text
    .split(/\n|,|;|\+|&|\band\b|\baur\b/i)
    .map((s) => s.trim())
    .filter((s) => /[a-z]/i.test(s));
}

function extractQuantity(tokens: string[]): { quantity: number | null; rest: string[] } {
  let quantity: number | null = null;
  const rest: string[] = [];
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    if (SIZE_UNIT.test(t)) {
      rest.push(t);
      continue;
    }
    const xMatch = /^x(\d+)$/.exec(t) || /^(\d+)x$/.exec(t);
    if (quantity === null && xMatch) {
      quantity = Number(xMatch[1]);
      continue;
    }
    if (quantity === null && /^\d+$/.test(t)) {
      const next = tokens[i + 1];
      const n = Number(t);
      if (next === 'dozen' || next === 'darjan') {
        quantity = n * 12;
        i++;
      } else {
        quantity = n;
      }
      continue;
    }
    if (quantity === null && NUMBER_WORDS[t] !== undefined && !(t === 'do' && i > 0)) {
      const next = tokens[i + 1];
      quantity = NUMBER_WORDS[t] * (next === 'dozen' || next === 'darjan' ? 12 : 1);
      if (next === 'dozen' || next === 'darjan') i++;
      continue;
    }
    rest.push(t);
  }
  return { quantity, rest };
}

function scoreProduct(queryTokens: string[], item: CatalogItem): number {
  const words = new Set<string>();
  for (const src of [item.name, item.sku.replace(/-/g, ' '), ...(item.aliases || [])]) {
    for (const w of normalise(src).split(' ')) if (w) words.add(w);
  }
  const targets = Array.from(words);
  if (queryTokens.length === 0) return 0;
  let total = 0;
  let sizeBonus = 0;
  for (const q of queryTokens) {
    let best = 0;
    for (const w of targets) best = Math.max(best, tokenMatches(q, w));
    if (SIZE_UNIT.test(q)) {
      if (best === 1) sizeBonus += 0.15;
      continue; // sizes alone never identify a product
    }
    total += best;
  }
  const meaningful = queryTokens.filter((q) => !SIZE_UNIT.test(q)).length;
  if (meaningful === 0) return 0;
  return Math.min(1, total / meaningful + sizeBonus);
}

export function parseOrderMessage(text: string, catalog: CatalogItem[]): ParsedOrderMessage {
  const lines: ParsedOrderLine[] = [];
  for (const raw of splitOrderMessage(text)) {
    const tokens = normalise(raw).split(' ').filter(Boolean);
    const { quantity, rest } = extractQuantity(tokens);
    const query = rest.filter((t) => !FILLER.has(t) && !/^\d+$/.test(t));
    if (query.length === 0) continue;
    const ranked = catalog
      .map((item) => ({ sku: item.sku, productName: item.name, confidence: round2(scoreProduct(query, item)) }))
      .filter((r) => r.confidence > 0)
      .sort((a, b) => b.confidence - a.confidence);
    const best = ranked[0];
    const accepted = best && best.confidence >= 0.5;
    lines.push({
      raw,
      quantity,
      sku: accepted ? best.sku : null,
      productName: accepted ? best.productName : null,
      confidence: best ? best.confidence : 0,
      alternatives: ranked.slice(accepted ? 1 : 0, 4),
    });
  }
  const matchedCount = lines.filter((l) => l.sku && l.quantity).length;
  return { lines, matchedCount, needsReviewCount: lines.length - matchedCount };
}
