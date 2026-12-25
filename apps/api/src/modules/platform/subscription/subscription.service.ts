import { Injectable } from '@nestjs/common';
import type { SubscriptionOverview } from '@stocklayer/shared';
import { AuditService } from '../../../core/audit/audit.service.js';
import { RequestContext } from '../../../core/context/request-context.js';
import { Errors } from '../../../core/errors/app-error.js';
import { PlanLimitService } from '../../../core/limits/plan-limit.service.js';
import { TenantPrismaService, type TenantTx } from '../../../core/tenancy/tenant-prisma.service.js';
import { PERIOD_MS, planChangeKind } from './subscription-lifecycle.js';
import { describeSubscription } from './subscription-state.js';

/**
 * Plan changes for the logged-in organization. NO REAL PAYMENTS: the "demo payment"
 * just marks the period as paid (clearly labelled in the UI).
 *  - Trial or expired: choosing a plan = demo payment → ACTIVE for 30 days.
 *  - Upgrade: takes effect immediately (team decision).
 *  - Downgrade: scheduled for the end of the current period (team decision);
 *    if usage is above the new limits, data is kept but creates are blocked.
 */
@Injectable()
export class SubscriptionService {
  constructor(
    private readonly tenant: TenantPrismaService,
    private readonly limits: PlanLimitService,
    private readonly audit: AuditService,
  ) {}

  async overview(): Promise<SubscriptionOverview> {
    const [sub, usage, plans] = await Promise.all([
      this.tenant.db.subscription.findFirst({ include: { plan: true, pendingPlan: true } }),
      this.limits.usage(),
      this.tenant.db.plan.findMany({ where: { isActive: true }, orderBy: { sortOrder: 'asc' } }),
    ]);
    if (!sub) throw Errors.notFound('Subscription');
    return {
      subscription: describeSubscription(sub),
      usage,
      plans: plans.map((p) => ({
        code: p.code, name: p.name, priceMonthlyBdt: p.priceMonthlyBdt, features: p.features,
        limits: { users: p.maxUsers, warehouses: p.maxWarehouses, products: p.maxProducts },
      })),
    };
  }

  /** Trial or expired subscription: pay (demo) for a plan and become ACTIVE. */
  async demoPayment(planCode: string, now = new Date()): Promise<SubscriptionOverview> {
    await this.audit.track({ action: 'subscription.demo_payment', entityType: 'Subscription', metadata: { planCode, demo: true } }, () =>
      this.inLockedTx(async (tx, sub) => {
        const state = describeSubscription(sub, now);
        if (state.effectiveStatus === 'ACTIVE') {
          throw Errors.conflict('ALREADY_ACTIVE', 'Your subscription is already active. Use "Change plan" to upgrade or downgrade.');
        }
        const plan = await this.findPlan(tx, planCode);
        await tx.subscription.update({
          where: { id: sub.id },
          data: {
            planId: plan.id, status: 'ACTIVE', trialEndsAt: null,
            currentPeriodStart: now, currentPeriodEnd: new Date(now.getTime() + PERIOD_MS),
            pendingPlanId: null, pendingEffectiveAt: null,
          },
        });
      }),
    );
    return this.overview();
  }

  /** Active subscription: upgrade now, or schedule a downgrade for the end of the period. */
  async changePlan(planCode: string, now = new Date()): Promise<SubscriptionOverview> {
    const change = await this.audit.track({ action: 'subscription.change_plan', entityType: 'Subscription', metadata: { planCode } }, () =>
      this.inLockedTx(async (tx, sub) => {
        if (describeSubscription(sub, now).effectiveStatus !== 'ACTIVE') {
          throw Errors.conflict('NOT_ACTIVE', 'Choose a plan with the demo payment first.');
        }
        const plan = await this.findPlan(tx, planCode);
        const kind = planChangeKind(sub.plan.priceMonthlyBdt, plan.priceMonthlyBdt);
        if (kind === 'same') throw Errors.conflict('SAME_PLAN', `You are already on the ${plan.name} plan.`);
        if (kind === 'upgrade') {
          await tx.subscription.update({ where: { id: sub.id }, data: { planId: plan.id, pendingPlanId: null, pendingEffectiveAt: null } });
        } else {
          await tx.subscription.update({
            where: { id: sub.id },
            data: { pendingPlanId: plan.id, pendingEffectiveAt: sub.currentPeriodEnd ?? now },
          });
        }
        return { kind, subscriptionId: sub.id, from: sub.plan.code, to: plan.code, periodEnd: sub.currentPeriodEnd };
      }),
    );
    // Written after the transaction (never inside it, see D42).
    await this.audit.log({
      action: `subscription.${change.kind}`,
      entityType: 'Subscription',
      entityId: change.subscriptionId,
      metadata: { from: change.from, to: change.to, effective: change.kind === 'upgrade' ? 'now' : change.periodEnd?.toISOString() },
    });
    return this.overview();
  }

  async cancelPendingChange(): Promise<SubscriptionOverview> {
    await this.audit.track({ action: 'subscription.cancel_change', entityType: 'Subscription' }, () =>
      this.inLockedTx(async (tx, sub) => {
        if (!sub.pendingPlanId) throw Errors.conflict('NO_PENDING_CHANGE', 'There is no scheduled plan change.');
        await tx.subscription.update({ where: { id: sub.id }, data: { pendingPlanId: null, pendingEffectiveAt: null } });
      }),
    );
    return this.overview();
  }

  private async findPlan(tx: TenantTx, code: string) {
    const plan = await tx.plan.findUnique({ where: { code } });
    if (!plan || !plan.isActive) throw Errors.validation({ planCode: 'Choose a plan from the list.' });
    return plan;
  }

  private inLockedTx<T>(work: (tx: TenantTx, sub: NonNullable<Awaited<ReturnType<TenantTx['subscription']['findFirst']>>> & { plan: { priceMonthlyBdt: number; code: string; name: string; maxUsers: number; maxWarehouses: number; maxProducts: number }; pendingPlan: { code: string } | null }) => Promise<T>): Promise<T> {
    const organizationId = RequestContext.auth()?.organizationId;
    if (!organizationId) throw Errors.forbidden();
    return this.tenant.db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "Organization" WHERE id = ${organizationId} FOR UPDATE`;
      const sub = await tx.subscription.findFirst({ include: { plan: true, pendingPlan: true } });
      if (!sub) throw Errors.notFound('Subscription');
      return work(tx, sub);
    });
  }
}
