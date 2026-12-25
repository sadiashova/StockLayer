import { HttpStatus, Injectable } from '@nestjs/common';
import type { AcceptInviteInput, LoginInput, MeResponse, RegisterInput } from '@stocklayer/shared';
import { Prisma } from '../../../generated/prisma/client.js';
import { AuditService } from '../../../core/audit/audit.service.js';
import { getDummyHash, hashPassword, verifyPassword } from '../../../core/auth/password.js';
import { SessionService } from '../../../core/auth/session.service.js';
import { UserTokenService } from '../../../core/auth/user-token.service.js';
import { sha256 } from '../../../core/auth/tokens.js';
import type { AuthContext } from '../../../core/context/request-context.js';
import { AppError, Errors } from '../../../core/errors/app-error.js';
import { PrismaService } from '../../../core/prisma/prisma.service.js';
import { provisionOrganization } from '../onboarding/provision.js';

export const LOGIN_WINDOW_MS = 15 * 60 * 1000;
export const MAX_FAILURES_PER_EMAIL = 5;
export const MAX_FAILURES_PER_IP = 20;
export const LOCK_AFTER_CONSECUTIVE_FAILURES = 5;

/** Same message whether the email or the password was wrong (rule 7). */
const INVALID_CREDENTIALS = () =>
  new AppError(HttpStatus.UNAUTHORIZED, 'INVALID_CREDENTIALS', 'Incorrect email or password.');
const TOO_MANY_ATTEMPTS = () =>
  new AppError(
    HttpStatus.TOO_MANY_REQUESTS,
    'TOO_MANY_ATTEMPTS',
    'Too many failed login attempts. Please wait 15 minutes and try again, or reset your password.',
  );

