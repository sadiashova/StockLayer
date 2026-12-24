import type { INestApplication } from '@nestjs/common';
import type { PrismaClient } from '../src/generated/prisma/client.js';
import { RequestContext } from '../src/core/context/request-context.js';
import { TenantPrismaService } from '../src/core/tenancy/tenant-prisma.service.js';
import { TenantScopeError } from '../src/core/tenancy/scope-args.js';
import { DEMO_PASSWORD, seedDemo } from '../src/modules/platform/onboarding/seed-demo.js';
import { createTestApp, TestClient } from './support/app.js';
import { createTestPrisma, resetDatabase } from './support/db.js';
import { authContext } from './support/unit.js';

/**
 * Tenant A = Dhaka Traders, Tenant B = Chattogram Wholesale (demo seed).
 * Every way of reaching B's records while logged in to A must fail with 404,
 * and B's data must be unchanged afterwards (security rules 1-3).
 */
describe('Phase 3: tenant isolation (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaClient;
  let a: TestClient;
  let orgA: string;
  let orgB: string;
  let userB: { id: string; name: string; roleId: string | null };
  let invitedB: string;
  let viewerRoleB: string;

  beforeAll(async () => {
    prisma = createTestPrisma();
    await resetDatabase(prisma);
    await seedDemo(prisma);
    app = await createTestApp();
    orgA = (await prisma.organization.findUniqueOrThrow({ where: { email: 'info@dhakatraders.test' } })).id;
    orgB = (await prisma.organization.findUniqueOrThrow({ where: { email: 'info@ctgwholesale.test' } })).id;
    userB = await prisma.user.findUniqueOrThrow({ where: { email: 'viewer@ctgwholesale.test' }, select: { id: true, name: true, roleId: true } });
    viewerRoleB = userB.roleId!;
    const ownerRoleB = await prisma.role.findUniqueOrThrow({ where: { organizationId_key: { organizationId: orgB, key: 'VIEWER_AUDITOR' } } });
    invitedB = (await prisma.user.create({
      data: { organizationId: orgB, email: 'pending@ctgwholesale.test', name: 'Pending B', status: 'INVITED', roleId: ownerRoleB.id },
    })).id;
    a = new TestClient(app);
    await a.login('owner@dhakatraders.test', DEMO_PASSWORD);
  });

  afterAll(async () => {
    await app.close();
    await prisma.$disconnect();
  });

  it('BB-13 READ: GET /users/:id of a Tenant B user is 404 (same answer as a missing id)', async () => {
    const other = await a.get(`/users/${userB.id}`);
    const missing = await a.get('/users/00000000-0000-4000-8000-000000000000');
    expect(other.status).toBe(404);
    expect(missing.status).toBe(404);
    expect(other.body.error).toEqual(missing.body.error); // does not reveal that the record exists
  });

  it('LIST: GET /users never contains Tenant B users, even when searching for them', async () => {
    const all = await a.get('/users?pageSize=100').expect(200);
    expect(all.body.total).toBe(8);
    expect(all.body.items.every((u: { email: string }) => u.email.endsWith('@dhakatraders.test'))).toBe(true);
    const search = await a.get('/users?q=ctgwholesale').expect(200);
    expect(search.body).toMatchObject({ items: [], total: 0 });
  });

  it('LIST: GET /roles returns only Tenant A roles', async () => {
    const res = await a.get('/roles').expect(200);
    expect(res.body.roles).toHaveLength(8);
    const ids = res.body.roles.map((r: { id: string }) => r.id);
    expect(ids).not.toContain(viewerRoleB);
  });

  it('UPDATE: PATCH /users/:id, /role and /status on a Tenant B user are 404 and change nothing', async () => {
    expect((await a.patch(`/users/${userB.id}`, { name: 'Hacked' })).status).toBe(404);
    const myViewerRole = await prisma.role.findUniqueOrThrow({ where: { organizationId_key: { organizationId: orgA, key: 'VIEWER_AUDITOR' } } });
    expect((await a.patch(`/users/${userB.id}/role`, { roleId: myViewerRole.id })).status).toBe(404);
    expect((await a.patch(`/users/${userB.id}/status`, { status: 'DEACTIVATED' })).status).toBe(404);
    const after = await prisma.user.findUniqueOrThrow({ where: { id: userB.id } });
    expect(after).toMatchObject({ name: userB.name, roleId: viewerRoleB, status: 'ACTIVE', organizationId: orgB });
  });

  it("UPDATE: giving an A user a Tenant B role id is refused (role not found in A)", async () => {
    const auditorA = await prisma.user.findUniqueOrThrow({ where: { email: 'auditor@dhakatraders.test' } });
    const res = await a.patch(`/users/${auditorA.id}/role`, { roleId: viewerRoleB });
    expect(res.status).toBe(400);
    expect(res.body.error.fields).toEqual({ roleId: 'Choose a role from the list.' });
    expect((await prisma.user.findUniqueOrThrow({ where: { id: auditorA.id } })).roleId).toBe(auditorA.roleId);
  });

  it('CREATE: a new user always lands in Tenant A, even if the body names Tenant B', async () => {
    const roleA = await prisma.role.findUniqueOrThrow({ where: { organizationId_key: { organizationId: orgA, key: 'SALES_MANAGER' } } });
    const res = await a.post('/users', {
      mode: 'password', name: 'Sneaky', email: 'sneaky@dhakatraders.test', password: 'Strong-pass-123',
      roleId: roleA.id, organizationId: orgB,
    });
    expect(res.status).toBe(201);
    const row = await prisma.user.findUniqueOrThrow({ where: { email: 'sneaky@dhakatraders.test' } });
    expect(row.organizationId).toBe(orgA);
  });

  it('CREATE: a Tenant B role id cannot be used to create an A user', async () => {
    const res = await a.post('/users', { mode: 'invite', name: 'X Y', email: 'xy@dhakatraders.test', roleId: viewerRoleB });
    expect(res.status).toBe(400);
    expect(await prisma.user.findUnique({ where: { email: 'xy@dhakatraders.test' } })).toBeNull();
  });

  it('DELETE: DELETE /users/:id of a Tenant B invitation is 404 and the row still exists', async () => {
    expect((await a.delete(`/users/${invitedB}`)).status).toBe(404);
    expect((await a.post(`/users/${invitedB}/resend-invite`)).status).toBe(404);
    expect(await prisma.user.findUnique({ where: { id: invitedB } })).not.toBeNull();
  });

  it('SETTINGS: /organization shows and changes only Tenant A; B is unchanged', async () => {
    const before = await prisma.organization.findUniqueOrThrow({ where: { id: orgB }, include: { settings: true } });
    const res = await a.get('/organization').expect(200);
    expect(res.body.id).toBe(orgA);
    const upd = await a.patch('/organization', { name: 'Dhaka Traders Renamed', settings: { ...res.body.settings, currency: 'USD' }, id: orgB });
    expect(upd.status).toBe(200);
    expect(upd.body).toMatchObject({ id: orgA, name: 'Dhaka Traders Renamed' });
    const after = await prisma.organization.findUniqueOrThrow({ where: { id: orgB }, include: { settings: true } });
    expect(after.name).toBe(before.name);
    expect(after.settings!.currency).toBe(before.settings!.currency);
  });

  it('a malformed id is also just 404', async () => {
    expect((await a.get('/users/not-a-uuid')).status).toBe(404);
  });

  describe('data-access layer directly (TenantPrismaService)', () => {
    const inTenant = <T>(organizationId: string | null, fn: () => Promise<T>) =>
      RequestContext.run(
        { requestId: 'test', ip: null, userAgent: null, auth: authContext({ organizationId }) },
        fn,
      );

    it('findUnique / update / delete with another tenant id find nothing', async () => {
      const tenant = app.get(TenantPrismaService);
      await inTenant(orgA, async () => {
        expect(await tenant.db.user.findUnique({ where: { id: userB.id } })).toBeNull();
        expect(await tenant.db.user.findFirst({ where: { organizationId: orgB } })).toBeNull();
        await expect(tenant.db.user.update({ where: { id: userB.id }, data: { name: 'X' } })).rejects.toMatchObject({ code: 'P2025' });
        expect((await tenant.db.user.updateMany({ where: { id: userB.id }, data: { name: 'X' } })).count).toBe(0);
        expect((await tenant.db.user.deleteMany({ where: { id: invitedB } })).count).toBe(0);
      });
      expect((await prisma.user.findUniqueOrThrow({ where: { id: userB.id } })).name).toBe(userB.name);
    });

    it('scoping also applies inside an interactive transaction', async () => {
      const tenant = app.get(TenantPrismaService);
      await inTenant(orgA, () =>
        tenant.db.$transaction(async (tx) => {
          expect(await tx.user.findUnique({ where: { id: userB.id } })).toBeNull();
          expect(await tx.user.count()).toBe(9); // 8 demo users + "Sneaky"
        }),
      );
    });

    it('refuses to run without a logged-in organization (e.g. a Super Admin or a background job)', async () => {
      const tenant = app.get(TenantPrismaService);
      await expect(inTenant(null, () => tenant.db.user.findMany())).rejects.toBeInstanceOf(TenantScopeError);
      await expect(tenant.db.user.findMany()).rejects.toThrow(/Tenant context missing/);
    });
  });
});
