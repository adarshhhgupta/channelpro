import { Gbdt, trainGbdt } from './gbdt';
import { mean, std, sum } from './math';

/**
 * Weekly demand forecasting and reorder advice.
 *
 * Every product is different (steady sellers, slow movers, trends), so several models compete on the
 * product's own past: we stand at earlier weeks, forecast, and compare with what really sold
 * (rolling-origin backtest). A boosted-tree model is trained across all products, which helps those
 * with little history of their own. Safety stock comes from how wrong the forecasts really were
 * (conformal prediction), not from assuming errors follow a bell curve.
 */
export const HORIZON = 4;
const MAX_WEEKS = 78;
const MIN_WEEKS = 6;
const SERVICE_LEVEL = 0.95;

export interface ForecastInput {
  today: string;
  products: { id: string; stock: number; onOrder: number; leadDays: number; reorderLevel: number }[];
  /** One row per product per order. */
  sales: { productId: string; date: string; qty: number }[];
}
export interface ProductForecast {
  productId: string;
  history: number[];
  forecast: number[];
  /** Range expected to contain actual weekly demand about 80% of the time. */
  low: number[];
  high: number[];
  model: string;
  /** Percent error on past weeks the model had not seen; null when there is too little history. */
  errorPct: number | null;
  /** The same measure for "next week = last week". */
  naiveErrorPct: number | null;
  confidence: 'good' | 'fair' | 'low';
  weeksOfHistory: number;
  dailyDemand: number;
  daysOfCover: number | null;
  safetyStock: number;
  reorderPoint: number;
  suggestedQty: number;
  reason: string;
}
export interface ForecastReport {
  products: ProductForecast[];
  overall: { errorPct: number | null; naiveErrorPct: number | null; backtests: number };
  weeks: number;
}

type Model = (s: number[]) => number[];
const flat = (v: number) => new Array<number>(HORIZON).fill(Math.max(0, v));

/* ---- Classical models ---- */

const naive: Model = (s) => flat(s[s.length - 1]);
const movingAverage: Model = (s) => flat(mean(s.slice(-6)));

function sesLevel(s: number[], a: number): { level: number; sse: number } {
  let level = mean(s.slice(0, 3));
  let sse = 0;
  for (const v of s) {
    sse += (v - level) ** 2;
    level += a * (v - level);
  }
  return { level, sse };
}
const ses: Model = (s) => flat([0.1, 0.2, 0.3, 0.45, 0.6].map((a) => sesLevel(s, a)).reduce((b, x) => (x.sse < b.sse ? x : b)).level);

/** Holt's method with a damped trend: follows growth without extrapolating it for ever. */
const dampedTrend: Model = (s) => {
  let best = { sse: Infinity, f: flat(0) };
  for (const a of [0.15, 0.3, 0.5]) {
    for (const b of [0.05, 0.15, 0.3]) {
      const phi = 0.88;
      let level = mean(s.slice(0, 3));
      let trend = 0;
      let sse = 0;
      for (const v of s) {
        const pred = level + phi * trend;
        sse += (v - pred) ** 2;
        const prev = level;
        level = a * v + (1 - a) * pred;
        trend = b * (level - prev) + (1 - b) * phi * trend;
      }
      if (sse < best.sse) {
        let damp = 0;
        best = { sse, f: Array.from({ length: HORIZON }, (_, h) => { damp += phi ** (h + 1); return Math.max(0, level + damp * trend); }) };
      }
    }
  }
  return best.f;
};

/** Teunter-Syntetos-Babai: for items that sell only now and then. Tracks how often and how much apart. */
const intermittent: Model = (s) => {
  const sales = s.filter((v) => v > 0);
  if (!sales.length) return flat(0);
  let p = sales.length / s.length;
  let z = mean(sales.slice(0, 3));
  for (const v of s) {
    p += 0.12 * ((v > 0 ? 1 : 0) - p);
    if (v > 0) z += 0.15 * (v - z);
  }
  return flat(p * z);
};

/** Simplest first: a more complex model must clearly win to be chosen. */
const CLASSICAL: [string, Model][] = [
  ['Moving average', movingAverage],
  ['Exponential smoothing', ses],
  ['Damped trend', dampedTrend],
  ['Intermittent demand (TSB)', intermittent],
];
const BOOSTED = 'Boosted trees';
const BLEND = 'Blend';

/* ---- Global boosted-tree model ---- */

const scaleOf = (s: number[]) => Math.max(1, mean(s.slice(-12)));
/** What the model sees at the end of `s`, relative to the product's own size so all products compare. */
function features(s: number[], h: number, week: number): number[] {
  const k = scaleOf(s);
  const lag = (i: number) => (s[s.length - i] ?? mean(s)) / k;
  const m4 = mean(s.slice(-4)) / k;
  const m12 = mean(s.slice(-12)) / k;
  let since = 0;
  while (since < 12 && since < s.length && s[s.length - 1 - since] === 0) since += 1;
  const angle = (2 * Math.PI * (week + h)) / 52.18;
  return [lag(1), lag(2), lag(3), lag(4), m4, m12, m4 - m12, std(s.slice(-8)) / k, s.slice(-8).filter((v) => v === 0).length / 8, since, h, Math.sin(angle), Math.cos(angle), Math.log1p(k)];
}

