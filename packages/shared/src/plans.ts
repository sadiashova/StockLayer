// DEMO ASSUMPTIONS: the brief gives no plan names, prices or limits.
// These values were chosen by the team for the demo and can be changed here
// (then run `npm run db:seed` to update the database).

export const PLAN_CODES = { STARTER: 'STARTER', GROWTH: 'GROWTH', BUSINESS: 'BUSINESS' } as const;
export type PlanCode = (typeof PLAN_CODES)[keyof typeof PLAN_CODES];

/** Resources whose count is limited by the plan. */
export const LIMITED_RESOURCES = ['users', 'warehouses', 'products'] as const;
export type LimitedResource = (typeof LIMITED_RESOURCES)[number];

export interface PlanDefinition {
  code: PlanCode;
  name: string;
  /** Monthly price in BDT (whole taka). Demo value. */
  priceMonthlyBdt: number;
  limits: Record<LimitedResource, number>;
  features: string[];
  sortOrder: number;
}

export const PLANS: readonly PlanDefinition[] = [
  {
    code: 'STARTER',
    name: 'Starter',
    priceMonthlyBdt: 1000,
    limits: { users: 3, warehouses: 2, products: 50 },
    features: ['Core inventory and orders', 'Audit log', 'Email support'],
    sortOrder: 1,
  },
  {
    code: 'GROWTH',
    name: 'Growth',
    priceMonthlyBdt: 3000,
    limits: { users: 10, warehouses: 5, products: 1000 },
    features: ['Everything in Starter', 'Approvals workflow', 'Inventory intelligence', 'Reports export'],
    sortOrder: 2,
  },
  {
    code: 'BUSINESS',
    name: 'Business',
    priceMonthlyBdt: 8000,
    limits: { users: 50, warehouses: 20, products: 10000 },
    features: ['Everything in Growth', 'Higher limits', 'Priority support'],
    sortOrder: 3,
  },
];

/** A new organization starts a trial with these limits. */
export const TRIAL_PLAN_CODE: PlanCode = 'GROWTH';
export const TRIAL_DAYS = 14;
/** Show the "trial ends soon" reminder this many days before the end. */
export const TRIAL_REMINDER_DAYS = 3;
/** Length of one paid (demo) billing period. */
export const BILLING_PERIOD_DAYS = 30;
