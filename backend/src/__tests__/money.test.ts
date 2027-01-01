import { describe, expect, it } from 'vitest';
import { formatRupees, fromPaise, toPaise, toPgNumeric } from '../lib/money';

describe('money in whole paise', () => {
  it('reads what PostgreSQL returns', () => {
    expect(['12400.00', '0.05', '7', '7.5', ' 99.90 ', '-38.60'].map(toPaise)).toEqual([1240000, 5, 700, 750, 9990, -3860]);
  });

  it('rounds the third decimal place', () => {
    expect(['1.004', '1.005', '1.999', '-1.005'].map(toPaise)).toEqual([100, 101, 200, -101]);
  });

  it('does not pass on the small errors of decimal numbers', () => {
    expect(toPaise(0.1 + 0.2)).toBe(30);
    expect(toPaise(19.99) * 3).toBe(5997);
  });

  it('refuses what is not an amount', () => {
    for (const bad of ['', 'abc', '1,000', '1.', '₹5', NaN, Infinity]) expect(() => toPaise(bad)).toThrow(/Invalid monetary/);
  });

  it('writes amounts for PostgreSQL and reads the same ones back', () => {
    expect([1240000, 5, 0, -5, -3860].map(toPgNumeric)).toEqual(['12400.00', '0.05', '0.00', '-0.05', '-38.60']);
    for (const paise of [1, 99, 100, 101, 123456789, -250]) expect(toPaise(toPgNumeric(paise))).toBe(paise);
  });

  it('shows rupees with Indian grouping', () => {
    expect(fromPaise(1050)).toBe(10.5);
    expect(formatRupees(12345600)).toBe('1,23,456');
  });
});
