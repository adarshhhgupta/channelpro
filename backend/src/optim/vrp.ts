import { rng } from '../ml/math';

/**
 * Delivery routes: the capacitated vehicle routing problem (NP-hard).
 *  1. Clarke-Wright savings builds good starting routes in O(n² log n).
 *  2. Local search improves them: 2-opt, moving stops, swapping stops between routes.
 *  3. Iterated local search shakes the plan and repairs it to escape dead ends, until the time is up.
 *  4. Held-Karp dynamic programming puts each short route in its provably best order.
 */
export interface Stop { id: string; lat: number; lng: number; units: number }
export interface VrpInput {
  depot: { lat: number; lng: number };
  stops: Stop[];
  vehicles: number;
  /** Units one vehicle can carry; 0 for no limit. */
  capacity: number;
  budgetMs?: number;
}
export interface VrpPlan {
  routes: { stops: string[]; km: number; units: number }[];
  totalKm: number;
  /** One shop after another in the order given, split evenly: what happens without planning. */
  unplannedKm: number;
  unassigned: string[];
}

/** Roads are longer than straight lines; about 1.35 times in Indian cities. */
const ROAD_FACTOR = 1.35;
export function km(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const rad = Math.PI / 180;
  const h = Math.sin(((b.lat - a.lat) * rad) / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(((b.lng - a.lng) * rad) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(h))) * ROAD_FACTOR;
}

const HK_LIMIT = 11;
/** Exact shortest round trip through `route` (indices into D, depot = 0). O(n² 2ⁿ). */
export function heldKarp(D: Float64Array[], route: number[]): number[] {
  const n = route.length;
  if (n <= 2) return route;
  const full = 1 << n;
  const cost = new Float64Array(full * n).fill(Infinity);
  const from = new Int8Array(full * n).fill(-1);
  for (let i = 0; i < n; i++) cost[(1 << i) * n + i] = D[0][route[i]];
  for (let S = 1; S < full; S++) {
    for (let j = 0; j < n; j++) {
      const cur = cost[S * n + j];
      if (cur === Infinity) continue;
      for (let k = 0; k < n; k++) {
        if (S & (1 << k)) continue;
        const at = (S | (1 << k)) * n + k;
        const c = cur + D[route[j]][route[k]];
        if (c < cost[at]) {
          cost[at] = c;
          from[at] = j;
        }
      }
    }
  }
  let S = full - 1;
  let j = 0;
  for (let k = 1; k < n; k++) if (cost[S * n + k] + D[route[k]][0] < cost[S * n + j] + D[route[j]][0]) j = k;
  const out: number[] = [];
  while (j >= 0) {
    out.push(route[j]);
    const p = from[S * n + j];
    S &= ~(1 << j);
    j = p;
  }
  return out.reverse();
}

