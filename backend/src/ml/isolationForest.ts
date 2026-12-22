import { rng } from './math';

/**
 * Isolation Forest (Liu, Ting & Zhou, 2008). Random splits separate unusual points in few steps, so a
 * short average path means "unusual". Needs no labelled fraud examples, which distributors don't have.
 */
type Node = { f: number; t: number; l: Node; r: Node } | { n: number };

/** Average path length of an unsuccessful search in a binary tree of n points. */
const c = (n: number) => (n <= 1 ? 0 : n === 2 ? 1 : 2 * (Math.log(n - 1) + 0.5772156649) - (2 * (n - 1)) / n);

export function isolationForest(X: number[][], opts: { trees?: number; sample?: number; seed?: number } = {}): (x: number[]) => number {
  const { trees = 120, sample = 256, seed = 7 } = opts;
  const rand = rng(seed);
  const m = Math.min(sample, X.length);
  const maxDepth = Math.ceil(Math.log2(Math.max(2, m)));
  const build = (rows: number[][], depth: number): Node => {
    if (depth >= maxDepth || rows.length <= 1) return { n: rows.length };
    const ranges = rows[0].map((_, f) => {
      let lo = Infinity;
      let hi = -Infinity;
      for (const r of rows) {
        lo = Math.min(lo, r[f]);
        hi = Math.max(hi, r[f]);
      }
      return { f, lo, hi };
    }).filter((r) => r.hi > r.lo);
    if (!ranges.length) return { n: rows.length };
    const { f, lo, hi } = ranges[Math.floor(rand() * ranges.length)];
    const t = lo + rand() * (hi - lo);
    return { f, t, l: build(rows.filter((r) => r[f] < t), depth + 1), r: build(rows.filter((r) => r[f] >= t), depth + 1) };
  };
  const forest = Array.from({ length: trees }, () => {
    const pool = X.map((_, i) => i);
    for (let i = 0; i < m; i++) {
      const j = i + Math.floor(rand() * (pool.length - i));
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    return build(pool.slice(0, m).map((i) => X[i]), 0);
  });
  const norm = c(m) || 1;
  return (x) => {
    let total = 0;
    for (let node of forest) {
      let depth = 0;
      while ('f' in node) {
        node = x[node.f] < node.t ? node.l : node.r;
        depth += 1;
      }
      total += depth + c(node.n);
    }
    return 2 ** (-total / trees / norm);
  };
}
