import { HttpStatus, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { AccountActivity, OrgFailedLoginUser } from '@stocklayer/shared';
import { AuditService } from '../../../core/audit/audit.service.js';
import { hashPassword, verifyPassword } from '../../../core/auth/password.js';
import { SessionService } from '../../../core/auth/session.service.js';
import { UserTokenService } from '../../../core/auth/user-token.service.js';
import type { AuthContext } from '../../../core/context/request-context.js';
import { AppError, Errors } from '../../../core/errors/app-error.js';
import { DevMailerService } from '../../../core/mail/dev-mailer.service.js';
import { PrismaService } from '../../../core/prisma/prisma.service.js';
import { TenantPrismaService } from '../../../core/tenancy/tenant-prisma.service.js';
import { toAuditEntry } from '../audit/to-entry.js';

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
export const MAX_RESET_MAILS_PER_HOUR = 3;
export const MAX_VERIFY_MAILS_PER_HOUR = 5;

const invalidLink = (what: string) =>
  new AppError(HttpStatus.BAD_REQUEST, 'TOKEN_INVALID', `This ${what} link is invalid, already used or expired. Request a new one.`);

/**
 * Password reset, email verification, change password, own activity, and
 * failed-login monitoring for organization admins.
 * Tokens and login attempts are platform tables, so they are read with the
 * unscoped PrismaService, always filtered by the user's own id.
 */
@Injectable()
export class AccountService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tenant: TenantPrismaService,
    private readonly tokens: UserTokenService,
    private readonly sessions: SessionService,
    private readonly mailer: DevMailerService,
    private readonly audit: AuditService,
    private readonly config: ConfigService,
  ) {}

  private link(path: string, token: string): string {
    const origin = this.config.get<string>('WEB_ORIGIN') ?? 'http://localhost:3000';
    return `${origin}${path}?token=${encodeURIComponent(token)}`;
  }

  /**
   * Always answers the same way (rule 7: do not reveal which emails exist).
   * Sends at most 3 links per hour per account.
   */
  async requestPasswordReset(email: string): Promise<void> {
    const user = await this.prisma.user.findUnique({ where: { email } });
    if (!user || user.status !== 'ACTIVE') {
      await this.audit.log({ action: 'auth.password_reset.request', outcome: 'FAILURE', errorMessage: 'NO_ACTIVE_ACCOUNT', organizationId: null, actorUserId: null, metadata: { email } });
      return;
    }
    const recent = await this.prisma.userToken.count({
      where: { userId: user.id, purpose: 'PASSWORD_RESET', createdAt: { gte: new Date(Date.now() - HOUR) } },
    });
    if (recent >= MAX_RESET_MAILS_PER_HOUR) {
      await this.audit.log({ action: 'auth.password_reset.request', outcome: 'FAILURE', errorMessage: 'RATE_LIMITED', organizationId: user.organizationId, actorUserId: user.id });
      return;
    }
    const token = await this.tokens.issue(user.id, 'PASSWORD_RESET');
    const link = this.link('/reset-password', token);
    this.mailer.send({
      to: user.email,
      subject: 'Reset your StockLayer password',
      text: `Hello ${user.name},\n\nUse this link within 1 hour to choose a new password:\n${link}\n\nIf you did not ask for this, you can ignore this email.`,
      link,
    });
    await this.audit.log({ action: 'auth.password_reset.request', organizationId: user.organizationId, actorUserId: user.id });
  }

  /** Sets the new password, clears any lock and logs the user out everywhere. */
  async confirmPasswordReset(token: string, password: string): Promise<void> {
    const passwordHash = await hashPassword(password);
    const user = await this.prisma.$transaction(async (tx) => {
      const userId = await this.tokens.consume(token, 'PASSWORD_RESET', tx);
      if (!userId) return null;
      const u = await tx.user.findUnique({ where: { id: userId } });
      if (!u || u.status !== 'ACTIVE') return null;
      // Receiving the email also proves the address.
      await tx.user.update({
        where: { id: userId },
        data: { passwordHash, failedLoginCount: 0, lockedUntil: null, emailVerifiedAt: u.emailVerifiedAt ?? new Date() },
      });
      return u;
    });
    if (!user) throw invalidLink('password reset');
    await this.sessions.revokeAllForUser(user.id);
    await this.audit.log({ action: 'auth.password_reset.complete', entityType: 'User', entityId: user.id, organizationId: user.organizationId, actorUserId: user.id });
  }

  async sendVerification(auth: AuthContext): Promise<void> {
    if (auth.emailVerified) throw Errors.conflict('ALREADY_VERIFIED', 'Your email address is already verified.');
    const recent = await this.prisma.userToken.count({
      where: { userId: auth.userId, purpose: 'EMAIL_VERIFICATION', createdAt: { gte: new Date(Date.now() - HOUR) } },
    });
    if (recent >= MAX_VERIFY_MAILS_PER_HOUR) {
      throw new AppError(HttpStatus.TOO_MANY_REQUESTS, 'TOO_MANY_REQUESTS', 'Too many verification emails. Please try again in an hour.');
    }
    await this.issueVerification(auth.userId, auth.email, auth.name);
    await this.audit.log({ action: 'auth.verify_email.request', entityType: 'User', entityId: auth.userId });
  }

  /** Also used right after registration. */
  async issueVerification(userId: string, email: string, name: string): Promise<void> {
    const token = await this.tokens.issue(userId, 'EMAIL_VERIFICATION');
    const link = this.link('/verify-email', token);
    this.mailer.send({
      to: email,
      subject: 'Verify your StockLayer email address',
      text: `Hello ${name},\n\nPlease confirm your email address (link valid for 24 hours):\n${link}`,
      link,
    });
  }

  async confirmVerification(token: string): Promise<void> {
    const user = await this.prisma.$transaction(async (tx) => {
      const userId = await this.tokens.consume(token, 'EMAIL_VERIFICATION', tx);
      if (!userId) return null;
      return tx.user.update({ where: { id: userId }, data: { emailVerifiedAt: new Date() } });
    });
    if (!user) throw invalidLink('verification');
    await this.audit.log({ action: 'auth.verify_email.complete', entityType: 'User', entityId: user.id, organizationId: user.organizationId, actorUserId: user.id });
  }

  /** Needs the current password; other sessions are logged out, this one stays. */
  async changePassword(auth: AuthContext, currentPassword: string, newPassword: string): Promise<void> {
    await this.audit.track({ action: 'account.password.change', entityType: 'User', entityId: auth.userId }, async () => {
      const user = await this.prisma.user.findUniqueOrThrow({ where: { id: auth.userId } });
      if (!user.passwordHash || !(await verifyPassword(user.passwordHash, currentPassword))) {
        throw Errors.validation({ currentPassword: 'This is not your current password.' });
      }
      await this.prisma.user.update({ where: { id: auth.userId }, data: { passwordHash: await hashPassword(newPassword) } });
      await this.prisma.session.updateMany({
        where: { userId: auth.userId, revokedAt: null, id: { not: auth.sessionId } },
        data: { revokedAt: new Date() },
      });
    });
  }

  async activity(auth: AuthContext): Promise<AccountActivity> {
    const now = new Date();
    const [user, logins, actions, activeSessions] = await Promise.all([
      this.prisma.user.findUniqueOrThrow({ where: { id: auth.userId } }),
      this.prisma.loginAttempt.findMany({ where: { userId: auth.userId }, orderBy: { createdAt: 'desc' }, take: 20 }),
      this.prisma.auditLog.findMany({
        where: { actorUserId: auth.userId },
        orderBy: { createdAt: 'desc' },
        take: 20,
        include: { actor: { select: { id: true, name: true, email: true } } },
      }),
      this.prisma.session.count({ where: { userId: auth.userId, revokedAt: null, expiresAt: { gt: now } } }),
    ]);
    return {
      status: user.status,
      emailVerified: user.emailVerifiedAt !== null,
      lastLoginAt: user.lastLoginAt?.toISOString() ?? null,
      failedLoginCount: user.failedLoginCount,
      lockedUntil: user.lockedUntil && user.lockedUntil > now ? user.lockedUntil.toISOString() : null,
      activeSessions,
      logins: logins.map((l) => ({ at: l.createdAt.toISOString(), success: l.success, reason: l.reason, ip: l.ip })),
      actions: actions.map(toAuditEntry),
    };
  }

  /** Users of THIS organization with failed logins in the last 7 days, or locked right now. */
  async orgFailedLogins(): Promise<OrgFailedLoginUser[]> {
    const now = new Date();
    const users = await this.tenant.db.user.findMany({ select: { id: true, name: true, email: true, lockedUntil: true } });
    const ids = users.map((u) => u.id);
    const grouped = await this.prisma.loginAttempt.groupBy({
      by: ['userId'],
      where: { userId: { in: ids }, success: false, createdAt: { gte: new Date(now.getTime() - 7 * DAY) } },
      _count: { _all: true },
      _max: { createdAt: true },
    });
    const byUser = new Map(grouped.map((g) => [g.userId, g]));
    return users
      .map((u) => {
        const g = byUser.get(u.id);
        return {
          userId: u.id, name: u.name, email: u.email,
          failures7d: g?._count._all ?? 0,
          lastFailureAt: g?._max.createdAt?.toISOString() ?? null,
          lockedUntil: u.lockedUntil && u.lockedUntil > now ? u.lockedUntil.toISOString() : null,
        };
      })
      .filter((u) => u.failures7d > 0 || u.lockedUntil)
      .sort((a, b) => b.failures7d - a.failures7d);
  }
}
