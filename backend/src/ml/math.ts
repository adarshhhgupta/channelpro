export const sum = (a: number[]) => a.reduce((t, x) => t + x, 0);
export const mean = (a: number[]) => (a.length ? sum(a) / a.length : 0);
export const std = (a: number[]) => {
  const m = mean(a);
  return a.length ? Math.sqrt(mean(a.map((x) => (x - m) ** 2))) : 0;
};
export function median(a: number[]): number {
  if (!a.length) return 0;
  const s = [...a].sort((x, y) => x - y);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}
/** Distance from the median in robust standard deviations, so one outlier cannot hide itself. */
export function robustZ(x: number, sample: number[], floor = 1e-6): number {
  const m = median(sample);
  return (x - m) / Math.max(1.4826 * median(sample.map((v) => Math.abs(v - m))), floor);
}
/** Small seeded generator (mulberry32): results must be the same every time for the same data. */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
