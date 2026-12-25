import { TRIAL_REMINDER_DAYS, type SubscriptionSummary } from '@stocklayer/shared';

const DAY = 24 * 60 * 60 * 1000;

export interface SubscriptionRow {
  status: 'TRIALING' | 'ACTIVE' | 'EXPIRED';
  trialEndsAt: Date | null;
  currentPeriodEnd: Date | null;
  pendingEffectiveAt: Date | null;
  plan: { code: string; name: string; maxUsers: number; maxWarehouses: number; maxProducts: number };
  pendingPlan: { code: string } | null;
}

/**
 * Pure function: what the subscription means right now.
 * - A trial whose end date has passed counts as EXPIRED, even before the
 *   database row is updated (so access is restricted on time).
 * - EXPIRED means read-only (team decision): users can log in and view,
 *   but not create or change; only the Owner can choose a plan.
 */
export function describeSubscription(row: SubscriptionRow, now: Date = new Date()): SubscriptionSummary {
  let effectiveStatus = row.status;
  if (row.status === 'TRIALING' && row.trialEndsAt && row.trialEndsAt.getTime() <= now.getTime()) {
    effectiveStatus = 'EXPIRED';
  }

  let trialDaysLeft: number | null = null;
  if (effectiveStatus === 'TRIALING' && row.trialEndsAt) {
    trialDaysLeft = Math.ceil((row.trialEndsAt.getTime() - now.getTime()) / DAY);
  }

  return {
    status: row.status,
    effectiveStatus,
    planCode: row.plan.code,
    planName: row.plan.name,
    limits: { users: row.plan.maxUsers, warehouses: row.plan.maxWarehouses, products: row.plan.maxProducts },
    trialEndsAt: row.trialEndsAt?.toISOString() ?? null,
    trialDaysLeft,
    showTrialReminder: trialDaysLeft !== null && trialDaysLeft <= TRIAL_REMINDER_DAYS,
    readOnly: effectiveStatus === 'EXPIRED',
    currentPeriodEnd: row.currentPeriodEnd?.toISOString() ?? null,
    pendingPlanCode: row.pendingPlan?.code ?? null,
    pendingEffectiveAt: row.pendingEffectiveAt?.toISOString() ?? null,
  };
}
