import { Injectable, Logger } from '@nestjs/common';
import { Prisma } from '../../generated/prisma/client.js';
import { RequestContext } from '../context/request-context.js';
import { AppError } from '../errors/app-error.js';
import { PrismaService } from '../prisma/prisma.service.js';

export interface AuditEntry {
  /** Dotted name, e.g. "user.role.change". */
  action: string;
  outcome?: 'SUCCESS' | 'FAILURE';
  entityType?: string;
  entityId?: string | null;
  metadata?: Record<string, unknown>;
  errorMessage?: string;
  /** Defaults to the logged-in user's organization. */
  organizationId?: string | null;
  /** Defaults to the logged-in user. */
  actorUserId?: string | null;
}

/**
 * The one shared audit function for the whole app (all three members use it).
 *
 * It writes with the main PrismaService, NOT inside the caller's transaction.
 * So when a business transaction fails and rolls back, the FAILURE audit row
 * is still saved (Phase 4 requirement).
 */
@Injectable()
export class AuditService {
  private readonly logger = new Logger('Audit');

  constructor(private readonly prisma: PrismaService) {}

  /** Writes one audit row. Never throws: a broken audit write is logged, not shown to the user. */
  async log(entry: AuditEntry): Promise<void> {
    const store = RequestContext.store();
    const auth = store?.auth;
    try {
      await this.prisma.auditLog.create({
        data: {
          action: entry.action,
          outcome: entry.outcome ?? 'SUCCESS',
          entityType: entry.entityType ?? null,
          entityId: entry.entityId ?? null,
          metadata: (entry.metadata ?? undefined) as Prisma.InputJsonValue | undefined,
          errorMessage: entry.errorMessage?.slice(0, 500) ?? null,
          organizationId: entry.organizationId !== undefined ? entry.organizationId : (auth?.organizationId ?? null),
          actorUserId: entry.actorUserId !== undefined ? entry.actorUserId : (auth?.userId ?? null),
          ip: store?.ip ?? null,
          requestId: store?.requestId ?? null,
        },
      });
    } catch (err) {
      this.logger.error(`Could not write audit log for "${entry.action}": ${(err as Error).message}`);
    }
  }

  /**
   * Runs `work` and records SUCCESS, or FAILURE with the error code, then
   * re-throws the error. Use it around critical actions:
   *
   *   return this.audit.track({ action: 'user.role.change', entityType: 'User', entityId: id },
   *     () => this.prisma.$transaction(async (tx) => { ... }));
   */
  async track<T>(entry: Omit<AuditEntry, 'outcome' | 'errorMessage'>, work: () => Promise<T>): Promise<T> {
    try {
      const result = await work();
      await this.log({ ...entry, outcome: 'SUCCESS' });
      return result;
    } catch (err) {
      await this.log({ ...entry, outcome: 'FAILURE', errorMessage: describeError(err) });
      throw err;
    }
  }
}

function describeError(err: unknown): string {
  if (err instanceof AppError) return `${err.code}: ${err.message}`;
  if (err instanceof Prisma.PrismaClientKnownRequestError) return `DB_${err.code}`;
  return err instanceof Error ? `${err.name}: ${err.message}` : 'Unknown error';
}
