const DAY = 24 * 60 * 60 * 1000;

/** Expired stock may not be sold, reserved or transferred (BB-08). No date = never expires. */
export function isExpired(expiresAt: Date | null | undefined, now: Date = new Date()): boolean {
  return Boolean(expiresAt) && expiresAt!.getTime() <= now.getTime();
}

/** Whole days until the expiry moment, rounded up; 0 or less = expired. */
export function daysLeft(expiresAt: Date, now: Date = new Date()): number {
  return Math.ceil((expiresAt.getTime() - now.getTime()) / DAY) + 0;
}

export type ExpiryStatus = 'EXPIRED' | 'NEAR_EXPIRY' | 'OK';

/** `nearDays` = how many days before expiry a batch counts as "near expiry". */
export function expiryStatus(expiresAt: Date, nearDays: number, now: Date = new Date()): ExpiryStatus {
  if (isExpired(expiresAt, now)) return 'EXPIRED';
  return expiresAt.getTime() <= now.getTime() + nearDays * DAY ? 'NEAR_EXPIRY' : 'OK';
}
