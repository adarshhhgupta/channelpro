/** The plans, on their own because the homepage shows them and should not load all the rules. The frontend has the same file (CI compares them). */

export type PlanId = 'starter' | 'growth' | 'enterprise';

export interface PlanInfo {
  id: PlanId;
  name: string;
  pricePerMonth: number | null; // paise; null = custom quote
  tagline: string;
  limits: { warehouses: number; staff: number; retailers: number; products: number };
  features: string[];
}

export const TRIAL_DAYS = 14;

export const PLANS: PlanInfo[] = [
  {
    id: 'starter',
    name: 'Starter',
    pricePerMonth: 99900,
    tagline: 'For a single-godown distributor getting off notebooks',
    limits: { warehouses: 1, staff: 5, retailers: 75, products: 150 },
    features: ['1 warehouse', 'Up to 5 staff logins', 'Up to 75 retailer shops', 'Orders, bills and collections', 'Staff attendance and daily reports'],
  },
  {
    id: 'growth',
    name: 'Growth',
    pricePerMonth: 249900,
    tagline: 'For a growing team with field staff and several routes',
    limits: { warehouses: 3, staff: 25, retailers: 500, products: 1000 },
    features: ['Up to 3 warehouses', 'Up to 25 staff logins', 'Up to 500 retailer shops', 'Retailer and manufacturer portals', 'Profit and loss, cash with staff, deposits'],
  },
  {
    id: 'enterprise',
    name: 'Enterprise',
    pricePerMonth: null,
    tagline: 'For multi-branch distributors and super-stockists',
    limits: { warehouses: 50, staff: 500, retailers: 10000, products: 20000 },
    features: ['Unlimited-style limits', 'Priority onboarding and data import', 'Custom reports and integrations', 'Dedicated support'],
  },
];

export const planInfo = (id: PlanId): PlanInfo => PLANS.find((p) => p.id === id) || PLANS[0];
