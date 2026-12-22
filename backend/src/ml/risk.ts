import { isolationForest } from './isolationForest';
import { mean, median, robustZ, std, sum } from './math';

export interface RiskInput {
  today: string;
  shops: { id: string; name: string; creditLimit: number }[];
  orders: { id: string; number: string; shopId: string; date: string; total: number; units: number; lines: { product: string; qty: number }[]; status: string }[];
  adjustments: { id: string; at: string; by: string; product: string; delta: number; value: number; reason: string }[];
  cash: { by: string; shop: string; amount: number; date: string }[];
  /** settledOn is the day the bill was paid in full, or null. */
  bills: { id: string; number: string; shopId: string; date: string; dueDate: string; amount: number; outstanding: number; settledOn: string | null }[];
}
export interface Alert {
  id: string;
  kind: 'order' | 'stock' | 'cash';
  severity: 'high' | 'medium';
  title: string;
  why: string[];
  date: string;
}
export interface ShopRisk {
  shopId: string;
  name: string;
  outstanding: number;
  /** Chance that this shop's open bills are paid late, 0 to 1. */
  lateChance: number;
  level: 'high' | 'medium' | 'low';
  why: string;
}
export interface RiskReport {
  alerts: Alert[];
  shops: ShopRisk[];
  model: { kind: 'learned' | 'average'; bills: number; auc: number | null };
}

const day = (iso: string) => Math.floor(Date.parse(`${iso.slice(0, 10)}T00:00:00Z`) / 86_400_000);
const inr = (paise: number) => `₹${Math.round(paise / 100).toLocaleString('en-IN')}`;

/* ------------------------------- Anomalies ------------------------------- */

function orderAlerts(input: RiskInput): Alert[] {
  const orders = [...input.orders].filter((o) => o.status !== 'cancelled').sort((a, b) => a.date.localeCompare(b.date));
  const productQty = new Map<string, number[]>();
  for (const o of orders) for (const l of o.lines) productQty.set(l.product, [...(productQty.get(l.product) || []), l.qty]);
  const byShop = new Map<string, typeof orders>();
  for (const o of orders) byShop.set(o.shopId, [...(byShop.get(o.shopId) || []), o]);

  const rows = orders.map((o) => {
    const mine = (byShop.get(o.shopId) as typeof orders).filter((x) => x.id !== o.id);
    const base = mine.length >= 4 ? mine : orders;
    const logs = base.map((x) => Math.log(Math.max(1, x.total)));
    const top = o.lines.reduce(
      (b, l) => {
        const z = robustZ(Math.log(l.qty), (productQty.get(l.product) as number[]).map(Math.log), 0.25);
        return z > b.z ? { z, l } : b;
      },
      { z: 0, l: null as { product: string; qty: number } | null }
    );
    return { o, own: mine.length >= 4, typical: median(base.map((x) => x.total)), size: robustZ(Math.log(Math.max(1, o.total)), logs, 0.25), top };
  });
  if (rows.length < 12) return [];
  const X = rows.map((r) => [r.size, r.top.z, r.o.lines.length]);
  const score = isolationForest(X);
  const since = day(input.today) - 30;
  const shopName = new Map(input.shops.map((s) => [s.id, s.name]));
  return rows
    .filter((r) => day(r.o.date) >= since)
    .map((r) => ({ r, s: score([r.size, r.top.z, r.o.lines.length]) }))
    // The forest finds the odd ones; the second test keeps only those we can explain in plain words.
    .filter(({ r, s }) => s > 0.55 && (r.size > 3 || r.top.z > 3))
    .map(({ r, s }) => {
      const why: string[] = [];
      if (r.size > 3) why.push(`${inr(r.o.total)} is ${(r.o.total / Math.max(1, r.typical)).toFixed(1)}× ${r.own ? "this shop's" : 'the'} usual order of ${inr(r.typical)}`);
      if (r.top.z > 3 && r.top.l) why.push(`${r.top.l.qty} × ${r.top.l.product}, usually about ${Math.round(median(productQty.get(r.top.l.product) as number[]))}`);
      return { id: `order_${r.o.id}`, kind: 'order' as const, severity: s > 0.7 ? ('high' as const) : ('medium' as const), title: `Unusual order ${r.o.number} from ${shopName.get(r.o.shopId) || 'a shop'}`, why, date: r.o.date };
    });
}

