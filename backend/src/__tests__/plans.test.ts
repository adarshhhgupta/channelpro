import { describe, expect, it } from 'vitest';
import { planInfo, PLANS, type PlanId } from '../engines/plans';

describe('plans', () => {
  it('finds a plan, and falls back to the smallest one', () => {
    expect(planInfo('growth').name).toBe('Growth');
    expect(planInfo('gone' as PlanId).id).toBe('starter');
  });

  it('a bigger plan never allows less', () => {
    for (let i = 1; i < PLANS.length; i++) {
      for (const [what, limit] of Object.entries(PLANS[i].limits)) {
        expect(limit, `${PLANS[i].id} ${what}`).toBeGreaterThan(PLANS[i - 1].limits[what as keyof (typeof PLANS)[number]['limits']]);
      }
    }
  });

  it('prices are whole paise, or null for a quote', () => {
    for (const p of PLANS) expect(p.pricePerMonth === null || (Number.isInteger(p.pricePerMonth) && p.pricePerMonth > 0)).toBe(true);
  });

  it('the limits named in the text are the real ones', () => {
    for (const p of PLANS.filter((x) => x.pricePerMonth !== null)) {
      const said = (word: RegExp) => Number(p.features.map((f) => word.exec(f)?.[1]).find(Boolean));
      expect([said(/(\d+) warehouse/), said(/(\d+) staff/), said(/(\d+) retailer/)]).toEqual([p.limits.warehouses, p.limits.staff, p.limits.retailers]);
    }
  });
});
