import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  adminOrgListQuerySchema, suspendOrgSchema,
  type AdminOrgListQuery, type AdminOrganizationRow, type AdminOverview, type FailedLoginGroup, type Paginated,
  type SuspendOrgInput,
} from '@stocklayer/shared';
import type { Prisma } from '../../../generated/prisma/client.js';
import { AuditService } from '../../../core/audit/audit.service.js';
import { SuperAdminOnly } from '../../../core/auth/access.decorators.js';
import { Errors } from '../../../core/errors/app-error.js';
import { PrismaService } from '../../../core/prisma/prisma.service.js';
import { IdParam } from '../../../core/validation/id-param.pipe.js';
import { ZodValidationPipe } from '../../../core/validation/zod-validation.pipe.js';
import { toAuditEntry } from '../audit/to-entry.js';
import { describeSubscription } from '../subscription/subscription-state.js';

const DAY = 24 * 60 * 60 * 1000;

/**
 * PLATFORM ADMIN (security rule 9): the ONLY place that works across
 * organizations. Every route is @SuperAdminOnly, uses the unscoped
 * PrismaService on purpose, and every change is audited (actor = the
 * Super Admin, organizationId = the affected organization).
 */
@ApiTags('admin')
@Controller('admin')
@SuperAdminOnly()
export class AdminController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  @Get('overview')
  @ApiOperation({ summary: 'Super Admin: platform numbers' })
  async overview(): Promise<AdminOverview> {
    const now = new Date();
    const [orgs, suspended, newOrgs, subs, users, activeUsers, failed, locked, recent] = await Promise.all([
      this.prisma.organization.count(),
      this.prisma.organization.count({ where: { status: 'SUSPENDED' } }),
      this.prisma.organization.count({ where: { createdAt: { gte: new Date(now.getTime() - 7 * DAY) } } }),
      this.prisma.subscription.findMany({ include: { plan: true, pendingPlan: true } }),
      this.prisma.user.count({ where: { isSuperAdmin: false } }),
      this.prisma.user.count({ where: { isSuperAdmin: false, status: 'ACTIVE' } }),
      this.prisma.loginAttempt.count({ where: { success: false, createdAt: { gte: new Date(now.getTime() - DAY) } } }),
      this.prisma.user.count({ where: { lockedUntil: { gt: now } } }),
      this.prisma.auditLog.findMany({
        where: { action: { startsWith: 'admin.' } },
        orderBy: { createdAt: 'desc' },
        take: 8,
        include: { actor: { select: { id: true, name: true, email: true } } },
      }),
    ]);
    const bySub = { TRIALING: 0, ACTIVE: 0, EXPIRED: 0 };
    for (const s of subs) bySub[describeSubscription(s, now).effectiveStatus]++;
    return {
      organizations: { total: orgs, active: orgs - suspended, suspended, newLast7Days: newOrgs },
      subscriptions: bySub,
      users: { total: users, active: activeUsers },
      failedLogins24h: failed,
      lockedAccounts: locked,
      recentAdminActions: recent.map(toAuditEntry),
    };
  }

  @Get('organizations')
  @ApiOperation({ summary: 'Super Admin: all organizations (search, status filter, pagination)' })
  async organizations(@Query(new ZodValidationPipe(adminOrgListQuerySchema)) q: AdminOrgListQuery): Promise<Paginated<AdminOrganizationRow>> {
    const where: Prisma.OrganizationWhereInput = {
      ...(q.status ? { status: q.status } : {}),
      ...(q.q ? { OR: [{ name: { contains: q.q, mode: 'insensitive' } }, { email: { contains: q.q, mode: 'insensitive' } }] } : {}),
    };
    const [total, rows] = await Promise.all([
      this.prisma.organization.count({ where }),
      this.prisma.organization.findMany({
        where,
        orderBy: [{ [q.sort]: q.dir }, { id: 'asc' }],
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
        include: { subscription: { include: { plan: true, pendingPlan: true } }, _count: { select: { users: true } } },
      }),
    ]);
    return {
      items: rows.map((o) => ({
        id: o.id, name: o.name, email: o.email, status: o.status, suspendedReason: o.suspendedReason,
        createdAt: o.createdAt.toISOString(),
        planName: o.subscription?.plan.name ?? null,
        subscriptionStatus: o.subscription ? describeSubscription(o.subscription).effectiveStatus : null,
        userCount: o._count.users,
      })),
      total, page: q.page, pageSize: q.pageSize,
    };
  }

  @Post('organizations/:id/suspend')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Super Admin: suspend an organization (all its users are blocked on their next request)' })
  async suspend(@Param('id', IdParam()) id: string, @Body(new ZodValidationPipe(suspendOrgSchema)) body: SuspendOrgInput): Promise<void> {
    await this.audit.track({ action: 'admin.organization.suspend', entityType: 'Organization', entityId: id, organizationId: id, metadata: { reason: body.reason } }, async () => {
      const done = await this.prisma.organization.updateMany({
        where: { id, status: 'ACTIVE' },
        data: { status: 'SUSPENDED', suspendedAt: new Date(), suspendedReason: body.reason },
      });
      if (done.count === 0) await this.explainNoChange(id, 'SUSPENDED');
    });
  }

  @Post('organizations/:id/reactivate')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Super Admin: reactivate a suspended organization' })
  async reactivate(@Param('id', IdParam()) id: string): Promise<void> {
    await this.audit.track({ action: 'admin.organization.reactivate', entityType: 'Organization', entityId: id, organizationId: id }, async () => {
      const done = await this.prisma.organization.updateMany({
        where: { id, status: 'SUSPENDED' },
        data: { status: 'ACTIVE', suspendedAt: null, suspendedReason: null },
      });
      if (done.count === 0) await this.explainNoChange(id, 'ACTIVE');
    });
  }

  @Get('failed-logins')
  @ApiOperation({ summary: 'Super Admin: failed login attempts in the last 24 hours, grouped by email' })
  async failedLogins(): Promise<FailedLoginGroup[]> {
    const now = new Date();
    const rows = await this.prisma.loginAttempt.findMany({
      where: { success: false, createdAt: { gte: new Date(now.getTime() - DAY) } },
      orderBy: { createdAt: 'desc' },
      take: 2000,
    });
    const groups = new Map<string, FailedLoginGroup>();
    for (const r of rows) {
      const g = groups.get(r.email);
      if (g) {
        g.failures++;
        if (r.reason && !g.reasons.includes(r.reason)) g.reasons.push(r.reason);
      } else {
        groups.set(r.email, { email: r.email, failures: 1, lastAttemptAt: r.createdAt.toISOString(), lastIp: r.ip, reasons: r.reason ? [r.reason] : [], locked: false });
      }
    }
    const lockedEmails = new Set(
      (await this.prisma.user.findMany({ where: { email: { in: [...groups.keys()] }, lockedUntil: { gt: now } }, select: { email: true } })).map((u) => u.email),
    );
    return [...groups.values()].map((g) => ({ ...g, locked: lockedEmails.has(g.email) })).sort((a, b) => b.failures - a.failures).slice(0, 50);
  }

  private async explainNoChange(id: string, target: 'ACTIVE' | 'SUSPENDED'): Promise<never> {
    const org = await this.prisma.organization.findUnique({ where: { id }, select: { status: true } });
    if (!org) throw Errors.notFound('Organization');
    throw Errors.conflict('NO_CHANGE', target === 'SUSPENDED' ? 'This organization is already suspended.' : 'This organization is already active.');
  }
}
