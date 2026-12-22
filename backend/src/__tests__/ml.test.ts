import { describe, expect, it } from 'vitest';
import { conformalQuantile, forecastDemand, ForecastInput } from '../ml/forecast';
import { trainGbdt } from '../ml/gbdt';
import { isolationForest } from '../ml/isolationForest';
import { rng } from '../ml/math';
import { assessRisk, auc, fitLogistic, RiskInput } from '../ml/risk';
import { routeQuestion } from '../ml/router';

const TODAY = '2026-12-01';
const back = (days: number) => new Date(Date.parse(`${TODAY}T00:00:00Z`) - days * 86_400_000).toISOString().slice(0, 10);
const gauss = (r: () => number) => Math.sqrt(-2 * Math.log(r() || 1e-9)) * Math.cos(2 * Math.PI * r());

/** Demand we know the rules of: growth, seasons, and slow movers. `cut` hides the newest weeks. */
export function market(seed: number, weeks = 60, n = 40) {
  const r = rng(seed);
  const truth: number[][] = [];
  for (let p = 0; p < n; p++) {
    const base = 10 + r() * 120;
    const slow = p % 5 === 4;
    const growth = (r() - 0.4) * 0.8;
    const phase = Math.floor(r() * 13);
    truth.push(Array.from({ length: weeks }, (_, w) => {
      if (slow) return r() < 0.35 ? Math.round(5 + r() * 15) : 0;
      return Math.max(0, Math.round(base * (1 + (growth * w) / weeks) * (1 + 0.2 * Math.sin((2 * Math.PI * (w + phase)) / 13)) * (1 + 0.25 * gauss(r))));
    }));
  }
  const input = (cut: number): ForecastInput => ({
    today: TODAY,
    products: truth.map((_, i) => ({ id: `p${i}`, stock: 50, onOrder: 0, leadDays: 7, reorderLevel: 0 })),
    sales: truth.flatMap((s, i) => s.slice(0, weeks - cut).flatMap((qty, w) => (qty ? [{ productId: `p${i}`, date: back((weeks - cut - 1 - w) * 7 + 3), qty }] : []))),
  });
  return { truth, input };
}

describe('demand forecasting', () => {
  it('beats "next week = last week" on weeks it has never seen', () => {
    let err = 0, naive = 0, total = 0, inside = 0, points = 0;
    for (const seed of [1, 2, 3]) {
      const { truth, input } = market(seed);
      const rep = forecastDemand(input(4));
      rep.products.forEach((p, i) => {
        const past = truth[i].slice(0, 56);
        truth[i].slice(56).forEach((a, h) => {
          err += Math.abs(a - p.forecast[h]);
          naive += Math.abs(a - past[55]);
          total += a;
          points += 1;
          if (a >= p.low[h] && a <= p.high[h]) inside += 1;
        });
      });
    }
    console.info(`unseen weeks: error ${((100 * err) / total).toFixed(1)}%, naive ${((100 * naive) / total).toFixed(1)}%, 80% range held ${((100 * inside) / points).toFixed(0)}%`);
    expect(err).toBeLessThan(naive * 0.8);
    expect(inside / points).toBeGreaterThan(0.72);
    expect(inside / points).toBeLessThan(0.92);
  });

  it('reports an error rate close to what then happens, not a flattering one', () => {
    const { truth, input } = market(5);
    const rep = forecastDemand(input(4));
    let err = 0, total = 0;
    rep.products.forEach((p, i) => truth[i].slice(56).forEach((a, h) => { err += Math.abs(a - p.forecast[h]); total += a; }));
    expect(rep.overall.errorPct as number).toBeGreaterThan((100 * err) / total - 8);
  });

  it('gives the same answer every time and copes with empty, tiny and zero histories', () => {
    const { input } = market(7, 30, 10);
    expect(forecastDemand(input(0))).toEqual(forecastDemand(input(0)));
    const r = forecastDemand({ today: TODAY, products: [{ id: 'new', stock: 5, onOrder: 0, leadDays: 7, reorderLevel: 0 }, { id: 'one', stock: 0, onOrder: 0, leadDays: 7, reorderLevel: 10 }], sales: [{ productId: 'one', date: back(3), qty: 12 }] });
    expect(r.products[0]).toMatchObject({ suggestedQty: 0, model: 'No sales yet', daysOfCover: null });
    expect(r.products[1].suggestedQty).toBeGreaterThan(0);
    expect(forecastDemand({ today: TODAY, products: [], sales: [] }).products).toEqual([]);
  });

  it('counts goods already on order, so it never orders the same need twice', () => {
    const { input } = market(9, 30, 5);
    const base = input(0);
    const need = forecastDemand(base).products[0].suggestedQty;
    expect(need).toBeGreaterThan(0);
    base.products[0].onOrder = need;
    expect(forecastDemand(base).products[0].suggestedQty).toBe(0);
  });

  it('is fast enough for a big catalogue', () => {
    const { input } = market(3, 78, 400);
    const t = Date.now();
    forecastDemand(input(0));
    console.info(`400 products x 78 weeks: ${Date.now() - t} ms`);
    expect(Date.now() - t).toBeLessThan(8000);
  });
});

