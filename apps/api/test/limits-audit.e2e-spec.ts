import type { INestApplication } from '@nestjs/common';
import type { PrismaClient } from '../src/generated/prisma/client.js';
import { AuditService } from '../src/core/audit/audit.service.js';
import { RequestContext } from '../src/core/context/request-context.js';
import { PlanLimitService } from '../src/core/limits/plan-limit.service.js';
import { DEMO_PASSWORD, seedDemo } from '../src/modules/platform/onboarding/seed-demo.js';
import { createTestApp, TestClient } from './support/app.js';
import { createTestPrisma, resetDatabase } from './support/db.js';
import { authContext } from './support/unit.js';

// Integration: the stand-in table "LimitTestItem" used before Member 2's module existed
// is gone. These tests now use the real Warehouse and Product tables and the real
// counters that WarehousesService and ProductsService register at start-up.
let seq = 0;

describe('Phase 4: plan limits and audit log (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaClient;
  let limits: PlanLimitService;
  let rajshahi: string;
  let dhaka: string;

  const asOrg = <T>(organizationId: string, fn: () => Promise<T>) =>
    RequestContext.run({ requestId: 'limits-test', ip: null, userAgent: null, auth: authContext({ organizationId, userId: undefined as never }) }, fn);
  const countItems = (organizationId: string, kind: 'warehouses' | 'products') =>
    kind === 'warehouses'
      ? prisma.warehouse.count({ where: { organizationId, isActive: true } })
      : prisma.product.count({ where: { organizationId, status: { not: 'DISCONTINUED' } } });
  const insertItem = (tx: Parameters<Parameters<PlanLimitService['createWithinLimit']>[1]>[0], kind: 'warehouses' | 'products') => {
    const organizationId = RequestContext.auth()!.organizationId!;
    const n = ++seq;
    return kind === 'warehouses'
      ? tx.warehouse.create({ data: { organizationId, name: `Limit test ${n}`, code: `LT${n}` } })
      : tx.product.create({ data: { organizationId, name: `Limit test ${n}`, sku: `LT-${n}` } });
  };
  const createItem = (kind: 'warehouses' | 'products') =>
    limits.createWithinLimit(kind, async (tx) => {
      await insertItem(tx, kind);
      return 'created';
    });

  beforeAll(async () => {
    prisma = createTestPrisma();
    await resetDatabase(prisma);
    await seedDemo(prisma);
    app = await createTestApp();
    limits = app.get(PlanLimitService);
    rajshahi = (await prisma.organization.findUniqueOrThrow({ where: { email: 'info@rajshahimart.test' } })).id;
    dhaka = (await prisma.organization.findUniqueOrThrow({ where: { email: 'info@dhakatraders.test' } })).id;
  });

  afterAll(async () => {
    await app.close();
    await prisma.$disconnect();
  });

  describe('plan limits', () => {
    it('BB-09: adding a 4th user on the Starter plan (3 users) is refused with a clear message', async () => {
      const owner = new TestClient(app);
      await owner.login('owner@rajshahimart.test', DEMO_PASSWORD);
      const role = await prisma.role.findUniqueOrThrow({ where: { organizationId_key: { organizationId: rajshahi, key: 'SALES_MANAGER' } } });
      const res = await owner.post('/users', { mode: 'invite', name: 'Fourth Person', email: 'fourth@rajshahimart.test', roleId: role.id });
      expect(res.status).toBe(403);
      expect(res.body.error).toMatchObject({
        code: 'PLAN_LIMIT_REACHED',
        message: 'Your Starter plan allows 3 users and you have 3. Upgrade your plan to add more users.',
      });
      expect(await prisma.user.findUnique({ where: { email: 'fourth@rajshahimart.test' } })).toBeNull();
      const audit = await prisma.auditLog.findFirst({ where: { organizationId: rajshahi, action: 'user.create', outcome: 'FAILURE' } });
      expect(audit?.errorMessage).toMatch(/PLAN_LIMIT_REACHED/);
    });

    it('a deactivated user frees a seat; reactivating needs a free seat again', async () => {
      const owner = new TestClient(app);
      await owner.login('owner@rajshahimart.test', DEMO_PASSWORD);
      const sales = await prisma.user.findUniqueOrThrow({ where: { email: 'sales@rajshahimart.test' } });
      expect((await owner.patch(`/users/${sales.id}/status`, { status: 'DEACTIVATED' })).status).toBe(200);
      const role = await prisma.role.findUniqueOrThrow({ where: { organizationId_key: { organizationId: rajshahi, key: 'SALES_MANAGER' } } });
      const added = await owner.post('/users', { mode: 'invite', name: 'New Seller', email: 'seller2@rajshahimart.test', roleId: role.id });
      expect(added.status).toBe(201);
      const back = await owner.patch(`/users/${sales.id}/status`, { status: 'ACTIVE' });
      expect(back.status).toBe(403);
      expect(back.body.error.code).toBe('PLAN_LIMIT_REACHED');
    });

    it('GET /subscription shows usage against the limits and the plans to compare', async () => {
      const owner = new TestClient(app);
      await owner.login('owner@rajshahimart.test', DEMO_PASSWORD);
      const res = await owner.get('/subscription').expect(200);
      expect(res.body.subscription).toMatchObject({ planCode: 'STARTER', effectiveStatus: 'ACTIVE' });
      expect(res.body.usage.users).toEqual({ used: 3, limit: 3 });
      expect(res.body.usage.warehouses).toEqual({ used: 0, limit: 2 });
      expect(res.body.plans.map((p: { code: string }) => p.code)).toEqual(['STARTER', 'GROWTH', 'BUSINESS']);
    });

    it('10 parallel creates with 2 free warehouse places: exactly 2 succeed (no race past the limit)', async () => {
      const results = await asOrg(rajshahi, () => Promise.allSettled(Array.from({ length: 10 }, () => createItem('warehouses'))));
      const ok = results.filter((r) => r.status === 'fulfilled').length;
      const refused = results.filter((r) => r.status === 'rejected' && (r.reason as { code?: string }).code === 'PLAN_LIMIT_REACHED').length;
      const other = results.filter((r) => r.status === 'rejected' && (r.reason as { code?: string }).code !== 'PLAN_LIMIT_REACHED');
      expect(other.map((r) => String((r as PromiseRejectedResult).reason))).toEqual([]);
      expect(ok).toBe(2);
      expect(refused).toBe(8);
      expect(await countItems(rajshahi, 'warehouses')).toBe(2);
    });

    it('BB-09 over HTTP: a 3rd warehouse on the Starter plan is refused with a clear message', async () => {
      const owner = new TestClient(app);
      await owner.login('owner@rajshahimart.test', DEMO_PASSWORD);
      const res = await owner.post('/inventory/warehouses', { name: 'Third store', code: 'THIRD' });
      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe('PLAN_LIMIT_REACHED');
      expect(res.body.error.message).toMatch(/Starter plan allows 2 warehouses/);
      expect(await countItems(rajshahi, 'warehouses')).toBe(2);
      const usage = await owner.get('/subscription').expect(200);
      expect(usage.body.usage.warehouses).toEqual({ used: 2, limit: 2 });
    });

    it('limits are per organization: Dhaka (Growth, 5 warehouses) is not affected by Rajshahi', async () => {
      const results = await asOrg(dhaka, () => Promise.allSettled(Array.from({ length: 7 }, () => createItem('warehouses'))));
      expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(5);
      expect(await countItems(dhaka, 'warehouses')).toBe(5);
      expect(await countItems(rajshahi, 'warehouses')).toBe(2);
    });

    it('downgrade below usage: data is kept, but nothing more can be created', async () => {
      const starter = await prisma.plan.findUniqueOrThrow({ where: { code: 'STARTER' } });
      await prisma.subscription.update({ where: { organizationId: dhaka }, data: { planId: starter.id } });
      const err = await asOrg(dhaka, () => createItem('warehouses')).catch((e: { code: string; message: string }) => e);
      expect(err).toMatchObject({ code: 'PLAN_LIMIT_REACHED' });
      expect((err as { message: string }).message).toMatch(/already have 5\. Your existing warehouses are kept/);
      expect(await countItems(dhaka, 'warehouses')).toBe(5);
      const growth = await prisma.plan.findUniqueOrThrow({ where: { code: 'GROWTH' } });
      await prisma.subscription.update({ where: { organizationId: dhaka }, data: { planId: growth.id } });
    });

    it('a resource without a registered counter is a programming error, not a silent pass', async () => {
      const fresh = new PlanLimitService(undefined as never, undefined as never);
      await expect(asOrg(dhaka, () => fresh.assertWithinLimit({} as never, 'products'))).rejects.toThrow(/No usage counter registered/);
      expect(() => limits.registerCounter('users', async () => 0)).toThrow(/already registered/);
    });
  });

  describe('audit log', () => {
    it('a failed action is still logged when its transaction rolls back', async () => {
      const audit = app.get(AuditService);
      const before = await countItems(rajshahi, 'products');
      const attempt = asOrg(rajshahi, () =>
        audit.track({ action: 'test.rollback', entityType: 'Product' }, () =>
          limits.createWithinLimit('products', async (tx) => {
            await insertItem(tx, 'products');
            throw new Error('simulated failure after the write');
          }),
        ),
      );
      await expect(attempt).rejects.toThrow('simulated failure');
      expect(await countItems(rajshahi, 'products')).toBe(before); // the insert was rolled back
      const row = await prisma.auditLog.findFirst({ where: { action: 'test.rollback' } });
      expect(row).toMatchObject({ outcome: 'FAILURE', organizationId: rajshahi }); // but the audit row survived
    });

    it('GET /audit-logs lists only the own organization, newest first, with actor details', async () => {
      const owner = new TestClient(app);
      await owner.login('owner@rajshahimart.test', DEMO_PASSWORD);
      const res = await owner.get('/audit-logs?pageSize=100').expect(200);
      expect(res.body.total).toBeGreaterThan(3);
      const orgIds = await prisma.auditLog.findMany({ where: { id: { in: res.body.items.map((i: { id: string }) => i.id) } }, select: { organizationId: true } });
      expect(new Set(orgIds.map((o) => o.organizationId))).toEqual(new Set([rajshahi]));
      const times = res.body.items.map((i: { createdAt: string }) => i.createdAt);
      expect(times).toEqual([...times].sort((a: string, b: string) => b.localeCompare(a)));
      const login = res.body.items.find((i: { action: string }) => i.action === 'auth.login');
      expect(login.actor).toMatchObject({ email: 'owner@rajshahimart.test' });
    });

    it('filters by action prefix, outcome and date range, and validates dates', async () => {
      const owner = new TestClient(app);
      await owner.login('owner@rajshahimart.test', DEMO_PASSWORD);
      const failures = await owner.get('/audit-logs?outcome=FAILURE').expect(200);
      expect(failures.body.items.every((i: { outcome: string }) => i.outcome === 'FAILURE')).toBe(true);
      const users = await owner.get('/audit-logs?action=user.').expect(200);
      expect(users.body.items.length).toBeGreaterThan(0);
      expect(users.body.items.every((i: { action: string }) => i.action.startsWith('user.'))).toBe(true);
      const old = await owner.get('/audit-logs?from=2000-01-01&to=2000-01-31').expect(200);
      expect(old.body.total).toBe(0);
      const bad = await owner.get('/audit-logs?from=2026-02-01&to=2026-01-01');
      expect(bad.status).toBe(400);
      expect(bad.body.error.fields.to).toMatch(/on or after/);
    });

    it('users without audit.read cannot see the audit log', async () => {
      const sales = new TestClient(app);
      await sales.login('sales@dhakatraders.test', DEMO_PASSWORD);
      expect((await sales.get('/audit-logs')).status).toBe(403);
    });
  });
});
