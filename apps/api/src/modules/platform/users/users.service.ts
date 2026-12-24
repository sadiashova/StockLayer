import { HttpStatus, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ROLE_KEYS, type CreateUserInput, type Paginated, type UserListQuery, type UserSummary } from '@stocklayer/shared';
import { Prisma } from '../../../generated/prisma/client.js';
import { AuditService } from '../../../core/audit/audit.service.js';
import { hashPassword } from '../../../core/auth/password.js';
import { SessionService } from '../../../core/auth/session.service.js';
import { UserTokenService } from '../../../core/auth/user-token.service.js';
import type { AuthContext } from '../../../core/context/request-context.js';
import { AppError, Errors } from '../../../core/errors/app-error.js';
import { DevMailerService } from '../../../core/mail/dev-mailer.service.js';
import { PrismaService } from '../../../core/prisma/prisma.service.js';
import { PlanLimitService } from '../../../core/limits/plan-limit.service.js';
import { TenantPrismaService } from '../../../core/tenancy/tenant-prisma.service.js';
import { canAssignRole, canManageUser, keepsAnOwner, type Actor, type RuleResult } from './role-rules.js';

const userInclude = { role: { select: { id: true, key: true, name: true, rank: true } } } as const;
type UserRow = Prisma.UserGetPayload<{ include: typeof userInclude }>;

export function toUserSummary(u: UserRow): UserSummary {
  return {
    id: u.id,
    name: u.name,
    email: u.email,
    status: u.status,
    role: u.role,
    emailVerified: u.emailVerifiedAt !== null,
    lastLoginAt: u.lastLoginAt?.toISOString() ?? null,
    createdAt: u.createdAt.toISOString(),
  };
}

export function actorOf(auth: AuthContext): Actor {
  return { userId: auth.userId, rank: auth.roleRank, permissions: auth.permissions };
}

function enforce(result: RuleResult): void {
  if (!result.ok) throw new AppError(HttpStatus.FORBIDDEN, result.code, result.message);
}

/**
 * User management inside ONE organization. Every query goes through the
 * tenant client (this.tenant.db), so a user id from another organization is
 * simply "not found" (404) - security rules 2 and 3.
 */
@Injectable()
export class UsersService {
  constructor(
    private readonly tenant: TenantPrismaService,
    private readonly prisma: PrismaService,
    private readonly sessions: SessionService,
    private readonly tokens: UserTokenService,
    private readonly mailer: DevMailerService,
    private readonly audit: AuditService,
    private readonly config: ConfigService,
    private readonly limits: PlanLimitService,
  ) {}

  async list(query: UserListQuery): Promise<Paginated<UserSummary>> {
    const where: Prisma.UserWhereInput = {
      ...(query.status ? { status: query.status } : {}),
      ...(query.roleKey ? { role: { key: query.roleKey } } : {}),
      ...(query.q
        ? { OR: [{ name: { contains: query.q, mode: 'insensitive' } }, { email: { contains: query.q, mode: 'insensitive' } }] }
        : {}),
    };
    const orderBy: Prisma.UserOrderByWithRelationInput[] = [
      query.sort === 'lastLoginAt'
        ? { lastLoginAt: { sort: query.dir, nulls: 'last' } }
        : { [query.sort]: query.dir },
      { id: 'asc' }, // stable order for pagination
    ];
    const [total, rows] = await Promise.all([
      this.tenant.db.user.count({ where }),
      this.tenant.db.user.findMany({
        where, orderBy, include: userInclude, skip: (query.page - 1) * query.pageSize, take: query.pageSize,
      }),
    ]);
    return { items: rows.map(toUserSummary), total, page: query.page, pageSize: query.pageSize };
  }

  async get(id: string): Promise<UserSummary> {
    return toUserSummary(await this.findOrThrow(id));
  }

