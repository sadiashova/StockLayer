import { Controller, Get, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { auditListQuerySchema, type AuditListQuery, type AuditLogEntry, type Paginated } from '@stocklayer/shared';
import type { Prisma } from '../../../generated/prisma/client.js';
import { RequirePermissions } from '../../../core/auth/access.decorators.js';
import { TenantPrismaService } from '../../../core/tenancy/tenant-prisma.service.js';
import { ZodValidationPipe } from '../../../core/validation/zod-validation.pipe.js';

const DAY = 24 * 60 * 60 * 1000;

/** Dates are whole days in Asia/Dhaka (UTC+6, no daylight saving). */
function dhakaDayStart(date: string): Date {
  return new Date(`${date}T00:00:00+06:00`);
}

@ApiTags('audit')
@Controller('audit-logs')
export class AuditController {
  constructor(private readonly tenant: TenantPrismaService) {}

  @Get()
  @RequirePermissions('audit.read')
  @ApiOperation({ summary: "The organization's audit log (filters, newest first, pagination)" })
  async list(@Query(new ZodValidationPipe(auditListQuerySchema)) q: AuditListQuery): Promise<Paginated<AuditLogEntry>> {
    const where: Prisma.AuditLogWhereInput = {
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
}
