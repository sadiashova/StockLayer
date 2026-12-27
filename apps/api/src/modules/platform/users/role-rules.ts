// Pure rules for "who may change whom" (security rule 10). No database here,
// so every branch is unit-tested in role-rules.spec.ts.

export interface Actor {
  userId: string;
  rank: number;
  permissions: ReadonlySet<string>;
}

export interface RoleShape {
  rank: number;
  permissions: readonly string[];
}

export interface TargetUser {
  id: string;
  rank: number; // 0 when the user has no role
}

export type RuleResult = { ok: true } | { ok: false; code: string; message: string };

const ok: RuleResult = { ok: true };
const deny = (code: string, message: string): RuleResult => ({ ok: false, code, message });

/** A role may be given only if it is not above the actor's rank AND has no permission the actor lacks. */
export function canAssignRole(actor: Actor, role: RoleShape): RuleResult {
  if (role.rank > actor.rank) {
    return deny('ROLE_TOO_POWERFUL', 'You cannot give a role that is more powerful than your own.');
  }
  const extra = role.permissions.filter((p) => !actor.permissions.has(p));
  if (extra.length > 0) {
    return deny('ROLE_TOO_POWERFUL', 'You cannot give a role that has permissions you do not have yourself.');
  }
  return ok;
}

/** An actor may manage another user only if that user is not above the actor's rank. Never yourself. */
export function canManageUser(actor: Actor, target: TargetUser, action: 'role' | 'status' | 'profile' | 'delete'): RuleResult {
  if (target.id === actor.userId && action !== 'profile') {
    return deny(
      'CANNOT_CHANGE_SELF',
      action === 'role'
        ? 'You cannot change your own role. Ask another Owner or Admin.'
        : 'You cannot change your own account status. Ask another Owner or Admin.',
    );
  }
  if (target.rank > actor.rank) {
    return deny('TARGET_TOO_POWERFUL', 'You cannot change a user whose role is more powerful than yours.');
  }
  return ok;
}

/**
 * An organization must always keep at least one ACTIVE Owner.
 * `activeOwnersAfter` = how many active Owners would remain after the change.
 */
export function keepsAnOwner(activeOwnersAfter: number): RuleResult {
  return activeOwnersAfter >= 1
    ? ok
    : deny('LAST_OWNER', 'The organization must keep at least one active Owner. Make someone else Owner first.');
}