  async create(auth: AuthContext, input: CreateUserInput): Promise<UserSummary> {
    return this.audit.track(
      { action: 'user.create', entityType: 'User', metadata: { email: input.email, mode: input.mode } },
      async () => {
        const role = await this.loadAssignableRole(auth, input.roleId);
        const taken = await this.prisma.user.findUnique({ where: { email: input.email }, select: { id: true } });
        if (taken) throw emailTaken();

        const passwordHash = input.mode === 'password' ? await hashPassword(input.password) : null;
        let created: UserRow;
        try {
          // Seat check and insert in one locked transaction (concurrency-safe plan limit).
          created = await this.limits.createWithinLimit('users', (tx) => tx.user.create({
            data: {
              name: input.name,
              email: input.email,
              roleId: role.id,
              passwordHash,
              status: input.mode === 'password' ? 'ACTIVE' : 'INVITED',
            },
            include: userInclude,
          }));
        } catch (err) {
          if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') throw emailTaken();
          throw err;
        }
        // Issued after the user row is committed (the token table is platform-only).
        // If this fails, the admin can press "Resend invitation".
        const inviteToken = input.mode === 'invite' ? await this.tokens.issue(created.id, 'INVITE') : null;
        if (inviteToken) this.sendInvite(created.email, created.name, auth.organizationName ?? 'your organization', inviteToken);
        return toUserSummary(created);
      },
    );
  }

  async updateProfile(auth: AuthContext, id: string, name: string): Promise<UserSummary> {
    const target = await this.findOrThrow(id);
    enforce(canManageUser(actorOf(auth), { id: target.id, rank: target.role?.rank ?? 0 }, 'profile'));
    const updated = await this.tenant.db.user.update({ where: { id }, data: { name }, include: userInclude });
    await this.audit.log({ action: 'user.update', entityType: 'User', entityId: id, metadata: { name } });
    return toUserSummary(updated);
  }

  async changeRole(auth: AuthContext, id: string, roleId: string): Promise<UserSummary> {
    return this.audit.track({ action: 'user.role.change', entityType: 'User', entityId: id, metadata: { roleId } }, () =>
      this.tenant.db.$transaction(async (tx) => {
        await lockOrganization(tx, auth);
        const target = await tx.user.findUnique({ where: { id }, include: userInclude });
        if (!target) throw Errors.notFound('User');
        enforce(canManageUser(actorOf(auth), { id: target.id, rank: target.role?.rank ?? 0 }, 'role'));
        const role = await this.loadAssignableRole(auth, roleId, tx);

        if (target.role?.key === ROLE_KEYS.OWNER && role.key !== ROLE_KEYS.OWNER && target.status === 'ACTIVE') {
          const others = await tx.user.count({ where: { role: { key: ROLE_KEYS.OWNER }, status: 'ACTIVE', id: { not: id } } });
          enforce(keepsAnOwner(others));
        }
        const updated = await tx.user.update({ where: { id }, data: { roleId: role.id }, include: userInclude });
        return toUserSummary(updated);
      }),
    );
  }

  async setStatus(auth: AuthContext, id: string, status: 'ACTIVE' | 'DEACTIVATED'): Promise<UserSummary> {
    const action = status === 'ACTIVE' ? 'user.activate' : 'user.deactivate';
    const result = await this.audit.track({ action, entityType: 'User', entityId: id }, () =>
      this.tenant.db.$transaction(async (tx) => {
        await lockOrganization(tx, auth);
        const target = await tx.user.findUnique({ where: { id }, include: userInclude });
        if (!target) throw Errors.notFound('User');
        enforce(canManageUser(actorOf(auth), { id: target.id, rank: target.role?.rank ?? 0 }, 'status'));
        if (target.status === 'INVITED') {
          throw Errors.conflict('USER_INVITED', 'This user has not accepted the invitation yet. Resend or cancel the invitation instead.');
        }
        // Reactivating takes a seat again, so it must fit in the plan.
        if (status === 'ACTIVE' && target.status === 'DEACTIVATED') await this.limits.assertWithinLimit(tx, 'users');
        if (status === 'DEACTIVATED' && target.role?.key === ROLE_KEYS.OWNER && target.status === 'ACTIVE') {
          const others = await tx.user.count({ where: { role: { key: ROLE_KEYS.OWNER }, status: 'ACTIVE', id: { not: id } } });
          enforce(keepsAnOwner(others));
        }
        const updated = await tx.user.update({
          where: { id },
          data: { status, ...(status === 'ACTIVE' ? { failedLoginCount: 0, lockedUntil: null } : {}) },
          include: userInclude,
        });
        return toUserSummary(updated);
      }),
    );
    // A deactivated user is logged out everywhere immediately.
    if (status === 'DEACTIVATED') await this.sessions.revokeAllForUser(id);
    return result;
  }

