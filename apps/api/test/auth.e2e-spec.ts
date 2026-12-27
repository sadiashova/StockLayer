import type { INestApplication } from '@nestjs/common';
import supertest from 'supertest';
import type { PrismaClient } from '../src/generated/prisma/client.js';
import { DEMO_PASSWORD, seedDemo } from '../src/modules/platform/onboarding/seed-demo.js';
import { API, createTestApp, readCookie, registerBody, TestClient } from './support/app.js';
import { createTestPrisma, resetDatabase } from './support/db.js';

describe('Phase 2: onboarding, login, logout, sessions (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaClient;

  beforeAll(async () => {
    prisma = createTestPrisma();
    await resetDatabase(prisma);
    await seedDemo(prisma);
    app = await createTestApp();
  });

  afterAll(async () => {
    await app.close();
    await prisma.$disconnect();
  });

  describe('registration (onboarding wizard)', () => {
    it('BB-01: creates organization, owner, settings, 8 roles and a 14-day Growth trial', async () => {
      const client = new TestClient(app);
      const res = await client.post('/auth/register', registerBody());
      expect(res.status).toBe(201);
      expect(res.body.organization.name).toBe('Test Org Ltd');
      expect(res.body.role.key).toBe('OWNER');
      expect(res.body.subscription).toMatchObject({ status: 'TRIALING', planCode: 'GROWTH', readOnly: false });
      expect(res.body.subscription.trialDaysLeft).toBe(14);

      const sessionCookie = (res.headers['set-cookie'] as unknown as string[]).find((c) => c.startsWith('sl_session='));
      expect(sessionCookie).toMatch(/HttpOnly/i);
      expect(sessionCookie).toMatch(/SameSite=Lax/i);

      const org = await prisma.organization.findUniqueOrThrow({
        where: { email: 'contact@testorg.test' },
        include: { settings: true, roles: true, users: true },
      });
      expect(org.roles).toHaveLength(8);
      expect(org.users).toHaveLength(1);
      expect(org.users[0].passwordHash).toMatch(/^\$argon2id\$/);
      expect(org.settings).toMatchObject({ currency: 'BDT', timezone: 'Asia/Dhaka', dateFormat: 'DD/MM/YYYY', taxEnabled: true });
      expect(Number(org.settings!.taxRatePercent)).toBe(15);

      // The new owner is logged in right away.
      const me = await client.get('/auth/me').expect(200);
      expect(me.body.user.email).toBe('owner@testorg.test');
      expect(me.body.permissions).toContain('subscription.manage');

      const audit = await prisma.auditLog.findFirst({ where: { action: 'organization.register', organizationId: org.id } });
      expect(audit?.outcome).toBe('SUCCESS');
    });

    it('BB-02: rejects a duplicate organization email with a helpful message', async () => {
      const res = await new TestClient(app).post(
        '/auth/register',
        registerBody({ orgEmail: 'info@dhakatraders.test', ownerEmail: 'someone-new@x.test' }),
      );
      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe('ORG_EMAIL_TAKEN');
      expect(res.body.error.message).toMatch(/already registered/);
      expect(res.body.error.fields['organization.email']).toBeDefined();
      expect(await prisma.user.findUnique({ where: { email: 'someone-new@x.test' } })).toBeNull();
    });

    it('treats the organization email case-insensitively (Info@... is the same email)', async () => {
      const res = await new TestClient(app).post(
        '/auth/register',
        registerBody({ orgEmail: 'INFO@DhakaTraders.test', ownerEmail: 'other@x.test' }),
      );
      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe('ORG_EMAIL_TAKEN');
    });

    it('rejects an owner email that already has an account', async () => {
      const res = await new TestClient(app).post(
        '/auth/register',
        registerBody({ orgEmail: 'new-org@x.test', ownerEmail: 'owner@dhakatraders.test' }),
      );
      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe('USER_EMAIL_TAKEN');
    });

    it('returns field-level messages for invalid input and creates nothing', async () => {
      const orgsBefore = await prisma.organization.count();
      const body = registerBody({ orgEmail: 'not-an-email', ownerEmail: 'v@x.test', password: 'short' });
      const res = await new TestClient(app).post('/auth/register', body);
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_FAILED');
      expect(res.body.error.fields['organization.email']).toMatch(/valid email/);
      expect(res.body.error.fields['owner.password']).toMatch(/at least 10/);
      expect(await prisma.organization.count()).toBe(orgsBefore);
    });

    it('ignores extra fields such as isSuperAdmin or organizationId', async () => {
      const body = { ...registerBody({ orgEmail: 'sneaky@x.test', ownerEmail: 'sneaky-owner@x.test' }), isSuperAdmin: true };
      (body.owner as Record<string, unknown>).isSuperAdmin = true;
      const res = await new TestClient(app).post('/auth/register', body);
      expect(res.status).toBe(201);
      const user = await prisma.user.findUniqueOrThrow({ where: { email: 'sneaky-owner@x.test' } });
      expect(user.isSuperAdmin).toBe(false);
    });

    it('refuses a write request without the CSRF token', async () => {
      const res = await request(app).post(`${API}/auth/register`).send(registerBody({ orgEmail: 'csrf@x.test' }));
      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe('CSRF_INVALID');
    });
  });

  describe('login and logout', () => {
    it('BB-03: wrong password and unknown email give the same answer', async () => {
      const a = await new TestClient(app).post('/auth/login', { email: 'admin@dhakatraders.test', password: 'Wrong-pass-1' });
      const b = await new TestClient(app).post('/auth/login', { email: 'nobody@nowhere.test', password: 'Wrong-pass-1' });
      expect(a.status).toBe(401);
      expect(b.status).toBe(401);
      expect(a.body.error).toEqual(b.body.error);
      expect(a.body.error.message).toBe('Incorrect email or password.');
      expect(readCookie(a.headers['set-cookie'], 'sl_session')).toBeUndefined();
    });

    it('logs in, returns the user context, and logs out (session revoked server-side)', async () => {
      const client = new TestClient(app);
      const res = await client.login('admin@dhakatraders.test', DEMO_PASSWORD);
      expect(res.body.role.key).toBe('ORG_ADMIN');
      expect(res.body.permissions).not.toContain('subscription.manage');
      const token = readCookie(res.headers['set-cookie'], 'sl_session')!;

      await client.get('/auth/me').expect(200);
      expect((await client.post('/auth/logout')).status).toBe(204);
      await client.get('/auth/me').expect(401);

      // Re-using the old cookie after logout does not work either.
      const replay = await new TestClient(app).agent.get(`${API}/auth/me`).set('Cookie', `sl_session=${token}`);
      expect(replay.status).toBe(401);
    });

    it('records successful and failed attempts for monitoring', async () => {
      const ok = await prisma.loginAttempt.count({ where: { email: 'admin@dhakatraders.test', success: true } });
      const failed = await prisma.loginAttempt.count({ where: { email: 'admin@dhakatraders.test', success: false } });
      expect(ok).toBeGreaterThanOrEqual(1);
      expect(failed).toBeGreaterThanOrEqual(1);
      const audit = await prisma.auditLog.count({ where: { action: 'auth.login', outcome: 'FAILURE' } });
      expect(audit).toBeGreaterThanOrEqual(2);
    });

    it('blocks the 6th attempt after 5 failures in 15 minutes, even with the right password', async () => {
      const email = 'sales@dhakatraders.test';
      for (let i = 0; i < 5; i++) {
        const r = await new TestClient(app).post('/auth/login', { email, password: `Wrong-${i}-pass` });
        expect(r.status).toBe(401);
      }
      const blocked = await new TestClient(app).post('/auth/login', { email, password: DEMO_PASSWORD });
      expect(blocked.status).toBe(429);
      expect(blocked.body.error.code).toBe('TOO_MANY_ATTEMPTS');

      // Same answer for an email that does not exist (no account enumeration through the limit).
      for (let i = 0; i < 5; i++) await new TestClient(app).post('/auth/login', { email: 'ghost@x.test', password: 'Wrong-pass-1' });
      const ghost = await new TestClient(app).post('/auth/login', { email: 'ghost@x.test', password: 'Wrong-pass-1' });
      expect(ghost.status).toBe(429);
      expect(ghost.body.error).toEqual(blocked.body.error);
    });
  });

  describe('status checked on every request (rule 8)', () => {
    it('a deactivated user is blocked immediately, even with an open session', async () => {
      const client = new TestClient(app);
      await client.login('warehouse@dhakatraders.test', DEMO_PASSWORD);
      await client.get('/auth/me').expect(200);

      await prisma.user.update({ where: { email: 'warehouse@dhakatraders.test' }, data: { status: 'DEACTIVATED' } });
      const res = await client.get('/auth/me');
      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe('ACCOUNT_DEACTIVATED');

      const again = await new TestClient(app).post('/auth/login', { email: 'warehouse@dhakatraders.test', password: DEMO_PASSWORD });
      expect(again.status).toBe(403);
      expect(again.body.error.code).toBe('ACCOUNT_DEACTIVATED');
    });

    it('a suspended organization blocks all its users immediately, with a clear message', async () => {
      const client = new TestClient(app);
      await client.login('owner@ctgwholesale.test', DEMO_PASSWORD);
      await client.get('/auth/me').expect(200);

      await prisma.organization.update({ where: { email: 'info@ctgwholesale.test' }, data: { status: 'SUSPENDED' } });
      const res = await client.get('/auth/me');
      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe('ORG_SUSPENDED');
      expect(res.body.error.message).toMatch(/suspended/);

      const login = await new TestClient(app).post('/auth/login', { email: 'viewer@ctgwholesale.test', password: DEMO_PASSWORD });
      expect(login.status).toBe(403);
      expect(login.body.error.code).toBe('ORG_SUSPENDED');

      // Reactivation restores access without a new login.
      await prisma.organization.update({ where: { email: 'info@ctgwholesale.test' }, data: { status: 'ACTIVE' } });
      await client.get('/auth/me').expect(200);
    });

    it('an expired session is refused', async () => {
      const client = new TestClient(app);
      await client.login('finance@dhakatraders.test', DEMO_PASSWORD);
      await prisma.session.updateMany({
        where: { user: { email: 'finance@dhakatraders.test' } },
        data: { expiresAt: new Date(Date.now() - 1000) },
      });
      await client.get('/auth/me').expect(401);
    });
  });
});

/** Plain supertest without cookies or CSRF token, for the "no CSRF token" case. */
function request(app: INestApplication) {
  return supertest(app.getHttpServer());
}
