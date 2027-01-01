import { describe, expect, it } from 'vitest';
import { formatInr, istDate } from '../engines/workspace.engine';

describe('Indian dates and amounts', () => {
  it('a new day starts at midnight in India, not in London', () => {
    expect(istDate('2026-12-31T18:29:59.999Z')).toBe('2026-12-31');
    expect(istDate('2026-12-31T18:30:00.000Z')).toBe('2027-01-01');
    expect(istDate('2028-02-28T20:00:00.000Z')).toBe('2028-02-29');
  });

  it('groups in lakhs and crores', () => {
    expect([100, 12345600, 1000000000].map(formatInr)).toEqual(['₹1', '₹1,23,456', '₹1,00,00,000']);
  });

  it('shows paise only when there are some, and then both digits', () => {
    expect([10000, 10050, 10005].map(formatInr)).toEqual(['₹100', '₹100.50', '₹100.05']);
  });
});
