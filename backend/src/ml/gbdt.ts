/**
 * Gradient-boosted regression trees with histogram split finding (the idea behind LightGBM), written
 * from scratch. Each round fits a shallow tree to the residuals. Feature values are bucketed once, so
 * finding a split costs O(rows + bins) per feature instead of a sort.
 */
export interface GbdtOptions {
  rounds?: number;
  learningRate?: number;
  depth?: number;
  minLeaf?: number;
  bins?: number;
  l2?: number;
}
type Node = { f: number; t: number; l: Node; r: Node } | { v: number };

export interface Gbdt {
  predict(x: number[]): number;
}

export function trainGbdt(X: number[][], y: number[], o: GbdtOptions = {}): Gbdt {
  const { rounds = 80, learningRate = 0.08, depth = 3, minLeaf = 12, bins = 32, l2 = 1 } = o;
  const n = X.length;
  const d = X[0]?.length ?? 0;
  const base = n ? y.reduce((t, v) => t + v, 0) / n : 0;
  if (n < minLeaf * 2) return { predict: () => base };

  const edges: number[][] = [];
  const binned: Uint8Array[] = [];
  for (let f = 0; f < d; f++) {
    const sorted = Float64Array.from(X, (r) => r[f]).sort();
    const e: number[] = [];
    for (let b = 1; b < bins; b++) {
      const v = sorted[Math.floor((b * n) / bins)];
      if (!e.length || v > e[e.length - 1]) e.push(v);
    }
    edges.push(e);
    binned.push(Uint8Array.from(X, (r) => lowerBound(e, r[f])));
  }

  const residual = Float64Array.from(y, (v) => v - base);
  const trees: Node[] = [];
  const G = new Float64Array(bins);
  const N = new Int32Array(bins);

  const build = (rows: Int32Array, level: number): Node => {
    let g = 0;
    for (const i of rows) g += residual[i];
    const leaf = (): Node => {
      const v = (learningRate * g) / (rows.length + l2);
      for (const i of rows) residual[i] -= v;
      return { v };
    };
    if (level === 0 || rows.length < minLeaf * 2) return leaf();
    const parent = (g * g) / (rows.length + l2);
    let best = { gain: 1e-9, f: -1, b: 0 };
    for (let f = 0; f < d; f++) {
      G.fill(0);
      N.fill(0);
      const col = binned[f];
      for (const i of rows) {
        G[col[i]] += residual[i];
        N[col[i]] += 1;
      }
      let gl = 0;
      let nl = 0;
      for (let b = 0; b < edges[f].length; b++) {
        gl += G[b];
        nl += N[b];
        const nr = rows.length - nl;
        if (nl < minLeaf) continue;
        if (nr < minLeaf) break;
        const gr = g - gl;
        const gain = (gl * gl) / (nl + l2) + (gr * gr) / (nr + l2) - parent;
        if (gain > best.gain) best = { gain, f, b };
      }
    }
    if (best.f < 0) return leaf();
    const col = binned[best.f];
    const left = rows.filter((i) => col[i] <= best.b);
    const right = rows.filter((i) => col[i] > best.b);
    return { f: best.f, t: edges[best.f][best.b], l: build(left, level - 1), r: build(right, level - 1) };
  };

  const all = Int32Array.from({ length: n }, (_, i) => i);
  for (let k = 0; k < rounds; k++) trees.push(build(all, depth));

  return {
    predict(x) {
      let out = base;
      for (let node of trees) {
        while ('f' in node) node = x[node.f] <= node.t ? node.l : node.r;
        out += node.v;
      }
      return out;
    },
  };
}

/** Index of the first edge >= v, i.e. the bucket whose upper bound contains v. */
function lowerBound(e: number[], v: number): number {
  let lo = 0;
  let hi = e.length;
  while (lo < hi) {
    const m = (lo + hi) >> 1;
    if (e[m] < v) lo = m + 1;
    else hi = m;
  }
  return lo;
}
