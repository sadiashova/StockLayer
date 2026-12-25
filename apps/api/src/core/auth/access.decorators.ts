import { createParamDecorator, SetMetadata } from '@nestjs/common';
import type { PermissionKey } from '@stocklayer/shared';
import { RequestContext, type AuthContext } from '../context/request-context.js';
import { Errors } from '../errors/app-error.js';

// DENY BY DEFAULT (security rule 5): AccessGuard rejects any route that has
// none of these decorators, so a new endpoint is never open by accident.

export const ACCESS_KEY = 'stocklayer:access';
export const READ_ONLY_ALLOWED_KEY = 'stocklayer:read-only-allowed';

export type AccessRule =
  | { type: 'public' }
  | { type: 'authenticated' }
  | { type: 'permissions'; permissions: PermissionKey[] }
  | { type: 'superAdmin' };

/** Anyone, logged in or not (login, register, health). */
export const Public = () => SetMetadata(ACCESS_KEY, { type: 'public' } satisfies AccessRule);

/** Any logged-in user (e.g. "who am I", logout). */
export const Authenticated = () => SetMetadata(ACCESS_KEY, { type: 'authenticated' } satisfies AccessRule);

/**
 * A logged-in organization user who has ALL of these permissions.
 * Super Admins are refused here: they work only through /admin endpoints (rule 9).
 */
export const RequirePermissions = (...permissions: PermissionKey[]) =>
  SetMetadata(ACCESS_KEY, { type: 'permissions', permissions } satisfies AccessRule);

/** Platform Super Admin only (the /admin endpoints). */
export const SuperAdminOnly = () => SetMetadata(ACCESS_KEY, { type: 'superAdmin' } satisfies AccessRule);

/**
 * Lets a write request through even when the subscription is read-only
 * (trial ended without payment), e.g. "choose a plan" or "log out".
 */
export const AllowWhenReadOnly = () => SetMetadata(READ_ONLY_ALLOWED_KEY, true);

/** Injects the verified AuthContext into a controller method. */
export const CurrentAuth = createParamDecorator((): AuthContext => {
  const auth = RequestContext.auth();
  if (!auth) throw Errors.unauthenticated();
  return auth;
});
