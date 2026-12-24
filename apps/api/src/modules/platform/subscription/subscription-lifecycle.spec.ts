import { describe, expect, it } from 'vitest';
import { dueLifecycleChanges, PERIOD_MS, planChangeKind, type LifecycleRow } from './subscription-lifecycle.js';

const DAY = 24 * 60 * 60 * 1000;
const now = new Date('2026-12-25T06:00:00Z');
const row = (o: Partial<LifecycleRow>): LifecycleRow => ({
  status: 'ACTIVE', planId: 'growth', trialEndsAt: null, currentPeriodStart: null, currentPeriodEnd: null,
  pendingPlanId: null, pendingEffectiveAt: null, ...o,
});

describe('dueLifecycleChanges', () => {
  it('expires a trial whose end has passed and drops any scheduled change', () => {
    const p = dueLifecycleChanges(row({ status: 'TRIALING', trialEndsAt: new Date(now.getTime() - 1) }), now);
    expect(p).toEqual({ data: { status: 'EXPIRED', pendingPlanId: null, pendingEffectiveAt: null }, events: ['trial.expired'] });
  });

  it('leaves a running trial alone (also exactly 1 ms before the end)', () => {
    expect(dueLifecycleChanges(row({ status: 'TRIALING', trialEndsAt: new Date(now.getTime() + 1) }), now)).toBeNull();
  });

  it('expires a trial exactly at its end time', () => {
    expect(dueLifecycleChanges(row({ status: 'TRIALING', trialEndsAt: now }), now)?.events).toEqual(['trial.expired']);
  });

  it('does nothing for an active period that has not ended, or for EXPIRED', () => {
    expect(dueLifecycleChanges(row({ currentPeriodEnd: new Date(now.getTime() + DAY) }), now)).toBeNull();
    expect(dueLifecycleChanges(row({ status: 'EXPIRED' }), now)).toBeNull();
    expect(dueLifecycleChanges(row({ currentPeriodEnd: null }), now)).toBeNull();
  });

  it('renews an ended period for one more period', () => {
    const end = new Date(now.getTime() - DAY);
    const p = dueLifecycleChanges(row({ currentPeriodEnd: end }), now)!;
    expect(p.events).toEqual(['period.renewed']);
    expect(p.data.currentPeriodStart).toEqual(end);
    expect(p.data.currentPeriodEnd).toEqual(new Date(end.getTime() + PERIOD_MS));
  });

  it('skips several missed periods so the new period contains now', () => {
    const end = new Date(now.getTime() - 75 * DAY);
    const p = dueLifecycleChanges(row({ currentPeriodEnd: end }), now)!;
    expect(p.data.currentPeriodStart!.getTime()).toBeLessThanOrEqual(now.getTime());
    expect(p.data.currentPeriodEnd!.getTime()).toBeGreaterThan(now.getTime());
  });

  it('applies a scheduled downgrade at the end of the period', () => {
    const end = new Date(now.getTime() - 1000);
    const p = dueLifecycleChanges(row({ currentPeriodEnd: end, pendingPlanId: 'starter', pendingEffectiveAt: end }), now)!;
    expect(p.events).toEqual(['downgrade.applied', 'period.renewed']);
    expect(p.data).toMatchObject({ planId: 'starter', pendingPlanId: null, pendingEffectiveAt: null });
  });

  it('keeps a scheduled downgrade whose date is still in the future', () => {
    const p = dueLifecycleChanges(row({ currentPeriodEnd: new Date(now.getTime() - 1), pendingPlanId: 'starter', pendingEffectiveAt: new Date(now.getTime() + DAY) }), now)!;
    expect(p.data.planId).toBeUndefined();
    expect(p.events).toEqual(['period.renewed']);
  });
});

describe('planChangeKind', () => {
  it('compares prices', () => {
    expect(planChangeKind(3000, 8000)).toBe('upgrade');
    expect(planChangeKind(3000, 1000)).toBe('downgrade');
    expect(planChangeKind(3000, 3000)).toBe('same');
  });
});
