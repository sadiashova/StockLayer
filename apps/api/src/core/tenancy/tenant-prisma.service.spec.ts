// White-box tests for the tenant "middleware": the Prisma extension that every tenant query passes through.
// A fake PrismaService captures the extension, so the hook can be called directly.
import { authContext, store } from '../../../test/support/unit.js';
import { RequestContext } from '../context/request-context.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import { TenantScopeError } from './scope-args.js';
import { currentOrganizationId, TenantPrismaService } from './tenant-prisma.service.js';

type Hook = (p: { model: string; operation: string; args: unknown; query: (a: unknown) => unknown }) => unknown;

function captureHook(): Hook {
  let ext: { query: { $allModels: { $allOperations: Hook } } } | undefined;
  const prisma = { $extends: (e: typeof ext) => ((ext = e), {}) } as unknown as PrismaService;
  new TenantPrismaService(prisma);
  return ext!.query.$allModels.$allOperations;
}

const asOrgA = <T>(fn: () => T) => RequestContext.run(store(authContext({ organizationId: 'org-a' })), fn);

describe('Tenant data layer (Prisma extension)', () => {
  const hook = captureHook();

  it('adds the session organization to a read', () => {
    const query = vi.fn((a) => a);
    const out = asOrgA(() => hook({ model: 'User', operation: 'findMany', args: { where: { status: 'ACTIVE' } }, query }));
    expect(query).toHaveBeenCalledOnce();
    expect(JSON.stringify(out)).toContain('org-a');
    expect(JSON.stringify(out)).toContain('ACTIVE');
  });

  it('keeps a foreign organizationId from the caller inside AND, so it matches nothing', () => {
    const out = asOrgA(() =>
      hook({ model: 'User', operation: 'findMany', args: { where: { organizationId: 'org-b' } }, query: (a) => a }),
    );
    const text = JSON.stringify(out);
    expect(text).toContain('org-a');
    expect(text).toContain('org-b');
  });

  it('forces the session organization on create, whatever the caller sent', () => {
    const out = asOrgA(() =>
      hook({ model: 'Role', operation: 'create', args: { data: { name: 'x', organizationId: 'org-b' } }, query: (a) => a }),
    ) as { data: { organizationId: string } };
    expect(out.data.organizationId).toBe('org-a');
  });

  it('refuses any call without a logged-in organization (fail closed)', () => {
    const query = vi.fn();
    expect(() => hook({ model: 'User', operation: 'findMany', args: {}, query })).toThrow(TenantScopeError);
    expect(query).not.toHaveBeenCalled();
  });

  it.each(['Session', 'UserToken', 'LoginAttempt', 'RolePermission', 'NotRegistered'])('refuses the %s model', (model) => {
    const query = vi.fn();
    expect(() => asOrgA(() => hook({ model, operation: 'findMany', args: {}, query }))).toThrow(TenantScopeError);
    expect(query).not.toHaveBeenCalled();
  });
});

describe('currentOrganizationId', () => {
  it('returns the organization of the verified session', () => {
    expect(asOrgA(() => currentOrganizationId())).toBe('org-a');
  });

  it('throws when there is no session (e.g. a Super Admin or a public route)', () => {
    expect(() => currentOrganizationId()).toThrow(TenantScopeError);
    expect(() => RequestContext.run(store(authContext({ organizationId: null as unknown as string })), () => currentOrganizationId())).toThrow(
      TenantScopeError,
    );
  });
});