  /** Only invitations can be deleted. Active users are deactivated instead, so their history stays. */
  async removeInvited(auth: AuthContext, id: string): Promise<void> {
    await this.audit.track({ action: 'user.invite.cancel', entityType: 'User', entityId: id }, async () => {
      const target = await this.findOrThrow(id);
      enforce(canManageUser(actorOf(auth), { id: target.id, rank: target.role?.rank ?? 0 }, 'delete'));
      if (target.status !== 'INVITED') {
        throw Errors.conflict(
          'USER_NOT_INVITED',
          'Only pending invitations can be deleted. Deactivate this user instead, so their history is kept.',
        );
      }
      await this.tenant.db.user.delete({ where: { id } });
    });
  }

  async resendInvite(auth: AuthContext, id: string): Promise<void> {
    await this.audit.track({ action: 'user.invite.resend', entityType: 'User', entityId: id }, async () => {
      const target = await this.findOrThrow(id);
      enforce(canManageUser(actorOf(auth), { id: target.id, rank: target.role?.rank ?? 0 }, 'role'));
      if (target.status !== 'INVITED') throw Errors.conflict('USER_NOT_INVITED', 'This user has already accepted the invitation.');
      const token = await this.tokens.issue(target.id, 'INVITE');
      this.sendInvite(target.email, target.name, auth.organizationName ?? 'your organization', token);
    });
  }

  /** Clears a login lock (too many wrong passwords) before it runs out. */
  async unlock(auth: AuthContext, id: string): Promise<UserSummary> {
    return this.audit.track({ action: 'user.unlock', entityType: 'User', entityId: id }, async () => {
      const target = await this.findOrThrow(id);
      enforce(canManageUser(actorOf(auth), { id: target.id, rank: target.role?.rank ?? 0 }, 'status'));
      const updated = await this.tenant.db.user.update({ where: { id }, data: { failedLoginCount: 0, lockedUntil: null }, include: userInclude });
      return toUserSummary(updated);
    });
  }

  private async findOrThrow(id: string): Promise<UserRow> {
    const user = await this.tenant.db.user.findUnique({ where: { id }, include: userInclude });
    if (!user) throw Errors.notFound('User');
    return user;
  }

  /**
   * Loads a role of THIS organization (through the tenant client, so another
   * tenant's role id is "not found") and checks the actor may give it.
   */
  private async loadAssignableRole(
    auth: AuthContext,
    roleId: string,
    db: Pick<TenantPrismaService['db'], 'role'> = this.tenant.db,
  ) {
    const role = await db.role.findUnique({
      where: { id: roleId },
      include: { permissions: { include: { permission: { select: { key: true } } } } },
    });
    if (!role) throw Errors.validation({ roleId: 'Choose a role from the list.' });
    enforce(canAssignRole(actorOf(auth), { rank: role.rank, permissions: role.permissions.map((p) => p.permission.key) }));
    return role;
  }

  private sendInvite(email: string, name: string, orgName: string, token: string): void {
    const origin = this.config.get<string>('WEB_ORIGIN') ?? 'http://localhost:3000';
    const link = `${origin}/accept-invite?token=${encodeURIComponent(token)}`;
    this.mailer.send({
      to: email,
      subject: `You are invited to ${orgName} on StockLayer`,
      text: `Hello ${name},\n\nYou have been invited to join ${orgName} on StockLayer.\nSet your password here (valid for 7 days):\n${link}`,
      link,
    });
  }
}

/** Serializes user/role changes of one organization (protects the "last Owner" rule from races). */
async function lockOrganization(tx: { $queryRaw: PrismaService['$queryRaw'] }, auth: AuthContext): Promise<void> {
  if (!auth.organizationId) throw Errors.forbidden();
  await tx.$queryRaw`SELECT id FROM "Organization" WHERE id = ${auth.organizationId} FOR UPDATE`;
}

function emailTaken(): AppError {
  return Errors.conflict('USER_EMAIL_TAKEN', 'This email already has a StockLayer account.', {
    email: 'This email already has an account.',
  });
}