function stockAlerts(input: RiskInput): Alert[] {
  const losses = input.adjustments.filter((a) => a.delta < 0);
  const since = day(input.today) - 30;
  const values = losses.map((a) => Math.log(Math.max(1, a.value)));
  const people = new Map<string, number>();
  for (const a of losses) if (day(a.at) >= since) people.set(a.by, (people.get(a.by) || 0) + a.value);
  const totalLoss = sum([...people.values()]);
  const out: Alert[] = losses
    .filter((a) => day(a.at) >= since)
    .filter((a) => a.value >= 200_000 && (values.length < 8 ? a.value >= 1_000_000 : robustZ(Math.log(Math.max(1, a.value)), values, 0.3) > 2.5))
    .map((a) => ({ id: `stock_${a.id}`, kind: 'stock', severity: a.value >= 1_000_000 ? 'high' : 'medium', title: `${-a.delta} × ${a.product} written off by ${a.by}`, why: [`Worth ${inr(a.value)} at cost`, `Reason given: ${a.reason}`], date: a.at.slice(0, 10) }));
  for (const [by, v] of people) {
    if (people.size >= 2 && v > 0.7 * totalLoss && v >= 500_000) out.push({ id: `people_${by}`, kind: 'stock', severity: 'medium', title: `Most stock write-offs are by ${by}`, why: [`${inr(v)} of ${inr(totalLoss)} in the last 30 days`], date: input.today });
  }
  return out;
}

function cashAlerts(input: RiskInput): Alert[] {
  const by = new Map<string, { amount: number; oldest: string; n: number }>();
  for (const c of input.cash) {
    const cur = by.get(c.by) || { amount: 0, oldest: c.date, n: 0 };
    by.set(c.by, { amount: cur.amount + c.amount, oldest: c.date < cur.oldest ? c.date : cur.oldest, n: cur.n + 1 });
  }
  return [...by]
    .map(([name, v]) => ({ name, ...v, days: day(input.today) - day(v.oldest) }))
    .filter((v) => v.days >= 3)
    .map((v) => ({ id: `cash_${v.name}`, kind: 'cash' as const, severity: v.days >= 7 || v.amount >= 5_000_000 ? ('high' as const) : ('medium' as const), title: `${v.name} is holding ${inr(v.amount)} not yet deposited`, why: [`Oldest collection is ${v.days} days old`, `${v.n} collection${v.n > 1 ? 's' : ''} pending`], date: v.oldest }));
}

/* ------------------------------ Late payment ----------------------------- */

const GRACE = 3;

/** Logistic regression by Newton's method (IRLS) with an L2 penalty. Column 0 is the intercept. */
export function fitLogistic(X: number[][], y: number[], l2 = 1): number[] {
  const d = X[0].length;
  let w = new Array<number>(d).fill(0);
  for (let it = 0; it < 25; it++) {
    const H = Array.from({ length: d }, (_, i) => Array.from({ length: d }, (_, j) => (i === j && i > 0 ? l2 : i === j ? 1e-6 : 0)));
    const g = w.map((v, i) => (i > 0 ? -l2 * v : 0));
    X.forEach((x, k) => {
      const p = sigmoid(dot(w, x));
      const r = Math.max(1e-6, p * (1 - p));
      for (let i = 0; i < d; i++) {
        g[i] += (y[k] - p) * x[i];
        for (let j = 0; j < d; j++) H[i][j] += r * x[i] * x[j];
      }
    });
    const step = solve(H, g);
    w = w.map((v, i) => v + step[i]);
    if (Math.max(...step.map(Math.abs)) < 1e-6) break;
  }
  return w;
}
const dot = (a: number[], b: number[]) => a.reduce((t, v, i) => t + v * b[i], 0);
const sigmoid = (z: number) => 1 / (1 + Math.exp(-Math.max(-30, Math.min(30, z))));
/** Gaussian elimination with partial pivoting. */
function solve(A: number[][], b: number[]): number[] {
  const n = b.length;
  const M = A.map((r, i) => [...r, b[i]]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    [M[c], M[p]] = [M[p], M[c]];
    for (let r = c + 1; r < n; r++) {
      const f = M[r][c] / (M[c][c] || 1e-12);
      for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k];
    }
  }
  const x = new Array<number>(n).fill(0);
  for (let r = n - 1; r >= 0; r--) x[r] = (M[r][n] - sum(x.map((v, k) => (k > r ? M[r][k] * v : 0)))) / (M[r][r] || 1e-12);
  return x;
}

/** Chance that a random late bill scores above a random on-time one (0.5 = guessing). */
export function auc(scores: number[], y: number[]): number | null {
  const pos = scores.filter((_, i) => y[i] === 1);
  const neg = scores.filter((_, i) => y[i] === 0);
  if (!pos.length || !neg.length) return null;
  let wins = 0;
  for (const p of pos) for (const n of neg) wins += p > n ? 1 : p === n ? 0.5 : 0;
  return wins / (pos.length * neg.length);
}

