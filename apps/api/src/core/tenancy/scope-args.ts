import { GLOBAL_READ_ONLY_MODELS, PLATFORM_ONLY_MODELS, TENANT_MODELS } from './tenant-models.js';

/**
 * Pure function: rewrites the arguments of ONE Prisma call so it can only see
 * and change rows of `organizationId`. Kept separate from Prisma so every
 * branch can be unit-tested.
 *
 *  - reads / updates / deletes: where gets `organizationId = <session org>`.
 *      If the caller also filtered on organizationId (e.g. another tenant's id),
 *      that filter is kept with AND, so the query matches nothing instead of
 *      silently switching tenants.
 *  - creates:   data.organizationId = <session org> (overrides anything sent)
 *  - updates:   organizationId / organization are removed from data
 *               (a row can never be moved to another tenant)
 *  - Organization model: only the session's own organization (by id); no create/delete
 *  - Permission, Plan:   read-only
 *  - Session, UserToken, LoginAttempt, RolePermission: refused (platform internals)
 *  - Any model not registered: refused (forces teammates to register their models)
 */

export class TenantScopeError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'TenantScopeError';
  }
}

type Obj = Record<string, unknown>;
export type QueryArgs = Obj & { where?: unknown; data?: unknown; create?: unknown; update?: unknown };

const READ_OPS = new Set([
  'findUnique', 'findUniqueOrThrow', 'findFirst', 'findFirstOrThrow', 'findMany', 'count', 'aggregate', 'groupBy',
]);
const WHERE_WRITE_OPS = new Set(['update', 'updateMany', 'updateManyAndReturn', 'delete', 'deleteMany']);
const CREATE_OPS = new Set(['create', 'createMany', 'createManyAndReturn']);

const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);

/** where + `field = value`; a caller's own filter on `field` is kept inside AND. */
export function scopeWhere(where: unknown, field: string, value: string): Obj {
  const w: Obj = isObj(where) ? { ...where } : {};
  const and: unknown[] = w.AND === undefined ? [] : Array.isArray(w.AND) ? [...(w.AND as unknown[])] : [w.AND];
  if (w[field] !== undefined && w[field] !== value) and.push({ [field]: w[field] });
  w[field] = value;
  if (and.length > 0) w.AND = and;
  else delete w.AND;
  return w;
}

function stripFields(data: unknown, fields: readonly string[]): unknown {
  if (Array.isArray(data)) return data.map((d) => stripFields(d, fields));
  if (!isObj(data)) return data;
  const copy: Obj = { ...data };
  for (const f of fields) delete copy[f];
  return copy;
}

function setOrg(data: unknown, organizationId: string): unknown {
  if (Array.isArray(data)) return data.map((d) => setOrg(d, organizationId));
  const copy: Obj = isObj(data) ? { ...data } : {};
  delete copy.organization; // relation form would bypass the scalar we set
  copy.organizationId = organizationId;
  return copy;
}

const TENANT_LOCKED_FIELDS = ['organizationId', 'organization'] as const;

export function scopeArgs(
  model: string,
  operation: string,
  args: QueryArgs | undefined,
  organizationId: string | null | undefined,
): QueryArgs {
  const a: QueryArgs = { ...args };

  if (!organizationId) {
    throw new TenantScopeError(
      `Tenant context missing: ${model}.${operation} was called without a logged-in organization user.`,
    );
  }
  if (PLATFORM_ONLY_MODELS.has(model)) {
    throw new TenantScopeError(`${model} is platform-only and cannot be used through the tenant client.`);
  }
  if (GLOBAL_READ_ONLY_MODELS.has(model)) {
    if (READ_OPS.has(operation)) return a;
    throw new TenantScopeError(`${model} is a global catalogue and is read-only through the tenant client.`);
  }

  if (model === 'Organization') {
    if (READ_OPS.has(operation)) return { ...a, where: scopeWhere(a.where, 'id', organizationId) };
    if (operation === 'update' || operation === 'updateMany') {
      return {
        ...a,
        where: scopeWhere(a.where, 'id', organizationId),
        data: stripFields(a.data, ['id', 'status', 'suspendedAt', 'suspendedReason']),
      };
    }
    throw new TenantScopeError(`Organization.${operation} is not allowed through the tenant client.`);
  }

  if (!TENANT_MODELS.has(model)) {
    throw new TenantScopeError(
      `${model} is not registered as a tenant model. Add it to apps/api/src/core/tenancy/tenant-models.ts.`,
    );
  }

  if (READ_OPS.has(operation)) return { ...a, where: scopeWhere(a.where, 'organizationId', organizationId) };
  if (WHERE_WRITE_OPS.has(operation)) {
    const scoped: QueryArgs = { ...a, where: scopeWhere(a.where, 'organizationId', organizationId) };
    if ('data' in a) scoped.data = stripFields(a.data, TENANT_LOCKED_FIELDS);
    return scoped;
  }
  if (CREATE_OPS.has(operation)) return { ...a, data: setOrg(a.data, organizationId) };
  if (operation === 'upsert') {
    return {
      ...a,
      where: scopeWhere(a.where, 'organizationId', organizationId),
      create: setOrg(a.create, organizationId),
      update: stripFields(a.update, TENANT_LOCKED_FIELDS),
    };
  }
  throw new TenantScopeError(`Operation ${model}.${operation} is not supported by the tenant client.`);
}
