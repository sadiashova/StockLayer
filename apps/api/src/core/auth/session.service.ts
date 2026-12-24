import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import type { AuthContext } from '../context/request-context.js';
import { describeSubscription } from '../../modules/platform/subscription/subscription-state.js';
import { SESSION_TTL_MS } from './cookies.js';
import { randomToken, sha256 } from './tokens.js';

/** Why a valid session may still be refused. Checked on EVERY request (rule 8). */
export type SessionBlock = 'USER_DEACTIVATED' | 'ORG_SUSPENDED';

export type ResolvedSession =
  | { ok: true; auth: AuthContext }
  | { ok: false; reason: 'NOT_FOUND' }
  | { ok: false; reason: SessionBlock; auth: AuthContext };

const TOUCH_EVERY_MS = 5 * 60 * 1000;

/**
 * Server-side sessions. The browser holds a random token; the database holds
 * only sha256(token). Uses the raw PrismaService on purpose: sessions are
 * looked up BEFORE the tenant is known.
 */
@Injectable()
export class SessionService {
  constructor(private readonly prisma: PrismaService) {}

  async create(userId: string, meta: { ip: string | null; userAgent: string | null }): Promise<string> {
    const token = randomToken();
    await this.prisma.session.create({
      data: {
        userId,
        tokenHash: sha256(token),
        expiresAt: new Date(Date.now() + SESSION_TTL_MS),
        ip: meta.ip,
        userAgent: meta.userAgent,
      },
    });
    return token;
  }

  async revoke(sessionId: string): Promise<void> {
    await this.prisma.session.updateMany({
      where: { id: sessionId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  /** Logs the user out everywhere (password reset, deactivation). */
  async revokeAllForUser(userId: string): Promise<number> {
    const result = await this.prisma.session.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    return result.count;
  }

  /** Loads the session and everything the guards need, in one query. */
  async resolve(token: string, now: Date = new Date()): Promise<ResolvedSession> {
    const session = await this.prisma.session.findUnique({
      where: { tokenHash: sha256(token) },
      include: {
        user: {
          include: {
            role: { include: { permissions: { include: { permission: true } } } },
            organization: { include: { subscription: { include: { plan: true, pendingPlan: true } } } },
          },
        },
      },
    });

    if (!session || session.revokedAt || session.expiresAt.getTime() <= now.getTime()) {
      return { ok: false, reason: 'NOT_FOUND' };
    }

    const { user } = session;
    const org = user.organization;
    // A role must belong to the user's own organization; anything else is treated as no permissions.
    const roleIsValid = !!user.role && !!org && user.role.organizationId === org.id;
    const auth: AuthContext = {
      userId: user.id,
      sessionId: session.id,
      email: user.email,
      name: user.name,
      isSuperAdmin: user.isSuperAdmin,
      organizationId: org?.id ?? null,
      organizationName: org?.name ?? null,
      organizationStatus: org?.status ?? null,
      roleId: roleIsValid ? user.role!.id : null,
      roleKey: roleIsValid ? user.role!.key : null,
      roleName: roleIsValid ? user.role!.name : null,
      roleRank: roleIsValid ? user.role!.rank : 0,
      permissions: new Set(roleIsValid ? user.role!.permissions.map((rp) => rp.permission.key) : []),
      emailVerified: !!user.emailVerifiedAt,
      subscription: org?.subscription ? describeSubscription(org.subscription, now) : null,
    };

    if (now.getTime() - session.lastSeenAt.getTime() > TOUCH_EVERY_MS) {
      await this.prisma.session.update({ where: { id: session.id }, data: { lastSeenAt: now } });
    }

    if (user.status !== 'ACTIVE') return { ok: false, reason: 'USER_DEACTIVATED', auth };
    if (!user.isSuperAdmin && org?.status === 'SUSPENDED') return { ok: false, reason: 'ORG_SUSPENDED', auth };
    return { ok: true, auth };
  }
}