function shopRisk(input: RiskInput): Pick<RiskReport, 'shops' | 'model'> {
  const today = day(input.today);
  const bills = [...input.bills].sort((a, b) => a.date.localeCompare(b.date));
  type Bill = (typeof bills)[number];
  /** Day the outcome became known, and whether it was late. null while the bill can still be on time. */
  const outcome = (b: Bill): { late: number; known: number } | null => {
    const limit = day(b.dueDate) + GRACE;
    if (b.settledOn && day(b.settledOn) <= limit) return { late: 0, known: day(b.settledOn) };
    return today > limit ? { late: 1, known: limit + 1 } : null;
  };
  const resolved = bills.map((b) => ({ b, o: outcome(b) })).filter((x): x is { b: Bill; o: { late: number; known: number } } => x.o !== null);
  const prior = resolved.length ? (sum(resolved.map((r) => r.o.late)) + 1) / (resolved.length + 4) : 0.25;
  const byShop = new Map<string, typeof resolved>();
  for (const r of resolved) byShop.set(r.b.shopId, [...(byShop.get(r.b.shopId) || []), r]);
  const limitOf = new Map(input.shops.map((s) => [s.id, s.creditLimit]));

  /** Only what was knowable on `asOf`, so the model is never shown the future. */
  const featuresAt = (shopId: string, amount: number, asOf: number) => {
    const past = (byShop.get(shopId) || []).filter((r) => r.o.known < asOf);
    const lates = sum(past.map((r) => r.o.late));
    const recent = past.slice(-3);
    const typical = median(past.map((r) => r.b.amount)) || amount;
    const limit = limitOf.get(shopId) || 0;
    return [1, (lates + 4 * prior) / (past.length + 4), recent.length ? mean(recent.map((r) => r.o.late)) : prior, Math.log(Math.max(1, amount) / Math.max(1, typical)), limit ? Math.min(2, amount / limit) : 0.5, Math.log1p(past.length)];
  };

  const X = resolved.map((r) => featuresAt(r.b.shopId, r.b.amount, day(r.b.date)));
  const y = resolved.map((r) => r.o.late);
  const lateCount = sum(y);
  const enough = resolved.length >= 60 && lateCount >= 10 && resolved.length - lateCount >= 10;
  let predict = (shopId: string, _amount: number) => featuresAt(shopId, 1, today)[1];
  let measured: number | null = null;
  if (enough) {
    const cut = Math.floor(X.length * 0.75);
    const fit = (rows: number[][], labels: number[]) => {
      const mu = rows[0].map((_, i) => (i ? mean(rows.map((r) => r[i])) : 0));
      const sd = rows[0].map((_, i) => (i ? std(rows.map((r) => r[i])) || 1 : 1));
      const z = (r: number[]) => r.map((v, i) => (v - mu[i]) / sd[i]);
      const w = fitLogistic(rows.map(z), labels);
      return (r: number[]) => sigmoid(dot(w, z(r)));
    };
    // Train on older bills, test on newer ones. Keep the model only if it beats the simple average.
    const trial = fit(X.slice(0, cut), y.slice(0, cut));
    const a = auc(X.slice(cut).map(trial), y.slice(cut));
    const simple = auc(X.slice(cut).map((r) => r[1]), y.slice(cut));
    if (a !== null && simple !== null && a >= simple && a > 0.55) {
      measured = Math.round(a * 100) / 100;
      const live = fit(X, y);
      predict = (shopId, amount) => live(featuresAt(shopId, amount, today));
    }
  }
  const shops = input.shops
    .map((s): ShopRisk | null => {
      const openBills = bills.filter((b) => b.shopId === s.id && b.outstanding > 0);
      const outstanding = sum(openBills.map((b) => b.outstanding));
      if (!outstanding) return null;
      const already = sum(openBills.filter((b) => today > day(b.dueDate) + GRACE).map((b) => b.outstanding));
      const chance = sum(openBills.map((b) => (today > day(b.dueDate) + GRACE ? 1 : predict(s.id, b.amount)) * b.outstanding)) / outstanding;
      const hist = byShop.get(s.id) || [];
      const late = sum(hist.map((r) => r.o.late));
      return {
        shopId: s.id, name: s.name, outstanding, lateChance: Math.round(chance * 100) / 100, level: chance >= 0.6 ? 'high' : chance >= 0.3 ? 'medium' : 'low',
        why: [already ? `${inr(already)} is already late` : '', hist.length ? `${late} of ${hist.length} past bills were late` : 'No payment history yet'].filter(Boolean).join('. '),
      };
    })
    .filter((x): x is ShopRisk => x !== null)
    .sort((a, b) => b.lateChance * b.outstanding - a.lateChance * a.outstanding);
  return { shops, model: { kind: measured !== null ? 'learned' : 'average', bills: resolved.length, auc: measured } };
}

export function assessRisk(input: RiskInput): RiskReport {
  const rank = { high: 0, medium: 1 };
  const alerts = [...orderAlerts(input), ...stockAlerts(input), ...cashAlerts(input)].sort((a, b) => rank[a.severity] - rank[b.severity] || b.date.localeCompare(a.date)).slice(0, 50);
  return { alerts, ...shopRisk(input) };
}
