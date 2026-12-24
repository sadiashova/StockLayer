import { Controller, Get } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { SubscriptionOverview } from '@stocklayer/shared';
import { CurrentAuth, RequirePermissions } from '../../../core/auth/access.decorators.js';
import type { AuthContext } from '../../../core/context/request-context.js';
import { Errors } from '../../../core/errors/app-error.js';
import { PlanLimitService } from '../../../core/limits/plan-limit.service.js';
import { TenantPrismaService } from '../../../core/tenancy/tenant-prisma.service.js';

@ApiTags('subscription')
@Controller('subscription')
export class SubscriptionController {
  constructor(
    private readonly tenant: TenantPrismaService,
    private readonly limits: PlanLimitService,
  ) {}

  @Get()
  @RequirePermissions('subscription.read')
  @ApiOperation({ summary: 'Current plan and status, usage against the plan limits, and all plans to compare' })
  async overview(@CurrentAuth() auth: AuthContext): Promise<SubscriptionOverview> {
    if (!auth.subscription) throw Errors.notFound('Subscription');
    const [usage, plans] = await Promise.all([
      this.limits.usage(),
      this.tenant.db.plan.findMany({ where: { isActive: true }, orderBy: { sortOrder: 'asc' } }),
    ]);
    return {
      subscription: auth.subscription,
      usage,
      plans: plans.map((p) => ({
        code: p.code, name: p.name, priceMonthlyBdt: p.priceMonthlyBdt, features: p.features,
        limits: { users: p.maxUsers, warehouses: p.maxWarehouses, products: p.maxProducts },
      })),
    };
  }
}
