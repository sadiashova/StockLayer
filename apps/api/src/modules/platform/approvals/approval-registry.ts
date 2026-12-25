import type { PermissionKey } from '@stocklayer/shared';
import type { z } from 'zod';
import type { AuthContext } from '../../../core/context/request-context.js';

/**
 * One kind of action that needs a second person's approval.
 * Member 2 / Member 3 register their own (e.g. "transfer.approve", "po.approve",
 * "stock.adjust.large") with ApprovalService.registerExecutor().
 */
export interface ApprovalExecutor<P = Record<string, unknown>> {
  /** Stable id stored in the database, e.g. "user.role.change". */
  type: string;
  /** Shown in the UI, e.g. "Change a user's role". */
  label: string;
  /** Validates and cleans the payload (unknown fields dropped). */
  schema: z.ZodType<P>;
  /** Extra permission the decider needs besides approvals.decide (e.g. "users.manage"). */
  decidePermission?: PermissionKey;
  /** Checks at request time that the payload makes sense in THIS organization (use the tenant client). */
  validate?: (payload: P, requester: AuthContext) => Promise<void>;
  /** One sentence for lists, e.g. "Change Tanvir's role to Inventory Manager". */
  describe: (payload: P) => Promise<string>;
  /** Choices for the request form (e.g. which users and roles can be picked). Optional. */
  options?: () => Promise<unknown>;
  /** Performs the action as the DECIDER (their permissions and rank apply). Throw to refuse. */
  execute: (payload: P, decider: AuthContext) => Promise<void>;
}

export type DecisionCheck =
  | { ok: true }
  | { ok: false; status: 403 | 409; code: string; message: string };

/**
 * Pure rule for "may this person decide this request?".
 * No self-approval: the requester can never approve or deny their own request.
 */
export function canDecide(
  request: { status: string; requestedById: string },
  decider: { userId: string; permissions: ReadonlySet<string> },
  decidePermission?: string,
): DecisionCheck {
  if (request.status !== 'PENDING') {
    return { ok: false, status: 409, code: 'ALREADY_DECIDED', message: 'This request has already been decided or cancelled.' };
  }
  if (request.requestedById === decider.userId) {
    return { ok: false, status: 403, code: 'SELF_APPROVAL', message: 'You cannot approve or deny your own request. Another approver must decide.' };
  }
  if (!decider.permissions.has('approvals.decide') || (decidePermission && !decider.permissions.has(decidePermission))) {
    return { ok: false, status: 403, code: 'FORBIDDEN', message: 'You do not have permission to decide this type of request.' };
  }
  return { ok: true };
}