describe('building blocks', () => {
  it('boosted trees learn a curve a straight line cannot', () => {
    const r = rng(1);
    const X = Array.from({ length: 1500 }, () => [r() * 6, r()]);
    const f = (x: number[]) => Math.sin(x[0]) * 3 + (x[1] > 0.5 ? 2 : 0);
    const m = trainGbdt(X, X.map((x) => f(x) + gauss(r) * 0.2), { rounds: 150 });
    const mse = X.reduce((t, x) => t + (m.predict(x) - f(x)) ** 2, 0) / X.length;
    expect(mse).toBeLessThan(0.08);
  });
  it('conformal quantile covers new errors at the promised rate', () => {
    const r = rng(4);
    let hit = 0;
    for (let k = 0; k < 2000; k++) if (gauss(r) <= conformalQuantile(Array.from({ length: 40 }, () => gauss(r)), 0.95)) hit += 1;
    expect(hit / 2000).toBeGreaterThan(0.94);
  });
  it('isolation forest ranks planted outliers first', () => {
    const r = rng(2);
    const X = Array.from({ length: 300 }, () => [gauss(r), gauss(r)]);
    const bad = [[7, 7], [-8, 1], [0, 9]];
    const score = isolationForest([...X, ...bad]);
    const worstNormal = [...X].map(score).sort((a, b) => b - a)[2];
    for (const b of bad) expect(score(b)).toBeGreaterThan(worstNormal);
  });
  it('logistic regression recovers known weights', () => {
    const r = rng(3);
    const X = Array.from({ length: 4000 }, () => [1, gauss(r), gauss(r)]);
    const y = X.map((x) => (r() < 1 / (1 + Math.exp(-(-0.5 + 1.5 * x[1] - 1 * x[2]))) ? 1 : 0));
    const w = fitLogistic(X, y);
    expect(w[0]).toBeCloseTo(-0.5, 0);
    expect(Math.abs(w[1] - 1.5)).toBeLessThan(0.2);
    expect(Math.abs(w[2] + 1)).toBeLessThan(0.2);
    expect(auc([0.9, 0.8, 0.1], [1, 1, 0])).toBe(1);
  });
});

