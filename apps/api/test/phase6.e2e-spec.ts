import type { INestApplication } from '@nestjs/common';
import type { PrismaClient } from '../src/generated/prisma/client.js';
import { DevMailerService } from '../src/core/mail/dev-mailer.service.js';
import { DEMO_PASSWORD, seedDemo } from '../src/modules/platform/onboarding/seed-demo.js';
import { createTestApp, registerBody, TestClient } from './support/app.js';
import { createTestPrisma, resetDatabase } from './support/db.js';

const DAY = 24 * 60 * 60 * 1000;

describe('Phase 6: subscription, admin, account security, approvals, reports (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaClient;
  let mailer: DevMailerService;
  let ctg: string;
  let dhaka: string;
  const as = async (email: string, password = DEMO_PASSWORD) => {
    const c = new TestClient(app);
    await c.login(email, password);
    return c;
  };
  const tokenFrom = (email: string) => new URL(mailer.lastTo(email)!.link!).searchParams.get('token')!;
  const roleId = async (organizationId: string, key: string) =>
    (await prisma.role.findUniqueOrThrow({ where: { organizationId_key: { organizationId, key } } })).id;
  const userId = async (email: string) => (await prisma.user.findUniqueOrThrow({ where: { email } })).id;

  beforeAll(async () => {
    prisma = createTestPrisma();
    await resetDatabase(prisma);
    await seedDemo(prisma);
    app = await createTestApp();
    mailer = app.get(DevMailerService);
    ctg = (await prisma.organization.findUniqueOrThrow({ where: { email: 'info@ctgwholesale.test' } })).id;
    dhaka = (await prisma.organization.findUniqueOrThrow({ where: { email: 'info@dhakatraders.test' } })).id;
  });

  afterAll(async () => {
    await app.close();
    await prisma.$disconnect();
  });

  describe('subscription lifecycle and plan changes', () => {
    it('an ended trial becomes read-only; the Owner can still pay (demo) and writing works again', async () => {
      await prisma.subscription.update({ where: { organizationId: ctg }, data: { trialEndsAt: new Date(Date.now() - 1000) } });
      const owner = await as('owner@ctgwholesale.test');
      const me = await owner.get('/auth/me').expect(200);
      expect(me.body.subscription).toMatchObject({ effectiveStatus: 'EXPIRED', readOnly: true });
      expect((await prisma.subscription.findUniqueOrThrow({ where: { organizationId: ctg } })).status).toBe('EXPIRED');
      expect(await prisma.auditLog.count({ where: { organizationId: ctg, action: 'subscription.trial.expired' } })).toBe(1);

      const admin = await as('admin@ctgwholesale.test');
      expect((await admin.get('/users')).status).toBe(200); // reading still works
      const write = await admin.patch(`/users/${await userId('viewer@ctgwholesale.test')}`, { name: 'Mitu V' });
      expect(write.status).toBe(403);
      expect(write.body.error.code).toBe('SUBSCRIPTION_READ_ONLY');
      expect((await admin.post('/subscription/demo-payment', { planCode: 'GROWTH' })).status).toBe(403); // not the Owner

      const paid = await owner.post('/subscription/demo-payment', { planCode: 'GROWTH' });
      expect(paid.status).toBe(200);
      expect(paid.body.subscription).toMatchObject({ effectiveStatus: 'ACTIVE', planCode: 'GROWTH', readOnly: false });
      expect((await admin.patch(`/users/${await userId('viewer@ctgwholesale.test')}`, { name: 'Mitu V' })).status).toBe(200);
      expect((await owner.post('/subscription/demo-payment', { planCode: 'GROWTH' })).status).toBe(409);
    });

    it('upgrade is immediate; downgrade waits for the end of the period; it can be cancelled', async () => {
      const owner = await as('owner@ctgwholesale.test');
      const up = await owner.post('/subscription/change-plan', { planCode: 'BUSINESS' });
      expect(up.body.subscription).toMatchObject({ planCode: 'BUSINESS', pendingPlanCode: null });
      expect(up.body.usage.users.limit).toBe(50);

      const down = await owner.post('/subscription/change-plan', { planCode: 'STARTER' });
      expect(down.body.subscription).toMatchObject({ planCode: 'BUSINESS', pendingPlanCode: 'STARTER' });
      expect(down.body.subscription.pendingEffectiveAt).toBe(down.body.subscription.currentPeriodEnd);
      expect((await owner.delete('/subscription/pending-change')).body.subscription.pendingPlanCode).toBeNull();
      expect((await owner.post('/subscription/change-plan', { planCode: 'BUSINESS' })).status).toBe(409);
      expect((await owner.post('/subscription/change-plan', { planCode: 'GOLD' })).status).toBe(400);
    });

    it('a scheduled downgrade is applied when the period ends, and the period renews', async () => {
      const owner = await as('owner@ctgwholesale.test');
      await owner.post('/subscription/change-plan', { planCode: 'STARTER' });
      const past = new Date(Date.now() - DAY);
      await prisma.subscription.update({ where: { organizationId: ctg }, data: { currentPeriodEnd: past, pendingEffectiveAt: past } });
      const res = await owner.get('/subscription').expect(200);
      expect(res.body.subscription).toMatchObject({ planCode: 'STARTER', pendingPlanCode: null, effectiveStatus: 'ACTIVE' });
      expect(new Date(res.body.subscription.currentPeriodEnd).getTime()).toBeGreaterThan(Date.now());
      expect(res.body.usage.users).toEqual({ used: 3, limit: 3 });
    });
  });

  describe('Super Admin: organizations', () => {
    it('suspending blocks every user of that organization at once; reactivating restores access', async () => {
      const owner = await as('owner@ctgwholesale.test');
      const sa = await as('superadmin@stocklayer.test');
      expect((await sa.post(`/admin/organizations/${ctg}/suspend`, { reason: 'x' })).status).toBe(400);
      expect((await sa.post(`/admin/organizations/${ctg}/suspend`, { reason: 'Unpaid invoices (demo)' })).status).toBe(204);
      const blocked = await owner.get('/auth/me');
      expect(blocked.status).toBe(403);
      expect(blocked.body.error.code).toBe('ORG_SUSPENDED');
      const login = await new TestClient(app).post('/auth/login', { email: 'admin@ctgwholesale.test', password: DEMO_PASSWORD });
      expect(login.body.error.code).toBe('ORG_SUSPENDED');
      expect((await sa.post(`/admin/organizations/${ctg}/suspend`, { reason: 'again please' })).status).toBe(409);

      const log = await prisma.auditLog.findFirst({ where: { action: 'admin.organization.suspend', outcome: 'SUCCESS' } });
      expect(log).toMatchObject({ organizationId: ctg, actorUserId: await userId('superadmin@stocklayer.test') });

      expect((await sa.post(`/admin/organizations/${ctg}/reactivate`)).status).toBe(204);
      expect((await owner.get('/auth/me')).status).toBe(200);
      expect((await sa.post('/admin/organizations/00000000-0000-4000-8000-000000000000/reactivate')).status).toBe(404);
    });

    it('overview and organization list work across tenants for the Super Admin only', async () => {
      const sa = await as('superadmin@stocklayer.test');
      const overview = await sa.get('/admin/overview').expect(200);
      expect(overview.body.organizations).toMatchObject({ total: 3, suspended: 0 });
      expect(overview.body.recentAdminActions[0].action).toMatch(/^admin\.organization\./);
      const list = await sa.get('/admin/organizations?q=dhaka').expect(200);
      expect(list.body.items).toHaveLength(1);
      expect(list.body.items[0]).toMatchObject({ name: 'Dhaka Traders Ltd', userCount: 8, planName: 'Growth' });

      const orgOwner = await as('owner@dhakatraders.test');
      expect((await orgOwner.get('/admin/overview')).status).toBe(403);
      expect((await orgOwner.post(`/admin/organizations/${ctg}/suspend`, { reason: 'Hostile takeover' })).status).toBe(403);
    });

    it('failed logins are visible to the Super Admin and to organization admins (own users only)', async () => {
      await new TestClient(app).post('/auth/login', { email: 'sales@dhakatraders.test', password: 'wrong-password-1' });
      const sa = await as('superadmin@stocklayer.test');
      const platform = await sa.get('/admin/failed-logins').expect(200);
      expect(platform.body.find((g: { email: string }) => g.email === 'sales@dhakatraders.test')).toMatchObject({ failures: 1 });

      const dhakaAdmin = await as('admin@dhakatraders.test');
      const org = await dhakaAdmin.get('/security/failed-logins').expect(200);
      expect(org.body.map((u: { email: string }) => u.email)).toContain('sales@dhakatraders.test');
      const ctgAdmin = await as('admin@ctgwholesale.test');
      const other = await ctgAdmin.get('/security/failed-logins').expect(200);
      expect(other.body.map((u: { email: string }) => u.email)).not.toContain('sales@dhakatraders.test');
    });

    it('an admin can unlock a user who was locked by failed logins', async () => {
      await prisma.user.update({ where: { email: 'procurement@dhakatraders.test' }, data: { failedLoginCount: 5, lockedUntil: new Date(Date.now() + 10 * 60_000) } });
      const login = await new TestClient(app).post('/auth/login', { email: 'procurement@dhakatraders.test', password: DEMO_PASSWORD });
      expect(login.status).toBe(429);
      const admin = await as('admin@dhakatraders.test');
      expect((await admin.post(`/users/${await userId('procurement@dhakatraders.test')}/unlock`)).status).toBe(200);
      await as('procurement@dhakatraders.test');
    });
  });

  describe('password reset, email verification, change password', () => {
    it('reset link works once, logs out old sessions, and the new password works', async () => {
      const old = await as('finance@dhakatraders.test');
      const unknown = await new TestClient(app).post('/auth/password-reset/request', { email: 'nobody@nowhere.test' });
      expect(unknown.status).toBe(204); // same answer: does not reveal which emails exist
      expect(mailer.lastTo('nobody@nowhere.test')).toBeUndefined();

      expect((await new TestClient(app).post('/auth/password-reset/request', { email: 'finance@dhakatraders.test' })).status).toBe(204);
      const token = tokenFrom('finance@dhakatraders.test');
      const weak = await new TestClient(app).post('/auth/password-reset/confirm', { token, password: 'short' });
      expect(weak.status).toBe(400);
      expect((await new TestClient(app).post('/auth/password-reset/confirm', { token, password: 'Brand-new-pass-1' })).status).toBe(204);
      expect((await old.get('/auth/me')).status).toBe(401);
      await as('finance@dhakatraders.test', 'Brand-new-pass-1');
      const again = await new TestClient(app).post('/auth/password-reset/confirm', { token, password: 'Another-pass-2' });
      expect(again.body.error.code).toBe('TOKEN_INVALID');
    });

    it('at most 3 reset emails per hour per account', async () => {
      for (let i = 0; i < 5; i++) await new TestClient(app).post('/auth/password-reset/request', { email: 'auditor@dhakatraders.test' });
      const count = await prisma.userToken.count({ where: { user: { email: 'auditor@dhakatraders.test' }, purpose: 'PASSWORD_RESET' } });
      expect(count).toBe(3);
    });

    it('a new Owner gets a verification link at registration and can verify', async () => {
      const client = new TestClient(app);
      await client.post('/auth/register', registerBody({ orgEmail: 'hello@verifyorg.test', ownerEmail: 'owner@verifyorg.test' })).then((r) => expect(r.status).toBe(201));
      expect((await client.get('/auth/me')).body.user.emailVerified).toBe(false);
      const token = tokenFrom('owner@verifyorg.test');
      expect((await new TestClient(app).post('/auth/verify-email/confirm', { token })).status).toBe(204);
      expect((await client.get('/auth/me')).body.user.emailVerified).toBe(true);
      expect((await client.post('/account/verify-email')).status).toBe(409);
    });

    it('change password needs the current one and logs out the other sessions only', async () => {
      const a = await as('inventory@dhakatraders.test');
      const b = await as('inventory@dhakatraders.test');
      const wrong = await a.post('/account/password', { currentPassword: 'nope', newPassword: 'Changed-pass-123' });
      expect(wrong.body.error.fields).toHaveProperty('currentPassword');
      expect((await a.post('/account/password', { currentPassword: DEMO_PASSWORD, newPassword: 'Changed-pass-123' })).status).toBe(204);
      expect((await a.get('/auth/me')).status).toBe(200);
      expect((await b.get('/auth/me')).status).toBe(401);
      const activity = await a.get('/account/activity').expect(200);
      expect(activity.body.logins[0]).toMatchObject({ success: true });
      expect(activity.body.actions.map((x: { action: string }) => x.action)).toContain('account.password.change');
      await a.post('/account/password', { currentPassword: 'Changed-pass-123', newPassword: DEMO_PASSWORD });
    });
  });

  describe('approvals', () => {
    let requestId: string;

    it('a request cannot be approved by the person who made it (no self-approval)', async () => {
      const inv = await as('inventory@dhakatraders.test');
      const types = await inv.get('/approvals/types').expect(200);
      expect(types.body.map((t: { type: string }) => t.type)).toContain('user.role.change');
      const res = await inv.post('/approvals', {
        type: 'user.role.change',
        payload: { userId: await userId('auditor@dhakatraders.test'), roleId: await roleId(dhaka, 'FINANCE_OFFICER') },
        reason: 'Imran will help with month-end closing.',
      });
      expect(res.status).toBe(201);
      expect(res.body.summary).toBe("Change Imran Auditor's role from Viewer / Auditor to Finance Officer");
      expect(res.body).toMatchObject({ status: 'PENDING', canDecide: false, canCancel: true });
      requestId = res.body.id;
      const self = await inv.post(`/approvals/${requestId}/decision`, { decision: 'APPROVE' });
      expect(self.status).toBe(403);
      expect(self.body.error.code).toBe('SELF_APPROVAL');
    });

    it('a decider without the type permission is refused; a requester-only role cannot decide at all', async () => {
      const warehouse = await as('warehouse@dhakatraders.test');
      expect((await warehouse.post(`/approvals/${requestId}/decision`, { decision: 'APPROVE' })).status).toBe(403);
      expect((await warehouse.get('/approvals')).body.total).toBe(0); // sees only own requests
    });

    it('another approver approves: the action runs as the approver and is audited', async () => {
      const admin = await as('admin@dhakatraders.test');
      const list = await admin.get('/approvals?status=PENDING').expect(200);
      expect(list.body.items[0]).toMatchObject({ id: requestId, canDecide: true });
      const res = await admin.post(`/approvals/${requestId}/decision`, { decision: 'APPROVE', note: 'OK for this month' });
      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({ status: 'APPROVED', decidedBy: { name: 'Nadia Admin' }, decisionNote: 'OK for this month' });
      const auditor = await prisma.user.findUniqueOrThrow({ where: { email: 'auditor@dhakatraders.test' }, include: { role: true } });
      expect(auditor.role!.key).toBe('FINANCE_OFFICER');
      expect(await prisma.auditLog.count({ where: { action: 'approval.approve', entityId: requestId, outcome: 'SUCCESS' } })).toBe(1);
      expect((await admin.post(`/approvals/${requestId}/decision`, { decision: 'DENY' })).status).toBe(409);
    });

    it('two approvers deciding at the same moment: exactly one wins', async () => {
      const inv = await as('inventory@dhakatraders.test');
      const created = await inv.post('/approvals', {
        type: 'user.role.change',
        payload: { userId: await userId('auditor@dhakatraders.test'), roleId: await roleId(dhaka, 'VIEWER_AUDITOR') },
        reason: 'Month-end closing is finished.',
      });
      const [owner, admin] = [await as('owner@dhakatraders.test'), await as('admin@dhakatraders.test')];
      const [r1, r2] = await Promise.all([
        owner.post(`/approvals/${created.body.id}/decision`, { decision: 'APPROVE' }),
        admin.post(`/approvals/${created.body.id}/decision`, { decision: 'DENY' }),
      ]);
      expect([r1.status, r2.status].sort((a, b) => a - b)).toEqual([200, 409]);
    });

    it('if the approver may not perform the action, the request stays pending with the reason', async () => {
      const inv = await as('inventory@dhakatraders.test');
      const created = await inv.post('/approvals', {
        type: 'user.role.change',
        payload: { userId: await userId('owner@dhakatraders.test'), roleId: await roleId(dhaka, 'SALES_MANAGER') },
        reason: 'Testing what happens with a stronger target.',
      });
      const admin = await as('admin@dhakatraders.test');
      const res = await admin.post(`/approvals/${created.body.id}/decision`, { decision: 'APPROVE' });
      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe('TARGET_TOO_POWERFUL');
      const row = await prisma.approvalRequest.findUniqueOrThrow({ where: { id: created.body.id } });
      expect(row).toMatchObject({ status: 'PENDING', decidedById: null });
      expect(row.executionError).toMatch(/more powerful/);
      // The requester cancels it; nobody else can.
      expect((await admin.post(`/approvals/${created.body.id}/cancel`)).status).toBe(403);
      expect((await inv.post(`/approvals/${created.body.id}/cancel`)).body.status).toBe('CANCELLED');
    });

    it('the request form options list only the own organization (also for requesters without users.read)', async () => {
      const warehouse = await as('warehouse@dhakatraders.test');
      expect((await warehouse.get('/users')).status).toBe(403);
      const res = await warehouse.get('/approvals/types/user.role.change/options').expect(200);
      expect(res.body.users.length).toBeGreaterThan(5);
      expect(res.body.users.every((u: { id: string; name: string; roleName: string }) => Object.keys(u).sort().join() === 'id,name,roleName')).toBe(true);
      expect(res.body.roles).toHaveLength(8);
      const ctgUser = await userId('viewer@ctgwholesale.test');
      expect(res.body.users.map((u: { id: string }) => u.id)).not.toContain(ctgUser);
      expect((await warehouse.get('/approvals/types/nope/options')).status).toBe(404);
    });

    it('invalid payloads are refused with field messages; other tenants get 404', async () => {
      const inv = await as('inventory@dhakatraders.test');
      const bad = await inv.post('/approvals', { type: 'user.role.change', payload: { userId: 'x' }, reason: 'Some reason here' });
      expect(bad.status).toBe(400);
      expect(bad.body.error.fields).toHaveProperty('payload.userId');
      const foreign = await inv.post('/approvals', {
        type: 'user.role.change',
        payload: { userId: await userId('viewer@ctgwholesale.test'), roleId: await roleId(dhaka, 'SALES_MANAGER') },
        reason: 'Cross-tenant attempt',
      });
      expect(foreign.status).toBe(400);
      expect((await inv.post('/approvals', { type: 'unknown.type', payload: {}, reason: 'Some reason here' })).status).toBe(400);

      const ctgAdmin = await as('admin@ctgwholesale.test');
      expect((await ctgAdmin.post(`/approvals/${requestId}/decision`, { decision: 'DENY' })).status).toBe(404);
      expect((await ctgAdmin.get('/approvals')).body.items.every((a: { id: string }) => a.id !== requestId)).toBe(true);
    });
  });

  describe('reports', () => {
    const today = new Date(Date.now() + 6 * 60 * 60 * 1000).toISOString().slice(0, 10);

    it('user activity report counts logins, failures and actions per user of the own organization', async () => {
      const finance = await as('finance@dhakatraders.test', 'Brand-new-pass-1');
      const res = await finance.get(`/reports/user-activity?from=${today}&to=${today}`).expect(200);
      expect(res.body).toHaveLength(8);
      const sales = res.body.find((r: { email: string }) => r.email === 'sales@dhakatraders.test');
      expect(sales.failedLogins).toBeGreaterThanOrEqual(1);
      const admin = res.body.find((r: { email: string }) => r.email === 'admin@dhakatraders.test');
      expect(admin.actions).toBeGreaterThan(0);
      expect((await finance.get('/reports/user-activity?from=2026-02-02&to=2026-02-01')).status).toBe(400);
      expect((await (await as('sales@dhakatraders.test')).get(`/reports/user-activity?from=${today}&to=${today}`)).status).toBe(403);
    });

    it('subscription usage report shows usage and plan history', async () => {
      const owner = await as('owner@ctgwholesale.test');
      const res = await owner.get('/reports/subscription-usage').expect(200);
      expect(res.body.planName).toBe('Starter');
      expect(res.body.rows.find((r: { resource: string }) => r.resource === 'users')).toMatchObject({ used: 3, limit: 3, percent: 100 });
      const actions = res.body.planChanges.map((c: { action: string }) => c.action);
      expect(actions).toEqual(expect.arrayContaining(['subscription.demo_payment', 'subscription.upgrade', 'subscription.downgrade.applied']));
    });
  });
});