export interface ClientMeta {
  ip: string | null;
  userAgent: string | null;
}

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly sessions: SessionService,
    private readonly audit: AuditService,
    private readonly tokens: UserTokenService,
  ) {}

  /** Onboarding: creates the organization, its roles, the Owner and a trial, then logs the Owner in. */
  async register(input: RegisterInput, meta: ClientMeta): Promise<{ token: string }> {
    const takenOrg = await this.prisma.organization.findUnique({ where: { email: input.organization.email } });
    if (takenOrg) throw orgEmailTaken();
    const takenUser = await this.prisma.user.findUnique({ where: { email: input.owner.email } });
    if (takenUser) throw userEmailTaken();

    const passwordHash = await hashPassword(input.owner.password);
    let result;
    try {
      result = await this.prisma.$transaction((tx) =>
        provisionOrganization(tx, {
          organization: input.organization,
          settings: input.settings,
          owner: { name: input.owner.name, email: input.owner.email, passwordHash },
        }),
      );
    } catch (err) {
      // Two people registering the same email at the same moment: the unique index decides.
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        const target = JSON.stringify(err.meta ?? {});
        throw target.includes('Organization') || target.includes('organization') ? orgEmailTaken() : userEmailTaken();
      }
      throw err;
    }

    await this.audit.log({
      action: 'organization.register',
      entityType: 'Organization',
      entityId: result.organizationId,
      organizationId: result.organizationId,
      actorUserId: result.ownerId,
      metadata: { name: input.organization.name, businessType: input.organization.businessType },
    });

    const token = await this.sessions.create(result.ownerId, meta);
    return { token };
  }

  async login(input: LoginInput, meta: ClientMeta, now: Date = new Date()): Promise<{ token: string }> {
    const since = new Date(now.getTime() - LOGIN_WINDOW_MS);
    const [emailFailures, ipFailures] = await Promise.all([
      this.prisma.loginAttempt.count({ where: { email: input.email, success: false, createdAt: { gte: since } } }),
      meta.ip
        ? this.prisma.loginAttempt.count({ where: { ip: meta.ip, success: false, createdAt: { gte: since } } })
        : Promise.resolve(0),
    ]);
    if (emailFailures >= MAX_FAILURES_PER_EMAIL || ipFailures >= MAX_FAILURES_PER_IP) {
      await this.recordAttempt(input.email, null, meta, false, 'RATE_LIMITED');
      await this.audit.log({
        action: 'auth.login',
        outcome: 'FAILURE',
        errorMessage: 'RATE_LIMITED',
        organizationId: null,
        actorUserId: null,
        metadata: { email: input.email },
      });
      throw TOO_MANY_ATTEMPTS();
    }

    const user = await this.prisma.user.findUnique({ where: { email: input.email }, include: { organization: true } });
    // Always run one Argon2 verification so "no such email" and "wrong password" take similar time.
    const passwordOk = await verifyPassword(user?.passwordHash ?? (await getDummyHash()), input.password);

    if (!user || !passwordOk || !user.passwordHash) {
      await this.recordAttempt(input.email, user?.id ?? null, meta, false, user ? 'WRONG_PASSWORD' : 'UNKNOWN_EMAIL');
      if (user) {
        const failed = user.failedLoginCount + 1;
        await this.prisma.user.update({
          where: { id: user.id },
          data: {
            failedLoginCount: failed,
            lockedUntil: failed >= LOCK_AFTER_CONSECUTIVE_FAILURES ? new Date(now.getTime() + LOGIN_WINDOW_MS) : user.lockedUntil,
          },
        });
      }
      await this.audit.log({
        action: 'auth.login',
        outcome: 'FAILURE',
        errorMessage: 'INVALID_CREDENTIALS',
        organizationId: user?.organizationId ?? null,
        actorUserId: user?.id ?? null,
        metadata: { email: input.email },
      });
      throw INVALID_CREDENTIALS();
    }

    if (user.lockedUntil && user.lockedUntil.getTime() > now.getTime()) {
      await this.recordAttempt(input.email, user.id, meta, false, 'LOCKED');
      throw TOO_MANY_ATTEMPTS();
    }

    // The password was right, so it is safe to say why the login cannot continue.
    if (user.status !== 'ACTIVE') {
      await this.recordAttempt(input.email, user.id, meta, false, 'ACCOUNT_INACTIVE');
      throw new AppError(
        HttpStatus.FORBIDDEN,
        'ACCOUNT_DEACTIVATED',
        'Your account is deactivated. Ask an administrator of your organization to reactivate it.',
      );
    }
    if (!user.isSuperAdmin && user.organization?.status === 'SUSPENDED') {
      await this.recordAttempt(input.email, user.id, meta, false, 'ORG_SUSPENDED');
      await this.audit.log({
        action: 'auth.login',
        outcome: 'FAILURE',
        errorMessage: 'ORG_SUSPENDED',
        organizationId: user.organizationId,
        actorUserId: user.id,
      });
      throw new AppError(
        HttpStatus.FORBIDDEN,
        'ORG_SUSPENDED',
        'Your organization is suspended, so nobody in it can use StockLayer right now. Contact the platform administrator to reactivate it.',
      );
    }

    await this.prisma.user.update({
      where: { id: user.id },
      data: { failedLoginCount: 0, lockedUntil: null, lastLoginAt: now },
    });
    await this.recordAttempt(input.email, user.id, meta, true, null);
    await this.audit.log({
      action: 'auth.login',
      organizationId: user.organizationId,
      actorUserId: user.id,
    });
    const token = await this.sessions.create(user.id, meta);
    return { token };
  }

  /**
   * An invited user opens the link, chooses a password and is logged in.
   * The link works once; it proves the email address, so it is marked verified.
   */
  async acceptInvite(input: AcceptInviteInput, meta: ClientMeta): Promise<{ token: string }> {
    const accepted = await this.prisma.$transaction(async (tx) => {
      const id = await this.tokens.consume(input.token, 'INVITE', tx);
      if (!id) return null;
      const user = await tx.user.findUnique({ where: { id } });
      if (!user || user.status !== 'INVITED') return null;
      await tx.user.update({
        where: { id },
        data: { passwordHash: await hashPassword(input.password), status: 'ACTIVE', emailVerifiedAt: new Date() },
      });
      return { userId: id, organizationId: user.organizationId };
    });
    if (!accepted) {
      throw new AppError(
        HttpStatus.BAD_REQUEST,
        'TOKEN_INVALID',
        'This invitation link is invalid, already used or expired. Ask your administrator to send a new one.',
      );
    }
    await this.audit.log({
      action: 'user.invite.accept',
      entityType: 'User',
      entityId: accepted.userId,
      actorUserId: accepted.userId,
      organizationId: accepted.organizationId,
    });
    return { token: await this.sessions.create(accepted.userId, meta) };
  }

  /** Revokes the session that belongs to this cookie token (if any). */
  async logout(token: string | undefined): Promise<void> {
    if (!token) return;
    const session = await this.prisma.session.findUnique({
      where: { tokenHash: sha256(token) },
      include: { user: { select: { organizationId: true } } },
    });
    if (!session || session.revokedAt) return;
    await this.sessions.revoke(session.id);
    await this.audit.log({
      action: 'auth.logout',
      organizationId: session.user.organizationId,
      actorUserId: session.userId,
    });
  }

  private async recordAttempt(
    email: string,
    userId: string | null,
    meta: ClientMeta,
    success: boolean,
    reason: string | null,
  ): Promise<void> {
    await this.prisma.loginAttempt.create({ data: { email, userId, ip: meta.ip, success, reason } });
  }
}

/** Builds the GET /auth/me response from the verified session. */
export function toMeResponse(auth: AuthContext): MeResponse {
  return {
    user: {
      id: auth.userId,
      email: auth.email,
      name: auth.name,
      emailVerified: auth.emailVerified,
      isSuperAdmin: auth.isSuperAdmin,
    },
    organization:
      auth.organizationId && auth.organizationName && auth.organizationStatus
        ? { id: auth.organizationId, name: auth.organizationName, status: auth.organizationStatus }
        : null,
    role: auth.roleKey && auth.roleName ? { key: auth.roleKey, name: auth.roleName, rank: auth.roleRank } : null,
    permissions: [...auth.permissions].sort(),
    subscription: auth.subscription,
  };
}

function orgEmailTaken(): AppError {
  return Errors.conflict(
    'ORG_EMAIL_TAKEN',
    'An organization with this email is already registered. Log in instead, or use a different organization email.',
    { 'organization.email': 'This organization email is already registered.' },
  );
}

function userEmailTaken(): AppError {
  return Errors.conflict(
    'USER_EMAIL_TAKEN',
    'This email already has a StockLayer account. Log in instead, or use a different email for the owner.',
    { 'owner.email': 'This email already has an account.' },
  );
}