function trainGlobal(series: number[][], upto: (s: number[]) => number, firstWeek: number): Gbdt | null {
  const X: number[][] = [];
  const y: number[] = [];
  for (const s of series) {
    const end = upto(s);
    const offset = firstWeek + (MAX_WEEKS - s.length);
    for (let t = 5; t < end; t++) {
      const past = s.slice(0, t);
      for (let h = 1; h <= HORIZON && t + h - 1 < end; h++) {
        X.push(features(past, h, offset + t));
        y.push(Math.min(6, s[t + h - 1] / scaleOf(past)));
      }
    }
  }
  if (X.length < 150) return null;
  // Keep the newest behaviour when there is more data than a small server should chew on.
  const step = Math.max(1, Math.ceil(X.length / 24_000));
  return trainGbdt(step === 1 ? X : X.filter((_, i) => i % step === 0), step === 1 ? y : y.filter((_, i) => i % step === 0));
}

/* ---- Pipeline ---- */

const dayNo = (iso: string) => Math.floor(Date.parse(`${iso}T00:00:00Z`) / 86_400_000);

export function weeklySeries(input: ForecastInput): Map<string, number[]> {
  const today = dayNo(input.today);
  const buckets = new Map<string, Map<number, number>>();
  let oldest = 0;
  for (const s of input.sales) {
    // Weeks are full 7-day blocks ending yesterday, so a half-finished week never looks like a drop.
    const ago = Math.floor((today - 1 - dayNo(s.date)) / 7);
    if (ago < 0 || ago >= MAX_WEEKS) continue;
    oldest = Math.max(oldest, ago);
    const m = buckets.get(s.productId) || new Map<number, number>();
    m.set(ago, (m.get(ago) || 0) + s.qty);
    buckets.set(s.productId, m);
  }
  const out = new Map<string, number[]>();
  for (const p of input.products) {
    const m = buckets.get(p.id);
    if (!m) {
      out.set(p.id, []);
      continue;
    }
    const first = Math.max(...m.keys());
    out.set(p.id, Array.from({ length: first + 1 }, (_, i) => m.get(first - i) || 0));
  }
  return out;
}

interface Trial {
  actual: number[];
  scale: number;
  by: Map<string, number[]>;
}
const wape = (trials: Trial[], model: string): number => {
  let err = 0;
  let total = 0;
  for (const t of trials) {
    const f = t.by.get(model) as number[];
    t.actual.forEach((a, i) => {
      err += Math.abs(a - f[i]);
      total += a;
    });
  }
  return total > 0 ? err / total : Infinity;
};
function choose(trials: Trial[], names: string[]): string {
  let best = names[0];
  let score = wape(trials, best);
  for (const n of names.slice(1)) {
    const s = wape(trials, n);
    if (s < score * 0.97) {
      best = n;
      score = s;
    }
  }
  return best;
}

/** Smallest value that covers `level` of the errors, with the finite-sample correction. */
export function conformalQuantile(errors: number[], level: number): number {
  if (!errors.length) return 0;
  const s = [...errors].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.ceil((s.length + 1) * level) - 1)];
}

