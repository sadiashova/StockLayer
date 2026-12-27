// White-box tests for the shared audit service: every branch of log(), track() and describeError().
import { authContext, store } from '../../../test/support/unit.js';
import { Prisma } from '../../generated/prisma/client.js';
import { RequestContext } from '../context/request-context.js';
import { AppError } from '../errors/app-error.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import { AuditService } from './audit.service.js';

function setup(create = vi.fn().mockResolvedValue({})) {
  const prisma = { auditLog: { create } } as unknown as PrismaService;
  return { service: new AuditService(prisma), create };
}

const dataOf = (create: ReturnType<typeof vi.fn>, call = 0) => create.mock.calls[call][0].data;

describe('AuditService.log', () => {
  it('fills organization, actor, ip and request id from the logged-in request', async () => {
    const { service, create } = setup();
    await RequestContext.run(store(authContext()), () => service.log({ action: 'user.create', entityType: 'User', entityId: 'u-9' }));
    expect(dataOf(create)).toMatchObject({
      action: 'user.create',
      outcome: 'SUCCESS',
      entityType: 'User',
      entityId: 'u-9',
      organizationId: 'org-a',
      actorUserId: 'user-1',
      ip: '127.0.0.1',
      requestId: 'req-1',
      errorMessage: null,
    });
  });

  it('uses explicit organization and actor, including an explicit null', async () => {
    const { service, create } = setup();
    await RequestContext.run(store(authContext()), () =>
      service.log({ action: 'admin.organization.suspend', organizationId: 'org-b', actorUserId: null }),
    );
    expect(dataOf(create)).toMatchObject({ organizationId: 'org-b', actorUserId: null });
  });

  it('writes nulls when there is no request context (e.g. the seed)', async () => {
    const { service, create } = setup();
    await service.log({ action: 'seed.run' });
    expect(dataOf(create)).toMatchObject({ organizationId: null, actorUserId: null, ip: null, requestId: null, entityType: null, entityId: null });
  });

  it('cuts very long error messages to 500 characters', async () => {
    const { service, create } = setup();
    await service.log({ action: 'x', outcome: 'FAILURE', errorMessage: 'e'.repeat(2000) });
    expect(dataOf(create).errorMessage).toHaveLength(500);
  });

  it('never throws when the database write fails (the user action must not break)', async () => {
    const { service } = setup(vi.fn().mockRejectedValue(new Error('db down')));
    await expect(service.log({ action: 'x' })).resolves.toBeUndefined();
  });
});

describe('AuditService.track', () => {
  it('returns the result and records SUCCESS', async () => {
    const { service, create } = setup();
    await expect(service.track({ action: 'a' }, async () => 42)).resolves.toBe(42);
    expect(dataOf(create)).toMatchObject({ action: 'a', outcome: 'SUCCESS' });
  });

  it.each([
    ['an AppError (code and message)', new AppError(409, 'LAST_OWNER', 'Keep one Owner.'), 'LAST_OWNER: Keep one Owner.'],
    [
      'a Prisma known error (code only, no SQL details)',
      new Prisma.PrismaClientKnownRequestError('secret details', { code: 'P2002', clientVersion: 'test' }),
      'DB_P2002',
    ],
    ['a plain Error', new TypeError('boom'), 'TypeError: boom'],
    ['a non-Error value', 'just a string', 'Unknown error'],
  ])('records FAILURE for %s and re-throws it', async (_label, error, expected) => {
    const { service, create } = setup();
    await expect(service.track({ action: 'b' }, () => Promise.reject(error))).rejects.toBe(error);
    expect(dataOf(create)).toMatchObject({ action: 'b', outcome: 'FAILURE', errorMessage: expected });
  });
});
