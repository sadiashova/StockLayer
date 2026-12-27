import { Controller, Get, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { dashboardQuerySchema, ORG_DEFAULTS, type DashboardQuery, type DashboardSummary } from '@stocklayer/shared';
import { CurrentAuth, RequirePermissions } from '../../../core/auth/access.decorators.js';
import type { AuthContext } from '../../../core/context/request-context.js';
import { PlanLimitService } from '../../../core/limits/plan-limit.service.js';
import { TenantPrismaService } from '../../../core/tenancy/tenant-prisma.service.js';
import { ZodValidationPipe } from '../../../core/validation/zod-validation.pipe.js';
import { resolvePeriod } from './dashboard-period.js';
import { loadDashboardWidgets } from './dashboard-widgets.js';

@ApiTags('dashboard')
@Controller('dashboard')
export class DashboardController {
  constructor(
    private readonly tenant: TenantPrismaService,
    private readonly limits: PlanLimitService,
  ) {}

  @Get()
  @RequirePermissions('dashboard.read')
  @ApiOperation({ summary: 'Dashboard numbers. Sales, profit and activity follow ?range=today|7d|30d|month|custom (&from=&to=); stock and open orders are as of now' })
  async summary(
    @CurrentAuth() auth: AuthContext,
    @Query(new ZodValidationPipe(dashboardQuerySchema)) query: DashboardQuery,
  ): Promise<DashboardSummary> {
    const db = this.tenant.db;
    const canAudit = auth.permissions.has('audit.read');
    const settings = await db.organizationSettings.findFirst({ select: { updatedAt: true, timezone: true } });
    const { period, createdAt } = resolvePeriod(query, settings?.timezone ?? ORG_DEFAULTS.timezone);
    const [byStatus, usage, pendingApprovals, recent, activityCount, widgets] = await Promise.all([
      db.user.groupBy({ by: ['status'], _count: { _all: true } }),
      this.limits.usage(),
      db.approvalRequest.count({ where: { status: 'PENDING' } }),
      canAudit
        ? db.auditLog.findMany({
            where: { createdAt },
            orderBy: { createdAt: 'desc' },
            take: 6,
            include: { actor: { select: { id: true, name: true, email: true } } },
          })
        : Promise.resolve(null),
      canAudit ? db.auditLog.count({ where: { createdAt } }) : null,
      loadDashboardWidgets(db, (p) => auth.permissions.has(p), period, createdAt),
    ]);
    const count = (s: string) => byStatus.find((r) => r.status === s)?._count._all ?? 0;
    const org = await db.organization.findFirst({ select: { createdAt: true } });
    const settingsTouched = Boolean(settings && org && settings.updatedAt.getTime() - org.createdAt.getTime() > 60_000);
    const teamSize = count('ACTIVE') + count('INVITED');

    return {
      period,
      activityCount,
      users: { active: count('ACTIVE'), invited: count('INVITED'), deactivated: count('DEACTIVATED') },
      usage,
      pendingApprovals,
      recentActivity:
        recent?.map((r) => ({
          id: r.id, action: r.action, outcome: r.outcome, entityType: r.entityType, entityId: r.entityId,
          errorMessage: r.errorMessage, metadata: r.metadata, actor: r.actor, ip: r.ip, requestId: r.requestId,
          createdAt: r.createdAt.toISOString(),
        })) ?? null,
      gettingStarted: [
        { key: 'org', label: 'Create your organization', done: true, href: '/settings' },
        { key: 'settings', label: 'Review currency, timezone and tax settings', done: settingsTouched, href: '/settings' },
        { key: 'team', label: 'Invite your team', done: teamSize > 1, href: '/users' },
        { key: 'warehouse', label: 'Add a warehouse', done: (usage.warehouses.used ?? 0) > 0, href: '/inventory/warehouses' },
        { key: 'product', label: 'Add your first product', done: (usage.products.used ?? 0) > 0, href: '/inventory/products' },
      ],
      widgets,
    };
  }
}
