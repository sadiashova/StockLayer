import type { INestApplication } from '@nestjs/common';
import type { PrismaClient } from '../src/generated/prisma/client.js';
import { DevMailerService } from '../src/core/mail/dev-mailer.service.js';
import { DEMO_PASSWORD, seedDemo } from '../src/modules/platform/onboarding/seed-demo.js';
import { createTestApp, TestClient } from './support/app.js';
import { createTestPrisma, resetDatabase } from './support/db.js';

const DT = (name: string) => `${name}@dhakatraders.test`;

describe('Phase 3: RBAC and user management (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaClient;
  let orgA: string;
  const roleId = async (key: string) =>
    (await prisma.role.findUniqueOrThrow({ where: { organizationId_key: { organizationId: orgA, key } } })).id;
  const userId = async (email: string) => (await prisma.user.findUniqueOrThrow({ where: { email } })).id;
  const as = async (email: string) => {
    const c = new TestClient(app);
    await c.login(email, DEMO_PASSWORD);
    return c;
  };

  beforeAll(async () => {
    prisma = createTestPrisma();
    await resetDatabase(prisma);
    await seedDemo(prisma);
    app = await createTestApp();
    orgA = (await prisma.organization.findUniqueOrThrow({ where: { email: 'info@dhakatraders.test' } })).id;
  });

  afterAll(async () => {
    await app.close();
    await prisma.$disconnect();
  });

  describe('permission checks on the backend (rules 4 and 5)', () => {
    it('BB-04: Viewer/Auditor can list users but cannot add one (403)', async () => {
      const viewer = await as(DT('auditor'));
      expect((await viewer.get('/users')).status).toBe(200);
      const res = await viewer.post('/users', { mode: 'invite', name: 'New Person', email: DT('new1'), roleId: await roleId('VIEWER_AUDITOR') });
      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe('FORBIDDEN');
    });

    it('Sales Manager cannot even list users or roles (403)', async () => {
      const sales = await as(DT('sales'));
      expect((await sales.get('/users')).status).toBe(403);
      expect((await sales.get('/roles')).status).toBe(403);
      expect((await sales.get('/organization')).status).toBe(403);
    });

    it('Viewer cannot change organization settings (403)', async () => {
      const viewer = await as(DT('auditor'));
      const org = await viewer.get('/organization').expect(200);
      expect((await viewer.patch('/organization', { name: 'X Org', settings: org.body.settings })).status).toBe(403);
    });

    it('a Super Admin cannot use organization endpoints (only /admin endpoints, rule 9)', async () => {
      const sa = await as('superadmin@stocklayer.test');
      expect((await sa.get('/users')).status).toBe(403);
    });

    it('not logged in: 401', async () => {
      expect((await new TestClient(app).get('/users')).status).toBe(401);
    });

    it('a denied attempt is written to the audit log', async () => {
      const count = await prisma.auditLog.count({ where: { action: 'access.denied', organizationId: orgA } });
      expect(count).toBeGreaterThan(0);
    });
  });

  describe('list: search, filter, sort, pagination', () => {
    it('paginates with a stable order and returns the total', async () => {
      const owner = await as(DT('owner'));
      const p1 = await owner.get('/users?pageSize=3&page=1&sort=email').expect(200);
      const p2 = await owner.get('/users?pageSize=3&page=2&sort=email').expect(200);
      expect(p1.body).toMatchObject({ total: 8, page: 1, pageSize: 3 });
      expect(p1.body.items).toHaveLength(3);
      const emails = [...p1.body.items, ...p2.body.items].map((u: { email: string }) => u.email);
      expect(new Set(emails).size).toBe(6);
      expect(emails).toEqual([...emails].sort());
    });

    it('sorts descending, searches and filters by role and status', async () => {
      const owner = await as(DT('owner'));
      const desc = await owner.get('/users?sort=name&dir=desc').expect(200);
      const names = desc.body.items.map((u: { name: string }) => u.name);
      expect(names).toEqual([...names].sort((x: string, y: string) => y.localeCompare(x)));
      const search = await owner.get('/users?q=FINANCE').expect(200);
      expect(search.body.items.map((u: { email: string }) => u.email)).toEqual([DT('finance')]);
      const byRole = await owner.get('/users?roleKey=OWNER').expect(200);
      expect(byRole.body.total).toBe(1);
      const byStatus = await owner.get('/users?status=DEACTIVATED').expect(200);
      expect(byStatus.body.total).toBe(0);
    });

    it('rejects bad query values with a clear 400', async () => {
      const owner = await as(DT('owner'));
      expect((await owner.get('/users?pageSize=500')).status).toBe(400);
      expect((await owner.get('/users?sort=passwordHash')).status).toBe(400);
    });

    it('never returns password hashes', async () => {
      const owner = await as(DT('owner'));
      const res = await owner.get('/users').expect(200);
      expect(JSON.stringify(res.body)).not.toMatch(/argon2|passwordHash/);
    });
  });

  describe('role rules (rule 10)', () => {
    it('Admin cannot give the Owner role (more powerful than Admin)', async () => {
      const admin = await as(DT('admin'));
      const res = await admin.patch(`/users/${await userId(DT('sales'))}/role`, { roleId: await roleId('OWNER') });
      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe('ROLE_TOO_POWERFUL');
    });

    it('Admin cannot create a user with the Owner role', async () => {
      const admin = await as(DT('admin'));
      const res = await admin.post('/users', { mode: 'invite', name: 'Boss Two', email: DT('boss2'), roleId: await roleId('OWNER') });
      expect(res.status).toBe(403);
      expect(await prisma.user.findUnique({ where: { email: DT('boss2') } })).toBeNull();
    });

    it('Admin cannot deactivate or change the Owner (target more powerful)', async () => {
      const admin = await as(DT('admin'));
      const ownerId = await userId(DT('owner'));
      expect((await admin.patch(`/users/${ownerId}/status`, { status: 'DEACTIVATED' })).body.error.code).toBe('TARGET_TOO_POWERFUL');
      expect((await admin.patch(`/users/${ownerId}/role`, { roleId: await roleId('VIEWER_AUDITOR') })).body.error.code).toBe('TARGET_TOO_POWERFUL');
    });

    it('nobody can change their own role or deactivate themselves', async () => {
      const owner = await as(DT('owner'));
      const ownerId = await userId(DT('owner'));
      expect((await owner.patch(`/users/${ownerId}/role`, { roleId: await roleId('VIEWER_AUDITOR') })).body.error.code).toBe('CANNOT_CHANGE_SELF');
      expect((await owner.patch(`/users/${ownerId}/status`, { status: 'DEACTIVATED' })).body.error.code).toBe('CANNOT_CHANGE_SELF');
    });

    it('Admin can change a lower user role, and it is audited with SUCCESS', async () => {
      const admin = await as(DT('admin'));
      const target = await userId(DT('warehouse'));
      const res = await admin.patch(`/users/${target}/role`, { roleId: await roleId('INVENTORY_MANAGER') });
      expect(res.status).toBe(200);
      expect(res.body.role.key).toBe('INVENTORY_MANAGER');
      const log = await prisma.auditLog.findFirst({ where: { action: 'user.role.change', entityId: target }, orderBy: { createdAt: 'desc' } });
      expect(log?.outcome).toBe('SUCCESS');
    });

    it('a refused role change is audited as FAILURE', async () => {
      const log = await prisma.auditLog.findFirst({ where: { action: 'user.role.change', outcome: 'FAILURE' } });
      expect(log?.errorMessage).toMatch(/ROLE_TOO_POWERFUL|TARGET_TOO_POWERFUL|CANNOT_CHANGE_SELF/);
    });

    it('the last Owner is protected even when two Owners demote each other at the same moment', async () => {
      const owner = await as(DT('owner'));
      const adminId = await userId(DT('admin'));
      const ownerId = await userId(DT('owner'));
      await owner.patch(`/users/${adminId}/role`, { roleId: await roleId('OWNER') }).then((r) => expect(r.status).toBe(200));
      const secondOwner = await as(DT('admin'));
      const viewerRole = await roleId('VIEWER_AUDITOR');
      const [r1, r2] = await Promise.all([
        owner.patch(`/users/${adminId}/role`, { roleId: viewerRole }),
        secondOwner.patch(`/users/${ownerId}/role`, { roleId: viewerRole }),
      ]);
      const statuses = [r1.status, r2.status].sort((x, y) => x - y);
      expect(statuses).toEqual([200, 403]);
      expect([r1.body, r2.body].find((b) => b.error)?.error.code).toBe('LAST_OWNER');
      const owners = await prisma.user.count({ where: { organizationId: orgA, role: { key: 'OWNER' }, status: 'ACTIVE' } });
      expect(owners).toBe(1);
      // put things back for the next tests
      const remaining = await prisma.user.findFirstOrThrow({ where: { organizationId: orgA, role: { key: 'OWNER' } } });
      const other = remaining.id === ownerId ? adminId : ownerId;
      const restorer = await as(remaining.email);
      await restorer.patch(`/users/${other}/role`, { roleId: await roleId(other === ownerId ? 'OWNER' : 'ORG_ADMIN') });
      if (other === ownerId) await (await as(DT('owner'))).patch(`/users/${adminId}/role`, { roleId: await roleId('ORG_ADMIN') });
      const finalRoles = await prisma.user.findMany({ where: { id: { in: [ownerId, adminId] } }, include: { role: true } });
      expect(Object.fromEntries(finalRoles.map((u) => [u.email, u.role!.key]))).toEqual({ [DT('owner')]: 'OWNER', [DT('admin')]: 'ORG_ADMIN' });
    });
  });

  describe('add, invite, deactivate', () => {
    it('invite: the link (printed by the dev mailer) sets a password and logs the user in once', async () => {
      const admin = await as(DT('admin'));
      const res = await admin.post('/users', { mode: 'invite', name: 'Invited Person', email: DT('invited'), roleId: await roleId('SALES_MANAGER') });
      expect(res.status).toBe(201);
      expect(res.body).toMatchObject({ status: 'INVITED', role: { key: 'SALES_MANAGER' } });

      const mail = app.get(DevMailerService).lastTo(DT('invited'));
      const token = new URL(mail!.link!).searchParams.get('token')!;
      const guest = new TestClient(app);
      const accepted = await guest.post('/auth/accept-invite', { token, password: 'New-strong-pass-1' });
      expect(accepted.status).toBe(200);
      expect(accepted.body.user).toMatchObject({ email: DT('invited'), emailVerified: true });
      expect((await guest.get('/auth/me')).status).toBe(200);

      const again = await new TestClient(app).post('/auth/accept-invite', { token, password: 'New-strong-pass-1' });
      expect(again.status).toBe(400);
      expect(again.body.error.code).toBe('TOKEN_INVALID');
    });

    it('cannot add a second account with an existing email', async () => {
      const admin = await as(DT('admin'));
      const res = await admin.post('/users', { mode: 'invite', name: 'Dup', email: DT('sales'), roleId: await roleId('SALES_MANAGER') });
      expect(res.status).toBe(409);
      expect(res.body.error.fields).toHaveProperty('email');
    });

    it('add with password, then deactivate: the user is logged out at once and cannot log in', async () => {
      const admin = await as(DT('admin'));
      const created = await admin.post('/users', {
        mode: 'password', name: 'Temp Worker', email: DT('temp'), roleId: await roleId('WAREHOUSE_MANAGER'), password: 'Temp-pass-1234',
      });
      expect(created.status).toBe(201);
      const temp = new TestClient(app);
      await temp.login(DT('temp'), 'Temp-pass-1234');
      expect((await temp.get('/auth/me')).status).toBe(200);

      expect((await admin.patch(`/users/${created.body.id}/status`, { status: 'DEACTIVATED' })).status).toBe(200);
      expect((await temp.get('/auth/me')).status).toBe(401); // session revoked
      expect((await new TestClient(app).post('/auth/login', { email: DT('temp'), password: 'Temp-pass-1234' })).status).toBe(403);

      expect((await admin.patch(`/users/${created.body.id}/status`, { status: 'ACTIVE' })).status).toBe(200);
      await new TestClient(app).login(DT('temp'), 'Temp-pass-1234');
    });

    it('only invitations can be deleted; active users must be deactivated', async () => {
      const admin = await as(DT('admin'));
      const res = await admin.delete(`/users/${await userId(DT('temp'))}`);
      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe('USER_NOT_INVITED');

      // The Growth plan's 10 seats are now full; deactivating frees one for the invitation.
      await admin.patch(`/users/${await userId(DT('temp'))}/status`, { status: 'DEACTIVATED' }).then((r) => expect(r.status).toBe(200));
      const inv = await admin.post('/users', { mode: 'invite', name: 'Changed Mind', email: DT('cancel'), roleId: await roleId('VIEWER_AUDITOR') });
      expect(inv.status).toBe(201);
      expect((await admin.post(`/users/${inv.body.id}/resend-invite`)).status).toBe(204);
      expect((await admin.delete(`/users/${inv.body.id}`)).status).toBe(204);
      expect(await prisma.user.findUnique({ where: { email: DT('cancel') } })).toBeNull();
    });

    it('roles endpoint shows the matrix and which roles the caller may assign', async () => {
      const admin = await as(DT('admin'));
      const res = await admin.get('/roles').expect(200);
      const byKey = Object.fromEntries(res.body.roles.map((r: { key: string }) => [r.key, r]));
      expect(byKey.OWNER.assignable).toBe(false);
      expect(byKey.ORG_ADMIN.assignable).toBe(true);
      expect(byKey.OWNER.permissions).toContain('subscription.manage');
      expect(res.body.permissions.length).toBeGreaterThan(20);
    });

    it('organization settings: validation errors are per field', async () => {
      const owner = await as(DT('owner'));
      const org = await owner.get('/organization').expect(200);
      const res = await owner.patch('/organization', { name: 'D', settings: { ...org.body.settings, taxEnabled: true, taxRatePercent: 0 } });
      expect(res.status).toBe(400);
      expect(res.body.error.fields).toMatchObject({ name: expect.any(String), 'settings.taxRatePercent': expect.any(String) });
    });
  });
});
