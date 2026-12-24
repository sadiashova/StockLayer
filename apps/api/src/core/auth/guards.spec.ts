import { authContext, fakeContext, reflectorWith, store } from '../../../test/support/unit.js';
import type { AuditService } from '../audit/audit.service.js';
import { RequestContext } from '../context/request-context.js';
import { AppError } from '../errors/app-error.js';
import { ACCESS_KEY, READ_ONLY_ALLOWED_KEY, type AccessRule } from './access.decorators.js';
import { AccessGuard, AuthGuard, CsrfGuard, ReadOnlyGuard } from './guards.js';
import type { ResolvedSession, SessionService } from './session.service.js';

async function errorOf(fn: () => unknown): Promise<AppError> {
  try {
    await fn();
  } catch (err) {
    return err as AppError;
  }
  throw new Error('expected an error');
}

describe('CsrfGuard', () => {
  const guard = new CsrfGuard();

  it('lets safe methods through without a token', () => {
    expect(guard.canActivate(fakeContext({ method: 'GET' }))).toBe(true);
    expect(guard.canActivate(fakeContext({ method: 'HEAD' }))).toBe(true);
  });

  it('accepts a write when header and cookie match', () => {
    const ctx = fakeContext({ method: 'POST', cookies: { sl_csrf: 'abc'.repeat(12) }, headers: { 'x-csrf-token': 'abc'.repeat(12) } });
    expect(guard.canActivate(ctx)).toBe(true);
  });

  it.each([
    ['no cookie, no header', {}, {}],
    ['cookie but no header', { sl_csrf: 'token-1' }, {}],
    ['header but no cookie', {}, { 'x-csrf-token': 'token-1' }],
    ['different values', { sl_csrf: 'token-1' }, { 'x-csrf-token': 'token-2' }],
  ])('rejects a write with %s', async (_label, cookies, headers) => {
    const err = await errorOf(() => guard.canActivate(fakeContext({ method: 'DELETE', cookies, headers })));
    expect(err.code).toBe('CSRF_INVALID');
  });
});

describe('AuthGuard', () => {
  const resolveWith = (result: ResolvedSession) =>
    ({ resolve: vi.fn().mockResolvedValue(result) }) as unknown as SessionService;

  const run = (rule: AccessRule | undefined, cookies: Record<string, string>, result: ResolvedSession) => {
    const s = store();
    const guard = new AuthGuard(reflectorWith({ [ACCESS_KEY]: rule }), resolveWith(result));
    return { s, promise: RequestContext.run(s, () => guard.canActivate(fakeContext({ cookies }))) };
  };

  it('fails loudly if the request context middleware is missing', async () => {
    const guard = new AuthGuard(reflectorWith({}), resolveWith({ ok: false, reason: 'NOT_FOUND' }));
    await expect(guard.canActivate(fakeContext({}))).rejects.toThrow(/Request context missing/);
  });

  it('allows a public route without a cookie', async () => {
    const { promise } = run({ type: 'public' }, {}, { ok: false, reason: 'NOT_FOUND' });
    await expect(promise).resolves.toBe(true);
  });

  it('rejects a protected route without a cookie (401)', async () => {
    const { promise } = run({ type: 'authenticated' }, {}, { ok: false, reason: 'NOT_FOUND' });
    expect((await errorOf(() => promise)).code).toBe('AUTH_REQUIRED');
  });

  it('stores the verified auth context for a valid session', async () => {
    const auth = authContext();
    const { s, promise } = run({ type: 'authenticated' }, { sl_session: 't' }, { ok: true, auth });
    await expect(promise).resolves.toBe(true);
    expect(s.auth).toBe(auth);
  });

  it('rejects an unknown or expired session on a protected route', async () => {
    const { promise } = run({ type: 'authenticated' }, { sl_session: 't' }, { ok: false, reason: 'NOT_FOUND' });
    expect((await errorOf(() => promise)).code).toBe('AUTH_REQUIRED');
  });

  it('lets an unknown session through on a public route, without auth', async () => {
    const { s, promise } = run({ type: 'public' }, { sl_session: 't' }, { ok: false, reason: 'NOT_FOUND' });
    await expect(promise).resolves.toBe(true);
    expect(s.auth).toBeUndefined();
  });

  it('blocks a suspended organization with ORG_SUSPENDED', async () => {
    const { promise } = run({ type: 'authenticated' }, { sl_session: 't' }, { ok: false, reason: 'ORG_SUSPENDED', auth: authContext() });
    const err = await errorOf(() => promise);
    expect(err.code).toBe('ORG_SUSPENDED');
    expect(err.status).toBe(403);
  });

  it('blocks a deactivated user with ACCOUNT_DEACTIVATED', async () => {
    const { promise } = run({ type: 'authenticated' }, { sl_session: 't' }, { ok: false, reason: 'USER_DEACTIVATED', auth: authContext() });
    expect((await errorOf(() => promise)).code).toBe('ACCOUNT_DEACTIVATED');
  });

  it('does not attach auth for a blocked user on a public route', async () => {
    const { s, promise } = run({ type: 'public' }, { sl_session: 't' }, { ok: false, reason: 'ORG_SUSPENDED', auth: authContext() });
    await expect(promise).resolves.toBe(true);
    expect(s.auth).toBeUndefined();
  });
});

