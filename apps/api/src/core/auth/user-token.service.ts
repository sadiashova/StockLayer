import { Injectable } from '@nestjs/common';
import type { UserTokenPurpose } from '../../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { Tx } from '../prisma/types.js';
import { randomToken, sha256 } from './tokens.js';

export const TOKEN_TTL_MS: Record<UserTokenPurpose, number> = {
  INVITE: 7 * 24 * 60 * 60 * 1000,
  PASSWORD_RESET: 60 * 60 * 1000,
  EMAIL_VERIFICATION: 24 * 60 * 60 * 1000,
};

/**
 * One-time links (invite, password reset, email verification).
 * Like sessions, only sha256(token) is stored; the raw token exists only in
 * the link. Issuing a new token cancels older unused ones of the same purpose.
 */
@Injectable()
export class UserTokenService {
  constructor(private readonly prisma: PrismaService) {}

  async issue(userId: string, purpose: UserTokenPurpose, db: Tx | PrismaService = this.prisma): Promise<string> {
    const token = randomToken();
    const now = new Date();
    await db.userToken.updateMany({ where: { userId, purpose, usedAt: null }, data: { usedAt: now } });
    await db.userToken.create({
      data: { userId, purpose, tokenHash: sha256(token), expiresAt: new Date(now.getTime() + TOKEN_TTL_MS[purpose]) },
    });
    return token;
  }

  /**
   * Marks the token used and returns its userId, or null when it is unknown,
   * used, expired or for another purpose. Atomic: a token works only once,
   * even when two requests race.
   */
  async consume(token: string, purpose: UserTokenPurpose, db: Tx | PrismaService = this.prisma): Promise<string | null> {
    const now = new Date();
    const row = await db.userToken.findUnique({ where: { tokenHash: sha256(token) } });
    if (!row || row.purpose !== purpose || row.usedAt || row.expiresAt <= now) return null;
    const claimed = await db.userToken.updateMany({ where: { id: row.id, usedAt: null }, data: { usedAt: now } });
    return claimed.count === 1 ? row.userId : null;
  }
}
