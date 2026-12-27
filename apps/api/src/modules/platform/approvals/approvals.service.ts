import { HttpStatus, Injectable, OnModuleInit } from '@nestjs/common';
import {
  type ApprovalListQuery, type ApprovalSummary, type CreateApprovalInput, type Paginated, zodFieldErrors,
} from '@stocklayer/shared';
import { z } from 'zod';
import type { Prisma } from '../../../generated/prisma/client.js';
import { AuditService } from '../../../core/audit/audit.service.js';
import type { AuthContext } from '../../../core/context/request-context.js';
import { AppError, Errors } from '../../../core/errors/app-error.js';
import { currentOrganizationId, TenantPrismaService } from '../../../core/tenancy/tenant-prisma.service.js';
import { UsersService } from '../users/users.service.js';
import { canDecide, type ApprovalExecutor } from './approval-registry.js';

const include = {
  requestedBy: { select: { id: true, name: true } },
  decidedBy: { select: { id: true, name: true } },
} as const;
type Row = Prisma.ApprovalRequestGetPayload<{ include: typeof include }>;

/**
 * APPROVAL WORKFLOW (shared by all members).
 *   1. Someone with approvals.request creates a request (type + payload + reason).
 *   2. ANOTHER person with approvals.decide approves or denies it (no self-approval).
 *   3. On approval the registered executor performs the action as the decider.
 * Deciding is race-safe: the request is "claimed" with an update that only
 * succeeds while it is still PENDING, so two approvers cannot both act.
 */
@Injectable()
export class ApprovalsService implements OnModuleInit {
  private readonly executors = new Map<string, ApprovalExecutor<never>>();

  constructor(
    private readonly tenant: TenantPrismaService,
    private readonly audit: AuditService,
    private readonly users: UsersService,
  ) {}

  onModuleInit(): void {
    this.registerExecutor({
      type: 'user.role.change',
      label: "Change a user's role",
      decidePermission: 'users.manage',
      schema: z.object({ userId: z.uuid({ error: 'Choose a user.' }), roleId: z.uuid({ error: 'Choose a role.' }) }),
      validate: async (p) => {
        const [user, role] = await Promise.all([
          this.tenant.db.user.findUnique({ where: { id: p.userId }, select: { id: true, roleId: true } }),
          this.tenant.db.role.findUnique({ where: { id: p.roleId }, select: { id: true } }),
        ]);
        if (!user) throw Errors.validation({ 'payload.userId': 'Choose a user from the list.' });
        if (!role) throw Errors.validation({ 'payload.roleId': 'Choose a role from the list.' });
        if (user.roleId === role.id) throw Errors.validation({ 'payload.roleId': 'The user already has this role.' });
      },
      describe: async (p) => {
        const [user, role] = await Promise.all([
          this.tenant.db.user.findUnique({ where: { id: p.userId }, include: { role: true } }),
          this.tenant.db.role.findUnique({ where: { id: p.roleId } }),
        ]);
        return `Change ${user?.name ?? 'a removed user'}'s role from ${user?.role?.name ?? 'none'} to ${role?.name ?? 'a removed role'}`;
      },
      // Requesters may not have users.read, so the form gets just names and roles (same organization only).
      options: async () => {
        const [users, roles] = await Promise.all([
          this.tenant.db.user.findMany({ where: { status: 'ACTIVE' }, orderBy: { name: 'asc' }, select: { id: true, name: true, role: { select: { name: true } } } }),
          this.tenant.db.role.findMany({ orderBy: { rank: 'desc' }, select: { id: true, name: true } }),
        ]);
        return { users: users.map((u) => ({ id: u.id, name: u.name, roleName: u.role?.name ?? null })), roles };
      },
      execute: async (p, decider) => {
        await this.users.changeRole(decider, p.userId, p.roleId);
      },
    });
  }

  /** Member 2 / Member 3: call in your service's onModuleInit(). */
  registerExecutor<P>(executor: ApprovalExecutor<P>): void {
    if (this.executors.has(executor.type)) throw new Error(`Approval type "${executor.type}" is already registered.`);
    this.executors.set(executor.type, executor as unknown as ApprovalExecutor<never>);
  }

  types(): { type: string; label: string }[] {
    return [...this.executors.values()].map((e) => ({ type: e.type, label: e.label }));
  }

  async options(type: string): Promise<unknown> {
    const executor = this.executors.get(type);
    if (!executor) throw Errors.notFound('Request type');
    return executor.options ? executor.options() : {};
  }

  async create(auth: AuthContext, input: CreateApprovalInput): Promise<ApprovalSummary> {
    const executor = this.executors.get(input.type);
    if (!executor) throw Errors.validation({ type: 'Unknown request type.' });
    const parsed = executor.schema.safeParse(input.payload);
    if (!parsed.success) {
      throw Errors.validation(Object.fromEntries(Object.entries(zodFieldErrors(parsed.error)).map(([k, v]) => [`payload.${k}`, v])));
    }
    const payload = parsed.data as never;
    const row = await this.audit.track({ action: 'approval.request', entityType: 'ApprovalRequest', metadata: { type: input.type } }, async () => {
      await executor.validate?.(payload, auth);
      return this.tenant.db.approvalRequest.create({
        data: { organizationId: currentOrganizationId(), type: input.type, payload: payload as Prisma.InputJsonValue, reason: input.reason, requestedById: auth.userId },
        include,
      });
    });
    return this.toSummary(row, auth);
  }