describe('AccessGuard (deny by default + permissions)', () => {
  const audit = () => ({ log: vi.fn().mockResolvedValue(undefined) }) as unknown as AuditService & { log: ReturnType<typeof vi.fn> };

  const check = (rule: AccessRule | undefined, auth = authContext(), a = audit()) => {
    const guard = new AccessGuard(reflectorWith({ [ACCESS_KEY]: rule }), a);
    return RequestContext.run(store(auth), () => guard.canActivate(fakeContext({})));
  };

  it('DENIES a route that has no access rule at all (rule 5)', async () => {
    const err = await errorOf(() => check(undefined));
    expect(err.status).toBe(403);
    expect(err.message).toMatch(/not available/);
  });

  it('allows public routes even without a user', async () => {
    const guard = new AccessGuard(reflectorWith({ [ACCESS_KEY]: { type: 'public' } }), audit());
    await expect(RequestContext.run(store(), () => guard.canActivate(fakeContext({})))).resolves.toBe(true);
  });

  it('requires a user for authenticated routes', async () => {
    const guard = new AccessGuard(reflectorWith({ [ACCESS_KEY]: { type: 'authenticated' } }), audit());
    const err = await errorOf(() => RequestContext.run(store(), () => guard.canActivate(fakeContext({}))));
    expect(err.code).toBe('AUTH_REQUIRED');
    await expect(check({ type: 'authenticated' })).resolves.toBe(true);
  });

  it('allows a user who has every required permission', async () => {
    const auth = authContext({ permissions: new Set(['users.read', 'users.manage']) });
    await expect(check({ type: 'permissions', permissions: ['users.read', 'users.manage'] }, auth)).resolves.toBe(true);
  });

  it('denies (and audits) a user missing one of the permissions', async () => {
    const a = audit();
    const err = await errorOf(() => check({ type: 'permissions', permissions: ['users.read', 'users.manage'] }, authContext(), a));
    expect(err.status).toBe(403);
    expect(a.log).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'access.denied', outcome: 'FAILURE', errorMessage: 'MISSING_PERMISSION', metadata: expect.objectContaining({ missing: ['users.manage'] }) }),
    );
  });

  it('denies a Super Admin on organization routes (rule 9)', async () => {
    const admin = authContext({ isSuperAdmin: true, organizationId: null, permissions: new Set() });
    const err = await errorOf(() => check({ type: 'permissions', permissions: ['users.read'] }, admin));
    expect(err.message).toMatch(/platform admin area/);
  });

  it('allows only Super Admins on super-admin routes', async () => {
    const admin = authContext({ isSuperAdmin: true, organizationId: null });
    await expect(check({ type: 'superAdmin' }, admin)).resolves.toBe(true);
    const err = await errorOf(() => check({ type: 'superAdmin' }, authContext({ roleKey: 'OWNER', roleRank: 100 })));
    expect(err.status).toBe(403);
  });
});

describe('ReadOnlyGuard (trial ended without payment)', () => {
  const readOnlySub = { readOnly: true } as AuthContext['subscription'];
  type AuthContext = ReturnType<typeof authContext>;

  const check = (method: string, auth: AuthContext | undefined, allowed?: boolean) => {
    const guard = new ReadOnlyGuard(reflectorWith({ [READ_ONLY_ALLOWED_KEY]: allowed }));
    return RequestContext.run(store(auth), () => guard.canActivate(fakeContext({ method })));
  };

  it('always allows reading', () => {
    expect(check('GET', authContext({ subscription: readOnlySub }))).toBe(true);
  });

  it('allows writes for an active or trialing organization and for anonymous requests', () => {
    expect(check('POST', authContext({ subscription: { readOnly: false } as AuthContext['subscription'] }))).toBe(true);
    expect(check('POST', undefined)).toBe(true);
  });

  it('blocks writes when read-only, with an explanation', async () => {
    const err = await errorOf(() => check('PATCH', authContext({ subscription: readOnlySub })));
    expect(err.code).toBe('SUBSCRIPTION_READ_ONLY');
    expect(err.message).toMatch(/choose a plan/);
  });

  it('allows routes marked @AllowWhenReadOnly (e.g. choosing a plan)', () => {
    expect(check('POST', authContext({ subscription: readOnlySub }), true)).toBe(true);
  });
});
