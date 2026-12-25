import { BILLING_PERIOD_DAYS } from '@stocklayer/shared';

const DAY = 24 * 60 * 60 * 1000;
export const PERIOD_MS = BILLING_PERIOD_DAYS * DAY;

export interface LifecycleRow {
  status: 'TRIALING' | 'ACTIVE' | 'EXPIRED';
  planId: string;
  trialEndsAt: Date | null;
  currentPeriodStart: Date | null;
  currentPeriodEnd: Date | null;
  pendingPlanId: string | null;
  pendingEffectiveAt: Date | null;
}

export interface LifecyclePatch {
  data: Partial<Omit<LifecycleRow, 'status'>> & { status?: LifecycleRow['status'] };
  events: ('trial.expired' | 'period.renewed' | 'downgrade.applied')[];
}

/**
 * Pure function: what must change in a stored subscription because time has passed.
 * Returns null when nothing is due. Applied lazily (on the next request), so no
 * background job is needed for the demo.
 *
 * - A trial that has ended becomes EXPIRED (read-only, team decision).
 * - A paid (demo) period that has ended renews for another period; the demo
 *   assumes the payment succeeds (no real payments).
 * - A scheduled downgrade takes effect at the end of the period it was booked for.
 */
export function dueLifecycleChanges(row: LifecycleRow, now: Date): LifecyclePatch | null {
  if (row.status === 'TRIALING' && row.trialEndsAt && row.trialEndsAt.getTime() <= now.getTime()) {
    return {
      data: { status: 'EXPIRED', pendingPlanId: null, pendingEffectiveAt: null },
      events: ['trial.expired'],
    };
  }
  if (row.status !== 'ACTIVE' || !row.currentPeriodEnd || row.currentPeriodEnd.getTime() > now.getTime()) return null;

  const events: LifecyclePatch['events'] = [];
  const data: LifecyclePatch['data'] = {};
  if (row.pendingPlanId && row.pendingEffectiveAt && row.pendingEffectiveAt.getTime() <= now.getTime()) {
    data.planId = row.pendingPlanId;
    data.pendingPlanId = null;
    data.pendingEffectiveAt = null;
    events.push('downgrade.applied');
  }
  let start = row.currentPeriodEnd;
  let end = new Date(start.getTime() + PERIOD_MS);
  while (end.getTime() <= now.getTime()) {
    start = end;
    end = new Date(start.getTime() + PERIOD_MS);
  }
  data.currentPeriodStart = start;
  data.currentPeriodEnd = end;
  events.push('period.renewed');
  return { data, events };
}

export type PlanChangeKind = 'same' | 'upgrade' | 'downgrade';

/** Upgrade = a more expensive plan (takes effect now); downgrade = cheaper (end of period). */
export function planChangeKind(currentPrice: number, targetPrice: number): PlanChangeKind {
  if (targetPrice === currentPrice) return 'same';
  return targetPrice > currentPrice ? 'upgrade' : 'downgrade';
}
