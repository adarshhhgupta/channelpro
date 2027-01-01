import { describe, expect, it } from 'vitest';
import { mean, median, rng, robustZ, std, sum } from '../ml/math';

describe('statistics for the models', () => {
  it('gives zero for no data instead of NaN', () => {
    expect([sum([]), mean([]), std([]), median([])]).toEqual([0, 0, 0, 0]);
  });

  it('calculates the usual figures', () => {
    const a = [2, 4, 4, 4, 5, 5, 7, 9];
    expect([sum(a), mean(a), std(a), median(a)]).toEqual([40, 5, 2, 4.5]);
  });

  it('sorts numbers as numbers for the median, and leaves the list alone', () => {
    const a = [10, 9, 100];
    expect(median(a)).toBe(10);
    expect(a).toEqual([10, 9, 100]);
  });

  it('an outlier cannot hide itself', () => {
    const sample = [10, 11, 9, 10, 12, 500];
    expect(robustZ(500, sample)).toBeGreaterThan(100);
    expect((500 - mean(sample)) / std(sample)).toBeLessThan(3);
  });

  it('stays finite when every value is the same', () => {
    expect(robustZ(5, [5, 5, 5])).toBe(0);
    expect(Number.isFinite(robustZ(6, [5, 5, 5]))).toBe(true);
  });

  it('the seeded generator repeats itself, and stays from 0 up to 1', () => {
    const take = (seed: number) => Array.from({ length: 500 }, rng(seed));
    expect(take(7)).toEqual(take(7));
    expect(take(7)).not.toEqual(take(8));
    expect(take(7).every((x) => x >= 0 && x < 1)).toBe(true);
    expect(mean(take(7))).toBeCloseTo(0.5, 1);
  });
});
