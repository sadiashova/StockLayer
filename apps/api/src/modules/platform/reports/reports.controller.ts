import { Controller, Get, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { LIMITED_RESOURCES, reportRangeSchema, type ReportRange, type SubscriptionUsageReport, type UserActivityRow } from '@stocklayer/shared';
import { RequirePermissions } from '../../../core/auth/access.decorators.js';
import { PlanLimitService } from '../../../core/limits/plan-limit.service.js';
import { PrismaService } from '../../../core/prisma/prisma.service.js';
import { TenantPrismaService } from '../../../core/tenancy/tenant-prisma.service.js';
import { ZodValidationPipe } from '../../../core/validation/zod-validation.pipe.js';
import { describeSubscription } from '../subscription/subscription-state.js';

const DAY = 24 * 60 * 60 * 1000;
const dhakaDay = (d: string) => new Date(`${d}T00:00:00+06:00`);

@ApiTags('reports')
@Controller('reports')
export class ReportsController {
  constructor(
    private readonly tenant: TenantPrismaService,
    private readonly prisma: PrismaService,
    private readonly limits: PlanLimitService,
  ) {}

  @Get('user-activity')
  @RequirePermissions('reports.read')
  @ApiOperation({ summary: 'Per user: logins, failed logins, actions and last activity in a date range (Asia/Dhaka days)' })
  async userActivity(@Query(new ZodValidationPipe(reportRangeSchema)) range: ReportRange): Promise<UserActivityRow[]> {
    const gte = dhakaDay(range.from);
    const lt = new Date(dhakaDay(range.to).getTime() + DAY);
    const users = await this.tenant.db.user.findMany({ include: { role: true }, orderBy: { name: 'asc' } });
    const ids = users.map((u) => u.id);
    const [attempts, actions] = await Promise.all([
      // LoginAttempt is a platform table: filtered to this organization's user ids.
      this.prisma.loginAttempt.groupBy({
        by: ['userId', 'success'],
        where: { userId: { in: ids }, createdAt: { gte, lt } },
        _count: { _all: true },
      }),
      this.tenant.db.auditLog.groupBy({
        by: ['actorUserId'],
        where: { actorUserId: { in: ids }, createdAt: { gte, lt }, action: { notIn: ['auth.login', 'auth.logout'] } },
        _count: { _all: true },
        _max: { createdAt: true },
      }),
    ]);
    return users.map((u) => {
      const ok = attempts.find((a) => a.userId === u.id && a.success)?._count._all ?? 0;
      const failed = attempts.find((a) => a.userId === u.id && !a.success)?._count._all ?? 0;
      const act = actions.find((a) => a.actorUserId === u.id);
      const lastAction = act?._max.createdAt ?? null;
      const last = [u.lastLoginAt, lastAction].filter((d): d is Date => !!d).sort((a, b) => b.getTime() - a.getTime())[0];
      return {
        userId: u.id, name: u.name, email: u.email, role: u.role?.name ?? null, status: u.status,
        logins: ok, failedLogins: failed, actions: act?._count._all ?? 0, lastActiveAt: last?.toISOString() ?? null,
      };
    });
  }

  @Get('subscription-usage')
  @RequirePermissions('reports.read')
  @ApiOperation({ summary: 'Usage against plan limits and the history of plan changes' })
  async subscriptionUsage(): Promise<SubscriptionUsageReport> {
    const [sub, usage, changes] = await Promise.all([
      this.tenant.db.subscription.findFirstOrThrow({ include: { plan: true, pendingPlan: true } }),
      this.limits.usage(),
      this.tenant.db.auditLog.findMany({
        where: { action: { startsWith: 'subscription.' }, outcome: 'SUCCESS' },
        orderBy: { createdAt: 'desc' },
        take: 50,
      }),
    ]);
    return {
      planName: sub.plan.name,
      status: describeSubscription(sub).effectiveStatus,
      rows: LIMITED_RESOURCES.map((r) => ({
        resource: r,
        used: usage[r].used,
        limit: usage[r].limit,
        percent: usage[r].used === null ? null : Math.round((usage[r].used! / Math.max(1, usage[r].limit)) * 100),
      })),
      planChanges: changes.map((c) => ({
        at: c.createdAt.toISOString(),
        action: c.action,
        detail: c.metadata ? JSON.stringify(c.metadata) : '',
      })),
    };
  }
}