describe('risk', () => {
  const r = rng(11);
  const shops = Array.from({ length: 12 }, (_, i) => ({ id: `s${i}`, name: `Shop ${i}`, creditLimit: 5_000_000 }));
  const bills: RiskInput['bills'] = [];
  for (let k = 0; k < 240; k++) {
    const s = k % 12;
    const ago = 240 - k + 25;
    // Some shops are late payers, and any shop struggles more with an unusually big bill.
    const big = r() < 0.3;
    const late = r() < Math.min(0.95, (s < 4 ? 0.6 : 0.05) + (big ? 0.5 : 0));
    bills.push({ id: `b${k}`, number: `INV-${k}`, shopId: `s${s}`, date: back(ago), dueDate: back(ago - 7), amount: big ? 4_000_000 : 1_000_000, outstanding: 0, settledOn: back(ago - 7 - (late ? 10 : -1)) });
  }
  for (let s = 0; s < 12; s++) bills.push({ id: `open${s}`, number: `INV-9${s}`, shopId: `s${s}`, date: back(2), dueDate: back(-5), amount: 1_000_000, outstanding: 1_000_000, settledOn: null });
  const orders: RiskInput['orders'] = Array.from({ length: 60 }, (_, k) => ({ id: `o${k}`, number: `ORD-${k}`, shopId: `s${k % 6}`, date: back(60 - k), total: 900_000 + Math.floor(r() * 200_000), units: 20, lines: [{ product: 'Soap', qty: 18 + Math.floor(r() * 5) }], status: 'delivered' }));
  const base: RiskInput = { today: TODAY, shops, bills, orders, adjustments: [], cash: [] };

  it('learns which shops pay late and shows its test score', () => {
    const rep = assessRisk(base);
    expect(rep.model.kind).toBe('learned');
    expect(rep.model.auc as number).toBeGreaterThan(0.75);
    const chance = (id: string) => rep.shops.find((s) => s.shopId === id)!.lateChance;
    expect(Math.min(...[0, 1, 2, 3].map((i) => chance(`s${i}`)))).toBeGreaterThan(Math.max(...[4, 5, 6, 7, 8].map((i) => chance(`s${i}`))));
  });
  it('is not used when it cannot beat a plain average of each shop', () => {
    const q = rng(1);
    const noise = bills.map((b) => (b.outstanding ? b : { ...b, amount: 1_000_000, settledOn: back(240 + Math.floor(q() * 2) * -30) }));
    expect(assessRisk({ ...base, bills: noise }).model.kind).toBe('average');
  });
  it('flags a typo-sized order and says why, but leaves normal trade alone', () => {
    expect(assessRisk(base).alerts).toEqual([]);
    const odd = { id: 'odd', number: 'ORD-ODD', shopId: 's1', date: back(1), total: 12_000_000, units: 240, lines: [{ product: 'Soap', qty: 240 }], status: 'placed' };
    const a = assessRisk({ ...base, orders: [...orders, odd] }).alerts;
    expect(a).toHaveLength(1);
    expect(a[0].title).toContain('ORD-ODD');
    expect(a[0].why.length).toBeGreaterThan(0);
  });
  it('flags cash held too long and big write-offs', () => {
    const a = assessRisk({ ...base, cash: [{ by: 'Ravi', shop: 'x', amount: 6_000_000, date: back(8) }, { by: 'Imran', shop: 'y', amount: 100, date: TODAY }], adjustments: [{ id: 'm', at: `${back(1)}T10:00:00Z`, by: 'Manju', product: 'Honey', delta: -80, value: 1_568_000, reason: 'Broken' }] }).alerts;
    expect(a.map((x) => x.kind).sort()).toEqual(['cash', 'stock']);
  });
  it('falls back to simple averages when there is too little data to learn from', () => {
    const rep = assessRisk({ ...base, bills: bills.slice(0, 10) });
    expect(rep.model).toMatchObject({ kind: 'average', auc: null });
  });
});

describe('question router', () => {
  // None of these sentences is in the training examples.
  const unseen: [string, string][] = [
    ['anything running out in the godown?', 'stock'], ['list products with low stock', 'stock'], ['maal kam hai kya', 'stock'],
    ['which shops owe money', 'dues'], ['show me overdue payments', 'dues'], ['kis shop ka paisa baki hai', 'dues'], ['unpaid bills list', 'dues'],
    ['who checked in today', 'staff'], ['pending tasks of my staff', 'staff'], ['workload of the delivery team', 'staff'],
    ['what should I reorder', 'forecast'], ['forecast demand for next month', 'forecast'], ['how much to purchase next week', 'forecast'],
    ['top 10 products by sales', 'data'], ['total sales this month', 'data'], ['orders above 20000 last week', 'data'],
    ['what is the policy for damaged goods', 'policy'], ['explain the return process', 'policy'], ['how to store medicines', 'policy'],
  ];
  it('routes questions it has never seen', () => {
    const wrong = unseen.filter(([q, r]) => routeQuestion(q).route !== r);
    console.info(`router: ${unseen.length - wrong.length}/${unseen.length} unseen questions correct`, wrong);
    expect(wrong.length).toBeLessThanOrEqual(2);
  });
  it('admits when it recognises nothing', () => {
    expect(routeQuestion('zxqv blorp').confidence).toBe(0);
  });
});
