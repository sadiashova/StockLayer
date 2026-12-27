import { Controller, Get, Query, Res } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { auditListQuerySchema, type AuditListQuery, type AuditLogEntry, type Paginated } from '@stocklayer/shared';
import type { Response } from 'express';
import type { Prisma } from '../../../generated/prisma/client.js';
import { RequirePermissions } from '../../../core/auth/access.decorators.js';
import { ReportService } from '../../../core/reports/report.service.js';
import { TenantPrismaService } from '../../../core/tenancy/tenant-prisma.service.js';
import { ZodValidationPipe } from '../../../core/validation/zod-validation.pipe.js';

const DAY = 24 * 60 * 60 * 1000;
/** The newest rows are exported; the file says so when there were more. */
const EXPORT_MAX_ROWS = 10_000;

/** Dates are whole days in Asia/Dhaka (UTC+6, no daylight saving). */
function dhakaDayStart(date: string): Date {
  return new Date(`${date}T00:00:00+06:00`);
}

@ApiTags('audit')
@Controller('audit-logs')
export class AuditController {
  constructor(
    private readonly tenant: TenantPrismaService,
    private readonly reports: ReportService,
  ) {}

  @Get()
  @RequirePermissions('audit.read')
  @ApiOperation({ summary: "The organization's audit log (filters, newest first, pagination)" })
  async list(@Query(new ZodValidationPipe(auditListQuerySchema)) q: AuditListQuery): Promise<Paginated<AuditLogEntry>> {
    const where = this.where(q);
    const [total, rows] = await Promise.all([
      this.tenant.db.auditLog.count({ where }),
      this.tenant.db.auditLog.findMany({
        where,
        orderBy: [{ [q.sort]: q.dir }, { id: 'desc' }],
        include: { actor: { select: { id: true, name: true, email: true } } },
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
      }),
    ]);
    return {
      items: rows.map((r) => ({
        id: r.id, action: r.action, outcome: r.outcome, entityType: r.entityType, entityId: r.entityId,
        errorMessage: r.errorMessage, metadata: r.metadata, actor: r.actor, ip: r.ip, requestId: r.requestId,
        createdAt: r.createdAt.toISOString(),
      })),
      total, page: q.page, pageSize: q.pageSize,
    };
  }

  @Get('export')
  @RequirePermissions('audit.read')
  @ApiOperation({ summary: 'The audit log as CSV (same filters as the list, newest 10,000 rows)' })
  async export(
    @Query(new ZodValidationPipe(auditListQuerySchema)) q: AuditListQuery,
    @Res({ passthrough: true }) res: Response,
  ): Promise<string> {
    const where = this.where(q);
    const [total, rows] = await Promise.all([
      this.tenant.db.auditLog.count({ where }),
      this.tenant.db.auditLog.findMany({
        where, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: EXPORT_MAX_ROWS,
        include: { actor: { select: { name: true, email: true } } },
      }),
    ]);
    const used: [string, string | undefined][] = [
      ['Search', q.q], ['Area', q.action], ['Result', q.outcome], ['Record type', q.entityType], ['User id', q.actorUserId], ['From', q.from], ['To', q.to],
    ];
    return this.reports.csv(res, await this.reports.build({
      key: 'audit-log',
      title: 'Audit log',
      filters: used.flatMap(([label, value]) => (value ? [{ label, value }] : [])),
      notes: total > rows.length ? [`Only the newest ${rows.length} of ${total} entries are in this file. Use a shorter date range to get the rest.`] : [],
      columns: [
        { key: 'at', label: 'When', type: 'datetime' },
        { key: 'action', label: 'Action', type: 'text' },
        { key: 'outcome', label: 'Result', type: 'text' },
        { key: 'actor', label: 'By', type: 'text' },
        { key: 'email', label: 'Email', type: 'text' },
        { key: 'entityType', label: 'Record type', type: 'text' },
        { key: 'entityId', label: 'Record id', type: 'text' },
        { key: 'error', label: 'Reason', type: 'text' },
        { key: 'ip', label: 'IP address', type: 'text' },
      ],
      rows: rows.map((r) => ({
        at: r.createdAt.toISOString(), action: r.action, outcome: r.outcome, actor: r.actor?.name ?? null, email: r.actor?.email ?? null,
        entityType: r.entityType, entityId: r.entityId, error: r.errorMessage, ip: r.ip,
      })),
    }));
  }

  private where(q: AuditListQuery): Prisma.AuditLogWhereInput {
    return {
      ...(q.action ? { action: { startsWith: q.action } } : {}),
      ...(q.outcome ? { outcome: q.outcome } : {}),
      ...(q.entityType ? { entityType: q.entityType } : {}),
      ...(q.actorUserId ? { actorUserId: q.actorUserId } : {}),
      ...(q.from || q.to
        ? {
            createdAt: {
              ...(q.from ? { gte: dhakaDayStart(q.from) } : {}),
              ...(q.to ? { lt: new Date(dhakaDayStart(q.to).getTime() + DAY) } : {}),
            },
          }
        : {}),
      ...(q.q
        ? {
            OR: [
              { action: { contains: q.q, mode: 'insensitive' } },
              { entityId: { contains: q.q, mode: 'insensitive' } },
              { errorMessage: { contains: q.q, mode: 'insensitive' } },
              { actor: { email: { contains: q.q, mode: 'insensitive' } } },
            ],
          }
        : {}),
    };
  }
}