export function forecastDemand(input: ForecastInput): ForecastReport {
  const series = weeklySeries(input);
  const usable = [...series.values()].filter((s) => s.length >= MIN_WEEKS);
  const firstWeek = Math.floor(dayNo(input.today) / 7) - MAX_WEEKS;
  const origins = (s: number[]) => Math.min(10, s.length - 5);
  // For the backtest the shared model may only learn from weeks before the first test week.
  const testModel = trainGlobal(usable, (s) => s.length - origins(s), firstWeek);
  const liveModel = trainGlobal(usable, (s) => s.length, firstWeek);

  const run = (s: number[], global: Gbdt | null, week: number): Map<string, number[]> => {
    const by = new Map<string, number[]>([['Naive', naive(s)]]);
    for (const [name, m] of CLASSICAL) by.set(name, m(s));
    if (global) {
      const k = scaleOf(s);
      const g = Array.from({ length: HORIZON }, (_, i) => Math.max(0, global.predict(features(s, i + 1, week)) * k));
      by.set(BOOSTED, g);
      const e = by.get('Exponential smoothing') as number[];
      by.set(BLEND, g.map((v, i) => (v + e[i]) / 2));
    }
    return by;
  };
  // "Same as last week" competes too: sometimes nothing beats it, and then it should be used.
  const names = [...CLASSICAL.map(([n]) => n), 'Naive', ...(liveModel && testModel ? [BOOSTED, BLEND] : [])];

  const trialsOf = new Map<string, Trial[]>();
  const modelOf = new Map<string, string>();
  const honest = new Map<string, { model: string; trials: Trial[] }>();
  for (const [id, s] of series) {
    if (s.length < MIN_WEEKS) continue;
    const trials: Trial[] = [];
    for (let o = s.length - origins(s); o < s.length; o++) {
      const past = s.slice(0, o);
      trials.push({ actual: s.slice(o, o + HORIZON), scale: scaleOf(past), by: run(past, testModel, firstWeek + MAX_WEEKS - s.length + o) });
    }
    trialsOf.set(id, trials);
    modelOf.set(id, choose(trials, names));
    // Reporting the error of a model picked on the same weeks would flatter it. Pick on the older
    // half of the tests, measure on the newer half.
    const cut = Math.floor(trials.length / 2);
    if (cut >= 2) honest.set(id, { model: choose(trials.slice(0, cut), names), trials: trials.slice(cut) });
  }

  // Forecast errors relative to product size, pooled across products: one product rarely has enough.
  const weekErr: number[] = [];
  const cumErr: number[][] = Array.from({ length: HORIZON }, () => []);
  for (const [id, trials] of trialsOf) {
    const m = modelOf.get(id) as string;
    for (const t of trials) {
      const f = t.by.get(m) as number[];
      let c = 0;
      t.actual.forEach((a, i) => {
        c += a - f[i];
        weekErr.push(Math.abs(a - f[i]) / t.scale);
        cumErr[i].push(c / t.scale);
      });
    }
  }
  const band = conformalQuantile(weekErr, 0.8);
  const pct = (x: number) => (Number.isFinite(x) ? Math.round(x * 1000) / 10 : null);

  let err = 0;
  let nErr = 0;
  let total = 0;
  let backtests = 0;
  const products = input.products.map((p): ProductForecast => {
    const s = series.get(p.id) || [];
    const model = modelOf.get(p.id);
    const h = honest.get(p.id);
    let forecast: number[];
    let label: string;
    if (model) {
      forecast = run(s, liveModel, firstWeek + MAX_WEEKS).get(model) as number[];
      label = model === 'Naive' ? 'Same as last week' : model;
    } else if (s.length) {
      forecast = flat(sum(s) / s.length);
      label = 'Average so far';
    } else {
      forecast = flat(0);
      label = 'No sales yet';
    }
    if (h) {
      for (const t of h.trials) {
        const f = t.by.get(h.model) as number[];
        const n = t.by.get('Naive') as number[];
        t.actual.forEach((a, i) => {
          err += Math.abs(a - f[i]);
          nErr += Math.abs(a - n[i]);
          total += a;
          backtests += 1;
        });
      }
    }
    const scale = scaleOf(s);
    const daily = mean(forecast) / 7;
    // Stock must last until the goods ordered next week arrive: lead time plus a one-week review.
    const coverDays = Math.max(1, p.leadDays) + 7;
    const weeks = Math.min(HORIZON, Math.max(1, Math.ceil(p.leadDays / 7)));
    const errors = cumErr[weeks - 1];
    const safety = s.length ? Math.ceil(Math.max(0, errors.length >= 20 ? conformalQuantile(errors, SERVICE_LEVEL) * scale : 1.65 * std(s) * Math.sqrt(weeks))) : 0;
    const position = p.stock + p.onOrder;
    const reorderPoint = Math.max(p.reorderLevel, Math.ceil(daily * Math.max(1, p.leadDays)) + safety);
    const target = Math.max(p.reorderLevel, Math.ceil(daily * coverDays) + safety);
    const suggestedQty = daily > 0 || p.reorderLevel > 0 ? (position <= reorderPoint ? Math.max(0, target - position) : 0) : 0;
    const e = h ? pct(wape(h.trials, h.model)) : null;
    return {
      productId: p.id,
      history: s.slice(-16),
      forecast: forecast.map((v) => Math.round(v)),
      low: forecast.map((v) => Math.max(0, Math.round(v - band * scale))),
      high: forecast.map((v) => Math.round(v + band * scale)),
      model: label,
      errorPct: e,
      naiveErrorPct: h ? pct(wape(h.trials, 'Naive')) : null,
      confidence: e === null ? 'low' : e <= 35 ? 'good' : e <= 65 ? 'fair' : 'low',
      weeksOfHistory: s.length,
      dailyDemand: Math.round(daily * 10) / 10,
      daysOfCover: daily > 0 ? Math.round((p.stock / daily) * 10) / 10 : null,
      safetyStock: safety,
      reorderPoint,
      suggestedQty,
      reason:
        suggestedQty > 0
          ? `${p.stock} free to sell${p.onOrder ? ` and ${p.onOrder} on order` : ''}, selling about ${Math.round(daily * 7)} a week. Supplier takes ${p.leadDays} days, so reorder at ${reorderPoint}.`
          : daily > 0
          ? `Enough stock for now. Reorder when it falls to ${reorderPoint}.`
          : 'No recent sales to forecast from.',
    };
  });
  return { products, overall: { errorPct: total ? pct(err / total) : null, naiveErrorPct: total ? pct(nErr / total) : null, backtests }, weeks: Math.max(0, ...[...series.values()].map((s) => s.length)) };
}
