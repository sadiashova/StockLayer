import { describe, expect, it } from 'vitest';
import { scopeArgs, scopeWhere, TenantScopeError } from './scope-args.js';

const A = 'org-a';
const B = 'org-b';

describe('scopeWhere', () => {
  it('adds the tenant filter to an empty where', () => {
    expect(scopeWhere(undefined, 'organizationId', A)).toEqual({ organizationId: A });
  });
  it('keeps other filters', () => {
    expect(scopeWhere({ id: 'u1', status: 'ACTIVE' }, 'organizationId', A)).toEqual({
      id: 'u1', status: 'ACTIVE', organizationId: A,
    });
  });
  it("keeps a caller's different organizationId in AND, so nothing matches (no tenant switching)", () => {
    expect(scopeWhere({ organizationId: B }, 'organizationId', A)).toEqual({
      organizationId: A, AND: [{ organizationId: B }],
    });
  });
  it('appends to an existing AND array or object', () => {
    expect(scopeWhere({ AND: [{ x: 1 }], organizationId: B }, 'organizationId', A).AND).toEqual([{ x: 1 }, { organizationId: B }]);
    expect(scopeWhere({ AND: { x: 1 } }, 'organizationId', A).AND).toEqual([{ x: 1 }]);
  });
  it('does not add AND when the caller already used the same organization', () => {
    expect(scopeWhere({ organizationId: A }, 'organizationId', A)).toEqual({ organizationId: A });
  });
});

describe('scopeArgs', () => {
  it('refuses to run without a tenant (no session organization)', () => {
    expect(() => scopeArgs('User', 'findMany', {}, null)).toThrow(TenantScopeError);
    expect(() => scopeArgs('User', 'findMany', {}, undefined)).toThrow(/Tenant context missing/);
  });

  it.each(['findUnique', 'findFirst', 'findMany', 'count', 'aggregate', 'groupBy', 'findUniqueOrThrow', 'findFirstOrThrow'])(
    'scopes read operation %s',
    (op) => {
      expect(scopeArgs('User', op, { where: { id: 'u1' } }, A).where).toEqual({ id: 'u1', organizationId: A });
    },
  );

  it('scopes reads with no args at all', () => {
    expect(scopeArgs('Role', 'findMany', undefined, A)).toEqual({ where: { organizationId: A } });
  });

  it.each(['update', 'updateMany', 'updateManyAndReturn'])('scopes %s and removes organizationId from data', (op) => {
    const out = scopeArgs('User', op, { where: { id: 'u1' }, data: { name: 'X', organizationId: B, organization: { connect: { id: B } } } }, A);
    expect(out.where).toEqual({ id: 'u1', organizationId: A });
    expect(out.data).toEqual({ name: 'X' });
  });

  it.each(['delete', 'deleteMany'])('scopes %s', (op) => {
    expect(scopeArgs('User', op, { where: { id: 'u1' } }, A)).toEqual({ where: { id: 'u1', organizationId: A } });
  });

  it('sets organizationId on create, overriding anything the caller sent', () => {
    const out = scopeArgs('AuditLog', 'create', { data: { action: 'x', organizationId: B, organization: { connect: { id: B } } } }, A);
    expect(out.data).toEqual({ action: 'x', organizationId: A });
  });

  it('sets organizationId on every row of createMany', () => {
    const out = scopeArgs('AuditLog', 'createMany', { data: [{ action: 'a' }, { action: 'b', organizationId: B }] }, A);
    expect(out.data).toEqual([{ action: 'a', organizationId: A }, { action: 'b', organizationId: A }]);
  });

  it('creates with empty data still get the organization', () => {
    expect(scopeArgs('AuditLog', 'create', {}, A).data).toEqual({ organizationId: A });
  });

  it('scopes upsert in all three parts', () => {
    const out = scopeArgs('OrganizationSettings', 'upsert', {
      where: { organizationId: B }, create: { currency: 'BDT' }, update: { currency: 'USD', organizationId: B },
    }, A);
    expect(out.where).toEqual({ organizationId: A, AND: [{ organizationId: B }] });
    expect(out.create).toEqual({ currency: 'BDT', organizationId: A });
    expect(out.update).toEqual({ currency: 'USD' });
  });

  it('keeps non-object data untouched (lets Prisma report the error)', () => {
    expect(scopeArgs('User', 'update', { where: {}, data: undefined }, A).data).toBeUndefined();
  });

  it('limits Organization reads and updates to the own organization', () => {
    expect(scopeArgs('Organization', 'findUnique', { where: { id: B } }, A).where).toEqual({ id: A, AND: [{ id: B }] });
    const upd = scopeArgs('Organization', 'update', { where: {}, data: { name: 'N', id: B, status: 'ACTIVE' } }, A);
    expect(upd.where).toEqual({ id: A });
    expect(upd.data).toEqual({ name: 'N' });
  });

  it.each(['create', 'delete', 'deleteMany', 'upsert'])('refuses Organization.%s', (op) => {
    expect(() => scopeArgs('Organization', op, {}, A)).toThrow(TenantScopeError);
  });

  it('allows reads of global catalogues but refuses writes', () => {
    expect(scopeArgs('Plan', 'findMany', { where: { isActive: true } }, A)).toEqual({ where: { isActive: true } });
    expect(() => scopeArgs('Permission', 'create', { data: {} }, A)).toThrow(/read-only/);
  });

  it.each(['Session', 'UserToken', 'LoginAttempt', 'RolePermission'])('refuses platform-only model %s', (model) => {
    expect(() => scopeArgs(model, 'findMany', {}, A)).toThrow(/platform-only/);
  });

  it('refuses a model that is not registered', () => {
    expect(() => scopeArgs('UnregisteredModel', 'findMany', {}, A)).toThrow(/not registered/);
  });

  it('refuses unknown operations', () => {
    expect(() => scopeArgs('User', 'executeSomething', {}, A)).toThrow(/not supported/);
  });

  it('does not mutate the caller args object', () => {
    const args = { where: { id: 'u1' }, data: { name: 'X', organizationId: B } };
    scopeArgs('User', 'update', args, A);
    expect(args).toEqual({ where: { id: 'u1' }, data: { name: 'X', organizationId: B } });
  });
});
