import { HttpStatus, Injectable } from '@nestjs/common';
import { LIMITED_RESOURCES, type LimitedResource } from '@stocklayer/shared';
import { AuditService } from '../audit/audit.service.js';
import { RequestContext } from '../context/request-context.js';
import { AppError, Errors } from '../errors/app-error.js';
import { TenantPrismaService, type TenantTx } from '../tenancy/tenant-prisma.service.js';
import { checkLimit } from './limit-check.js';

/** Counts the current usage of one resource for the logged-in organization (tenant-scoped tx). */
export type UsageCounter = (tx: TenantTx, organizationId: string) => Promise<number>;

export interface ResourceUsage {
  /** null when no module has registered a counter yet (e.g. products before Member 2's module exists). */
  used: number | null;
  limit: number;
}

/**
 * PLAN LIMITS (users, warehouses, products), safe under concurrency.
 *
 * Every limited create runs inside one transaction that first LOCKS the
 * organization row. A second create for the same organization waits for the
 * first to commit, then counts again, so two requests can never both take
 * the last free place.
 *
 *   // Member 2, once at start-up (e.g. in onModuleInit):
 *   this.limits.registerCounter('warehouses', (tx) => tx.warehouse.count());
 *
 *   // When creating:
 *   return this.limits.createWithinLimit('warehouses', (tx) => tx.warehouse.create({ data }));
 */
@Injectable()
export class PlanLimitService {
  private readonly counters = new Map<LimitedResource, UsageCounter>();

  constructor(
    private readonly tenant: TenantPrismaService,
    private readonly audit: AuditService,
  ) {
    // Users who hold a seat: active and invited (deactivated users free their seat).
    this.registerCounter('users', (tx) => tx.user.count({ where: { status: { not: 'DEACTIVATED' } } }));
  }

  registerCounter(resource: LimitedResource, counter: UsageCounter): void {
    if (this.counters.has(resource)) throw new Error(`A usage counter for "${resource}" is already registered.`);
    this.counters.set(resource, counter);
  }

  /** Runs `create` only if the plan has room for `amount` more; all in one locked transaction. */
  async createWithinLimit<T>(resource: LimitedResource, create: (tx: TenantTx) => Promise<T>, amount = 1): Promise<T> {
    try {
      return await this.tenant.db.$transaction(async (tx) => {
        await this.assertWithinLimit(tx, resource, amount);
        return create(tx);
      });
    } catch (err) {
      // Audited AFTER the transaction ended: writing the audit row inside it would
      // need a second connection while this one holds the lock (pool exhaustion
      // under load), and the row would be rolled back anyway.
      if (err instanceof PlanLimitError) {
        await this.audit.log({
          action: 'plan.limit.reached',
          outcome: 'FAILURE',
          errorMessage: err.code,
          metadata: { resource, ...err.details },
        });
      }
      throw err;
    }
  }

  /**
   * For code that already runs a tenant transaction: locks the organization row
   * (if not locked yet in this transaction) and throws PlanLimitError (PLAN_LIMIT_REACHED) when full.
   * Do not write audit rows inside the transaction; wrap the whole call in audit.track() instead.
   */
  async assertWithinLimit(tx: TenantTx, resource: LimitedResource, amount = 1): Promise<void> {
    const organizationId = RequestContext.auth()?.organizationId;
    if (!organizationId) throw Errors.forbidden();
    const counter = this.counters.get(resource);
    if (!counter) throw new Error(`No usage counter registered for "${resource}". Call registerCounter() first.`);

    await tx.$queryRaw`SELECT id FROM "Organization" WHERE id = ${organizationId} FOR UPDATE`;
    const subscription = await tx.subscription.findFirst({ include: { plan: true } });
    if (!subscription) throw Errors.forbidden('Your organization has no subscription.');
    const limit = limitOf(subscription.plan, resource);
    const used = await counter(tx, organizationId);
    const decision = checkLimit(resource, used, limit, amount, subscription.plan.name);
    if (!decision.ok) {
      throw new PlanLimitError(decision.message, { used, limit, adding: amount, plan: subscription.plan.code });
    }
  }

  /** Usage of every limited resource, for the subscription page. */
  async usage(): Promise<Record<LimitedResource, ResourceUsage>> {
    const organizationId = RequestContext.auth()?.organizationId;
    if (!organizationId) throw Errors.forbidden();
    return this.tenant.db.$transaction(async (tx) => {
      const subscription = await tx.subscription.findFirst({ include: { plan: true } });
      if (!subscription) throw Errors.forbidden('Your organization has no subscription.');
      const out = {} as Record<LimitedResource, ResourceUsage>;
      for (const resource of LIMITED_RESOURCES) {
        const counter = this.counters.get(resource);
        out[resource] = { used: counter ? await counter(tx, organizationId) : null, limit: limitOf(subscription.plan, resource) };
      }
      return out;
    });
  }
}

/** 403 PLAN_LIMIT_REACHED, with the numbers for the audit log. */
export class PlanLimitError extends AppError {
  constructor(
    message: string,
    readonly details: { used: number; limit: number; adding: number; plan: string },
  ) {
    super(HttpStatus.FORBIDDEN, 'PLAN_LIMIT_REACHED', message);
  }
}

function limitOf(plan: { maxUsers: number; maxWarehouses: number; maxProducts: number }, resource: LimitedResource): number {
  return resource === 'users' ? plan.maxUsers : resource === 'warehouses' ? plan.maxWarehouses : plan.maxProducts;
}
