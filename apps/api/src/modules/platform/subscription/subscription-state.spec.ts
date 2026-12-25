import { describeSubscription, type SubscriptionRow } from './subscription-state.js';

const DAY = 24 * 60 * 60 * 1000;
const now = new Date('2026-12-25T10:00:00Z');
const growth = { code: 'GROWTH', name: 'Growth', maxUsers: 10, maxWarehouses: 5, maxProducts: 1000 };

const row = (overrides: Partial<SubscriptionRow>): SubscriptionRow => ({
  status: 'TRIALING',
  trialEndsAt: new Date(now.getTime() + 14 * DAY),
  currentPeriodEnd: null,
  pendingEffectiveAt: null,
  plan: growth,
  pendingPlan: null,
  ...overrides,
});

describe('describeSubscription', () => {
  it('a fresh trial: 14 days left, no reminder, writable', () => {
    const s = describeSubscription(row({}), now);
    expect(s).toMatchObject({ effectiveStatus: 'TRIALING', trialDaysLeft: 14, showTrialReminder: false, readOnly: false });
    expect(s.limits).toEqual({ users: 10, warehouses: 5, products: 1000 });
  });

  it('shows the reminder exactly from 3 days before the end (boundary)', () => {
    expect(describeSubscription(row({ trialEndsAt: new Date(now.getTime() + 3 * DAY + 1000) }), now)).toMatchObject({
      trialDaysLeft: 4,
      showTrialReminder: false,
    });
    expect(describeSubscription(row({ trialEndsAt: new Date(now.getTime() + 3 * DAY) }), now)).toMatchObject({
      trialDaysLeft: 3,
      showTrialReminder: true,
    });
    expect(describeSubscription(row({ trialEndsAt: new Date(now.getTime() + 1000) }), now)).toMatchObject({
      trialDaysLeft: 1,
      showTrialReminder: true,
      readOnly: false,
    });
  });

  it('a trial that ended at this exact moment is EXPIRED and read-only (boundary)', () => {
    const s = describeSubscription(row({ trialEndsAt: now }), now);
    expect(s).toMatchObject({ status: 'TRIALING', effectiveStatus: 'EXPIRED', readOnly: true, trialDaysLeft: null, showTrialReminder: false });
  });

  it('a stored EXPIRED status is read-only', () => {
    expect(describeSubscription(row({ status: 'EXPIRED', trialEndsAt: null }), now).readOnly).toBe(true);
  });

  it('an active paid plan is writable and shows a pending downgrade', () => {
    const end = new Date(now.getTime() + 10 * DAY);
    const s = describeSubscription(
      row({ status: 'ACTIVE', trialEndsAt: null, currentPeriodEnd: end, pendingPlan: { code: 'STARTER' }, pendingEffectiveAt: end }),
      now,
    );
    expect(s).toMatchObject({ effectiveStatus: 'ACTIVE', readOnly: false, trialDaysLeft: null, pendingPlanCode: 'STARTER' });
    expect(s.pendingEffectiveAt).toBe(end.toISOString());
  });

  it('a trial without an end date never expires on its own', () => {
    expect(describeSubscription(row({ trialEndsAt: null }), now)).toMatchObject({ effectiveStatus: 'TRIALING', trialDaysLeft: null });
  });
});
