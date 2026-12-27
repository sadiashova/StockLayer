import { Controller, Get, Query, Res } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { LIMITED_RESOURCES, reportRangeSchema, type ReportRange, type SubscriptionUsageReport, type UserActivityRow } from '@stocklayer/shared';
import type { Response } from 'express';
import { RequirePermissions } from '../../../core/auth/access.decorators.js';
import { PlanLimitService } from '../../../core/limits/plan-limit.service.js';
import { PrismaService } from '../../../core/prisma/prisma.service.js';
import { dhakaRange, ReportService } from '../../../core/reports/report.service.js';
import { TenantPrismaService } from '../../../core/tenancy/tenant-prisma.service.js';
import { ZodValidationPipe } from '../../../core/validation/zod-validation.pipe.js';
import { describeSubscription } from '../subscription/subscription-state.js';

@ApiTags('reports')
@Controller('reports')
export class ReportsController {
  constructor(
    private readonly tenant: TenantPrismaService,
    private readonly prisma: PrismaService,
    private readonly limits: PlanLimitService,
    private readonly reports: ReportService,
  ) {}

  @Get('user-activity')
  @RequirePermissions('reports.read')
  @ApiOperation({ summary: 'Per user: logins, failed logins, actions and last activity in a date range (Asia/Dhaka days)' })
  async userActivity(@Query(new ZodValidationPipe(reportRangeSchema)) range: ReportRange): Promise<UserActivityRow[]> {
    const createdAt = dhakaRange(range.from, range.to);
    const users = await this.tenant.db.user.findMany({ include: { role: true }, orderBy: { name: 'asc' } });
    const ids = users.map((u) => u.id);
    const [attempts, actions] = await Promise.all([
      // LoginAttempt is a platform table: filtered to this organization's user ids.
      this.prisma.loginAttempt.groupBy({
        by: ['userId', 'success'],
        where: { userId: { in: ids }, createdAt },
        _count: { _all: true },
      }),
      this.tenant.db.auditLog.groupBy({
        by: ['actorUserId'],
        where: { actorUserId: { in: ids }, createdAt, action: { notIn: ['auth.login', 'auth.logout'] } },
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

  @Get('user-activity/export')
  @RequirePermissions('reports.read')
  @ApiOperation({ summary: 'User activity report as CSV' })
  async exportUserActivity(
    @Query(new ZodValidationPipe(reportRangeSchema)) range: ReportRange,
    @Res({ passthrough: true }) res: Response,
  ): Promise<string> {
    const rows = await this.userActivity(range);
    return this.reports.csv(res, await this.reports.build({
      key: 'user-activity',
      title: 'User activity',
      filters: [{ label: 'From', value: range.from }, { label: 'To', value: range.to }],
      columns: [
        { key: 'name', label: 'User', type: 'text' },
        { key: 'email', label: 'Email', type: 'text' },
        { key: 'role', label: 'Role', type: 'text' },
        { key: 'status', label: 'Status', type: 'text' },
        { key: 'logins', label: 'Logins', type: 'number' },
        { key: 'failedLogins', label: 'Failed logins', type: 'number' },
        { key: 'actions', label: 'Actions', type: 'number' },
        { key: 'lastActiveAt', label: 'Last active', type: 'datetime' },
      ],
      rows: rows.map((r) => ({ ...r })),
    }));
  }

  @Get('subscription-usage/export')
  @RequirePermissions('reports.read')
  @ApiOperation({ summary: 'Subscription usage report as CSV' })
  async exportSubscriptionUsage(@Res({ passthrough: true }) res: Response): Promise<string> {
    const usage = await this.subscriptionUsage();
    return this.reports.csv(res, await this.reports.build({
      key: 'subscription-usage',
      title: 'Subscription usage',
      notes: [`Plan: ${usage.planName} (${usage.status.toLowerCase()})`],
      columns: [
        { key: 'resource', label: 'Resource', type: 'text' },
        { key: 'used', label: 'Used', type: 'number' },
        { key: 'limit', label: 'Limit', type: 'number' },
        { key: 'percent', label: 'Used %', type: 'percent' },
      ],
      rows: usage.rows.map((r) => ({ ...r })),
    }));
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