  async list(auth: AuthContext, q: ApprovalListQuery): Promise<Paginated<ApprovalSummary>> {
    // Approvers see every request of the organization; requesters see their own.
    const onlyMine = q.mine === 'true' || !auth.permissions.has('approvals.decide');
    const where: Prisma.ApprovalRequestWhereInput = {
      ...(q.status ? { status: q.status } : {}),
      ...(onlyMine ? { requestedById: auth.userId } : {}),
    };
    const [total, rows] = await Promise.all([
      this.tenant.db.approvalRequest.count({ where }),
      this.tenant.db.approvalRequest.findMany({
        where, include, orderBy: [{ createdAt: q.dir }, { id: 'asc' }], skip: (q.page - 1) * q.pageSize, take: q.pageSize,
      }),
    ]);
    return { items: await Promise.all(rows.map((r) => this.toSummary(r, auth))), total, page: q.page, pageSize: q.pageSize };
  }

  async decide(auth: AuthContext, id: string, decision: 'APPROVE' | 'DENY', note?: string): Promise<ApprovalSummary> {
    const request = await this.tenant.db.approvalRequest.findUnique({ where: { id } });
    if (!request) throw Errors.notFound('Request');
    const executor = this.executors.get(request.type);
    const action = decision === 'APPROVE' ? 'approval.approve' : 'approval.deny';

    await this.audit.track({ action, entityType: 'ApprovalRequest', entityId: id, metadata: { type: request.type, note } }, async () => {
      const check = canDecide(request, auth, executor?.decidePermission);
      if (!check.ok) throw new AppError(check.status === 403 ? HttpStatus.FORBIDDEN : HttpStatus.CONFLICT, check.code, check.message);
      if (decision === 'APPROVE' && !executor) throw Errors.conflict('UNKNOWN_TYPE', 'This request type is no longer available.');

      // Claim: only one decider can move it out of PENDING.
      const claimed = await this.tenant.db.approvalRequest.updateMany({
        where: { id, status: 'PENDING', requestedById: { not: auth.userId } },
        data: {
          status: decision === 'APPROVE' ? 'APPROVED' : 'DENIED',
          decidedById: auth.userId, decidedAt: new Date(), decisionNote: note ?? null, executionError: null,
        },
      });
      if (claimed.count === 0) throw Errors.conflict('ALREADY_DECIDED', 'This request has already been decided or cancelled.');
      if (decision === 'DENY') return;

      try {
        await executor!.execute(request.payload as never, auth);
      } catch (err) {
        // The action was refused (e.g. rank rules): back to PENDING with the reason.
        const message = err instanceof AppError ? err.message : 'The action could not be completed.';
        await this.tenant.db.approvalRequest.updateMany({
          where: { id, status: 'APPROVED' },
          data: { status: 'PENDING', decidedById: null, decidedAt: null, executionError: message.slice(0, 500) },
        });
        throw err;
      }
    });
    return this.get(auth, id);
  }

  async cancel(auth: AuthContext, id: string): Promise<ApprovalSummary> {
    await this.audit.track({ action: 'approval.cancel', entityType: 'ApprovalRequest', entityId: id }, async () => {
      const request = await this.tenant.db.approvalRequest.findUnique({ where: { id } });
      if (!request) throw Errors.notFound('Request');
      if (request.requestedById !== auth.userId) throw Errors.forbidden('Only the person who made the request can cancel it.');
      const done = await this.tenant.db.approvalRequest.updateMany({ where: { id, status: 'PENDING' }, data: { status: 'CANCELLED' } });
      if (done.count === 0) throw Errors.conflict('ALREADY_DECIDED', 'This request has already been decided or cancelled.');
    });
    return this.get(auth, id);
  }

  async get(auth: AuthContext, id: string): Promise<ApprovalSummary> {
    const row = await this.tenant.db.approvalRequest.findUnique({ where: { id }, include });
    if (!row) throw Errors.notFound('Request');
    if (!auth.permissions.has('approvals.decide') && row.requestedById !== auth.userId) throw Errors.notFound('Request');
    return this.toSummary(row, auth);
  }

  private async toSummary(r: Row, auth: AuthContext): Promise<ApprovalSummary> {
    const executor = this.executors.get(r.type);
    let summary = r.type;
    try {
      if (executor) summary = await executor.describe(r.payload as never);
    } catch {
      summary = r.type;
    }
    return {
      id: r.id, type: r.type, typeLabel: executor?.label ?? r.type, summary, payload: r.payload, reason: r.reason,
      status: r.status, requestedBy: r.requestedBy, decidedBy: r.decidedBy, decidedAt: r.decidedAt?.toISOString() ?? null,
      decisionNote: r.decisionNote, executionError: r.executionError, createdAt: r.createdAt.toISOString(),
      canDecide: canDecide(r, auth, executor?.decidePermission).ok,
      canCancel: r.status === 'PENDING' && r.requestedById === auth.userId,
    };
  }
}