export function planRoutes(input: VrpInput): VrpPlan {
  const { depot, vehicles } = input;
  const cap = input.capacity > 0 ? input.capacity : Infinity;
  const unassigned = input.stops.filter((s) => s.units > cap).map((s) => s.id);
  const stops = input.stops.filter((s) => s.units <= cap);
  const n = stops.length;
  if (!n || vehicles < 1) return { routes: [], totalKm: 0, unplannedKm: 0, unassigned: [...unassigned, ...(vehicles < 1 ? stops.map((s) => s.id) : [])] };
  const pts = [depot, ...stops];
  const D = pts.map((a) => Float64Array.from(pts, (b) => km(a, b)));
  const q = [0, ...stops.map((s) => s.units)];
  // Share the work: no one person gets every stop just because it is the shortest total distance.
  const maxStops = vehicles === 1 ? n : Math.ceil((n / vehicles) * 1.25);

  const load = (r: number[]) => r.reduce((t, i) => t + q[i], 0);
  const len = (r: number[]) => {
    if (!r.length) return 0;
    let t = D[0][r[0]] + D[r[r.length - 1]][0];
    for (let i = 1; i < r.length; i++) t += D[r[i - 1]][r[i]];
    return t;
  };
  const total = (rs: number[][]) => rs.reduce((t, r) => t + len(r), 0);
  const fits = (r: number[]) => r.length <= maxStops && load(r) <= cap;

  /* 1. Savings */
  const routeOf = new Map<number, number[]>();
  for (let i = 1; i <= n; i++) routeOf.set(i, [i]);
  const savings: { s: number; i: number; j: number }[] = [];
  for (let i = 1; i <= n; i++) for (let j = i + 1; j <= n; j++) savings.push({ s: D[0][i] + D[0][j] - D[i][j], i, j });
  savings.sort((a, b) => b.s - a.s);
  for (const { i, j } of savings) {
    const a = routeOf.get(i) as number[];
    const b = routeOf.get(j) as number[];
    if (a === b) continue;
    const iEnd = a[a.length - 1] === i;
    const jEnd = b[b.length - 1] === j;
    if ((!iEnd && a[0] !== i) || (!jEnd && b[0] !== j)) continue;
    const merged = [...(iEnd ? a : [...a].reverse()), ...(jEnd ? [...b].reverse() : b)];
    if (!fits(merged)) continue;
    for (const x of merged) routeOf.set(x, merged);
  }
  let routes = [...new Set(routeOf.values())];

  /* Too many routes: fold the smallest into the others where they fit best. */
  routes.sort((a, b) => load(b) - load(a) || b.length - a.length);
  const spill = routes.splice(vehicles).flat().sort((a, b) => q[b] - q[a]);
  while (routes.length < vehicles) routes.push([]);
  const insertBest = (rs: number[][], x: number, limitStops: boolean): boolean => {
    let best = { d: Infinity, r: -1, at: 0 };
    rs.forEach((r, ri) => {
      if (load(r) + q[x] > cap || (limitStops && r.length + 1 > maxStops)) return;
      for (let at = 0; at <= r.length; at++) {
        const p = at ? r[at - 1] : 0;
        const nx = at < r.length ? r[at] : 0;
        const d = D[p][x] + D[x][nx] - D[p][nx];
        if (d < best.d) best = { d, r: ri, at };
      }
    });
    if (best.r < 0) return false;
    rs[best.r].splice(best.at, 0, x);
    return true;
  };
  for (const x of spill) if (!insertBest(routes, x, true) && !insertBest(routes, x, false)) unassigned.push(stops[x - 1].id);

  /* 2. Local search */
  const EPS = 1e-9;
  const twoOpt = (r: number[]): boolean => {
    for (let i = 0; i < r.length - 1; i++) {
      for (let j = i + 1; j < r.length; j++) {
        const a = i ? r[i - 1] : 0;
        const b = j + 1 < r.length ? r[j + 1] : 0;
        if (D[a][r[j]] + D[r[i]][b] < D[a][r[i]] + D[r[j]][b] - EPS) {
          for (let x = i, y = j; x < y; x++, y--) [r[x], r[y]] = [r[y], r[x]];
          return true;
        }
      }
    }
    return false;
  };
  const relocate = (rs: number[][]): boolean => {
    for (const a of rs) {
      for (let i = 0; i < a.length; i++) {
        const x = a[i];
        const p = i ? a[i - 1] : 0;
        const nx = i + 1 < a.length ? a[i + 1] : 0;
        const gain = D[p][x] + D[x][nx] - D[p][nx];
        a.splice(i, 1);
        let best = { d: gain - EPS, r: a, at: -1 };
        for (const b of rs) {
          if (b !== a && (b.length + 1 > maxStops || load(b) + q[x] > cap)) continue;
          for (let at = 0; at <= b.length; at++) {
            const bp = at ? b[at - 1] : 0;
            const bn = at < b.length ? b[at] : 0;
            const d = D[bp][x] + D[x][bn] - D[bp][bn];
            if (d < best.d) best = { d, r: b, at };
          }
        }
        if (best.at >= 0) {
          best.r.splice(best.at, 0, x);
          return true;
        }
        a.splice(i, 0, x);
      }
    }
    return false;
  };
  const swap = (rs: number[][]): boolean => {
    for (let ra = 0; ra < rs.length; ra++) {
      for (let rb = ra + 1; rb < rs.length; rb++) {
        const a = rs[ra];
        const b = rs[rb];
        const la = load(a);
        const lb = load(b);
        const before = len(a) + len(b);
        for (let i = 0; i < a.length; i++) {
          for (let j = 0; j < b.length; j++) {
            if (la - q[a[i]] + q[b[j]] > cap || lb - q[b[j]] + q[a[i]] > cap) continue;
            [a[i], b[j]] = [b[j], a[i]];
            if (len(a) + len(b) < before - EPS) return true;
            [a[i], b[j]] = [b[j], a[i]];
          }
        }
      }
    }
    return false;
  };
  const improve = (rs: number[][], deadline: number) => {
    let again = true;
    while (again && Date.now() < deadline) {
      again = false;
      for (const r of rs) while (twoOpt(r)) again = true;
      if (relocate(rs) || swap(rs)) again = true;
    }
  };

  /* 3. Iterated local search */
  const deadline = Date.now() + (input.budgetMs ?? 400);
  improve(routes, deadline);
  let best = routes.map((r) => [...r]);
  let bestKm = total(best);
  const rand = rng(n * 7919 + vehicles);
  for (let it = 0; it < 4000 && n > 3 && Date.now() < deadline; it++) {
    const cand = best.map((r) => [...r]);
    // Take out a cluster of neighbouring stops and put each back where it costs least.
    const seedStop = 1 + Math.floor(rand() * n);
    const k = Math.min(n, 2 + Math.floor(rand() * Math.max(2, Math.min(8, n / 3))));
    const near = Array.from({ length: n }, (_, i) => i + 1).sort((x, y) => D[seedStop][x] - D[seedStop][y]).slice(0, k);
    const present = near.filter((x) => cand.some((r) => r.includes(x)));
    for (const r of cand) for (const x of present) { const i = r.indexOf(x); if (i >= 0) r.splice(i, 1); }
    present.sort(() => rand() - 0.5);
    if (!present.every((x) => insertBest(cand, x, true) || insertBest(cand, x, false))) continue;
    improve(cand, deadline);
    const t = total(cand);
    if (t < bestKm - EPS) {
      best = cand;
      bestKm = t;
    }
  }

  /* 4. Exact order for short routes */
  routes = best.filter((r) => r.length).map((r) => (r.length <= HK_LIMIT ? heldKarp(D, r) : r));

  const planned = new Set(routes.flat());
  const asGiven = Array.from({ length: n }, (_, i) => i + 1).filter((i) => planned.has(i));
  const chunk = Math.ceil(asGiven.length / vehicles) || 1;
  const unplanned = Array.from({ length: Math.ceil(asGiven.length / chunk) }, (_, i) => asGiven.slice(i * chunk, (i + 1) * chunk));
  const r1 = (x: number) => Math.round(x * 10) / 10;
  return { routes: routes.map((r) => ({ stops: r.map((i) => stops[i - 1].id), km: r1(len(r)), units: load(r) })), totalKm: r1(total(routes)), unplannedKm: r1(total(unplanned)), unassigned };
}
