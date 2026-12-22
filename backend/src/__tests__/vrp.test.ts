import { describe, expect, it } from 'vitest';
import { rng } from '../ml/math';
import { km, planRoutes, Stop } from '../optim/vrp';

const depot = { lat: 13.0285, lng: 77.5195 };
const city = (seed: number, n: number, units = 10): Stop[] => {
  const r = rng(seed);
  return Array.from({ length: n }, (_, i) => ({ id: `s${i}`, lat: 12.9 + r() * 0.2, lng: 77.5 + r() * 0.2, units: 1 + Math.floor(r() * units) }));
};
const tour = (s: Stop[]) => s.reduce((t, x, i) => t + km(i ? s[i - 1] : depot, x), 0) + (s.length ? km(s[s.length - 1], depot) : 0);
function* permutations<T>(a: T[]): Generator<T[]> {
  if (a.length <= 1) yield a;
  else for (let i = 0; i < a.length; i++) for (const p of permutations([...a.slice(0, i), ...a.slice(i + 1)])) yield [a[i], ...p];
}
const bestTour = (s: Stop[]) => {
  let b = Infinity;
  for (const p of permutations(s)) b = Math.min(b, tour(p));
  return s.length ? b : 0;
};

describe('delivery routes', () => {
  it('finds the true shortest route (checked against every possible order)', () => {
    for (const seed of [1, 2, 3, 4]) {
      const s = city(seed, 8);
      expect(planRoutes({ depot, stops: s, vehicles: 1, capacity: 0, budgetMs: 100 }).totalKm).toBeCloseTo(bestTour(s), 0);
    }
  });

  it('is at or near the best possible split between two capacity-limited vans', () => {
    for (const seed of [5, 6, 7]) {
      const s = city(seed, 8);
      const cap = Math.ceil(s.reduce((t, x) => t + x.units, 0) * 0.62);
      let best = Infinity;
      for (let m = 0; m < 1 << 8; m++) {
        const a = s.filter((_, i) => m & (1 << i));
        const b = s.filter((_, i) => !(m & (1 << i)));
        if (a.length > 5 || b.length > 5) continue;
        if ([a, b].some((r) => r.reduce((t, x) => t + x.units, 0) > cap)) continue;
        best = Math.min(best, bestTour(a) + bestTour(b));
      }
      const plan = planRoutes({ depot, stops: s, vehicles: 2, capacity: cap, budgetMs: 200 });
      expect(plan.totalKm).toBeLessThan(best * 1.03 + 0.1);
      expect(plan.totalKm).toBeGreaterThan(best - 0.11);
    }
  });

  it('visits every stop once, never overloads a van, and shares the work', () => {
    const s = city(8, 90);
    const total = s.reduce((t, x) => t + x.units, 0);
    const cap = Math.ceil((total / 5) * 1.15);
    const p = planRoutes({ depot, stops: s, vehicles: 5, capacity: cap });
    expect(p.unassigned).toEqual([]);
    expect(p.routes.flatMap((r) => r.stops).sort()).toEqual(s.map((x) => x.id).sort());
    for (const r of p.routes) expect(r.units).toBeLessThanOrEqual(cap);
    expect(Math.max(...p.routes.map((r) => r.stops.length))).toBeLessThanOrEqual(Math.ceil((90 / 5) * 1.25));
    console.info(`90 stops, 5 vans: ${p.totalKm} km planned, ${p.unplannedKm} km unplanned`);
    expect(p.totalKm).toBeLessThan(p.unplannedKm * 0.6);
  });

  it('reports what cannot fit instead of dropping it quietly', () => {
    const s = [...city(9, 4, 5), { id: 'huge', lat: 12.95, lng: 77.55, units: 500 }];
    expect(planRoutes({ depot, stops: s, vehicles: 1, capacity: 100, budgetMs: 30 }).unassigned).toEqual(['huge']);
    const tight = planRoutes({ depot, stops: city(3, 10).map((x) => ({ ...x, units: 10 })), vehicles: 2, capacity: 30, budgetMs: 30 });
    expect(tight.routes.flatMap((r) => r.stops).length + tight.unassigned.length).toBe(10);
    expect(tight.unassigned.length).toBe(4);
  });

  it('copes with shops at the same address, and with none', () => {
    const same = Array.from({ length: 5 }, (_, i) => ({ id: `x${i}`, lat: 12.95, lng: 77.55, units: 1 }));
    expect(planRoutes({ depot, stops: same, vehicles: 2, capacity: 0, budgetMs: 30 }).routes.flatMap((r) => r.stops)).toHaveLength(5);
    expect(planRoutes({ depot, stops: [], vehicles: 2, capacity: 0 }).routes).toEqual([]);
  });

  it('respects its time limit on a large day', () => {
    const t = Date.now();
    planRoutes({ depot, stops: city(10, 150), vehicles: 8, capacity: 0, budgetMs: 400 });
    expect(Date.now() - t).toBeLessThan(2500);
  });
});
