import type { LimitedResource } from '@stocklayer/shared';

/** Words used in messages, e.g. "3 users". */
const NOUNS: Record<LimitedResource, [singular: string, plural: string]> = {
  users: ['user', 'users'],
  warehouses: ['warehouse', 'warehouses'],
  products: ['product', 'products'],
};

export function noun(resource: LimitedResource, n: number): string {
  const [one, many] = NOUNS[resource];
  return `${n} ${n === 1 ? one : many}`;
}

export type LimitDecision =
  | { ok: true; remaining: number }
  | { ok: false; used: number; limit: number; message: string };

/**
 * Pure rule: may `adding` more items be created when `used` already exist and the plan allows `limit`?
 * When usage is already above the limit (after a downgrade) the data is kept, but nothing new can be added.
 */
export function checkLimit(resource: LimitedResource, used: number, limit: number, adding: number, planName: string): LimitDecision {
  if (used + adding <= limit) return { ok: true, remaining: limit - used - adding };
  const over = used > limit;
  return {
    ok: false,
    used,
    limit,
    message:
      `Your ${planName} plan allows ${noun(resource, limit)} and you ${over ? 'already have' : 'have'} ${used}. ` +
      (over
        ? `Your existing ${NOUNS[resource][1]} are kept, but you cannot add more until you are under the limit or upgrade.`
        : `Upgrade your plan to add more ${NOUNS[resource][1]}.`),
  };
}
