import { type ExecutionContext, HttpStatus, Injectable } from '@nestjs/common';
import { Throttle, ThrottlerGuard, type ThrottlerLimitDetail, type ThrottlerModuleOptions } from '@nestjs/throttler';
import { ACCESS_KEY, type AccessRule } from '../auth/access.decorators.js';
import { AppError } from '../errors/app-error.js';

const MINUTE = 60_000;

/**
 * Request limits per IP address and endpoint, for endpoints that work without login.
 * They are higher than one person needs, because an office can share one IP address.
 */
export const PUBLIC_LIMITS = {
  /** Every @Public() endpoint that has no stricter limit. */
  general: { limit: 120, ttl: MINUTE },
  /** Creates an organization: expensive and attractive for spam. */
  register: { limit: 10, ttl: 60 * MINUTE },
  /** Sends an email. (There is also a limit of 3 mails per account and hour.) */
  resetRequest: { limit: 10, ttl: 15 * MINUTE },
  /** Endpoints that take a one-time token: stops guessing. */
  token: { limit: 30, ttl: 15 * MINUTE },
} as const;

/** Sets a stricter limit on one public endpoint. */
export const LimitPublic = (name: Exclude<keyof typeof PUBLIC_LIMITS, 'general'>) => Throttle({ default: PUBLIC_LIMITS[name] });

export const throttlerOptions: ThrottlerModuleOptions = { throttlers: [{ name: 'default', ...PUBLIC_LIMITS.general }] };

/**
 * First global guard. Limits only @Public() endpoints; logged-in endpoints need a session.
 * Counters are in memory: they restart with the API and are per API process.
 */
@Injectable()
export class PublicRateLimitGuard extends ThrottlerGuard {
  protected override shouldSkip(ctx: ExecutionContext): Promise<boolean> {
    const rule = this.reflector.getAllAndOverride<AccessRule | undefined>(ACCESS_KEY, [ctx.getHandler(), ctx.getClass()]);
    return Promise.resolve(rule?.type !== 'public');
  }

  protected override throwThrottlingException(_ctx: ExecutionContext, detail: ThrottlerLimitDetail): Promise<void> {
    throw new AppError(HttpStatus.TOO_MANY_REQUESTS, 'TOO_MANY_REQUESTS', tooManyRequestsMessage(detail.timeToBlockExpire));
  }
}

export function tooManyRequestsMessage(seconds: number): string {
  const minutes = Math.max(1, Math.ceil(seconds / 60));
  return `Too many requests from your network. Please wait ${minutes} ${minutes === 1 ? 'minute' : 'minutes'} and try again.`;
}
