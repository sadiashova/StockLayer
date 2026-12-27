import type { INestApplication } from '@nestjs/common';
import type { PrismaClient } from '../src/generated/prisma/client.js';
import { DEMO_PASSWORD, seedDemo } from '../src/modules/platform/onboarding/seed-demo.js';
import { seedInventoryDemo } from '../src/modules/inventory/demo/seed-inventory-demo.js';
import { createTestApp, TestClient } from './support/app.js';
import { createTestPrisma, resetDatabase } from './support/db.js';

describe('Phase 5: dashboard summary (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaClient;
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
  });

  afterAll(async () => {
    await app.close();
    await prisma.$disconnect();
  });

  it('shows only the own organization numbers and recent activity for users with audit.read', async () => {
    const owner = await as('owner@ctgwholesale.test');
    const res = await owner.get('/dashboard').expect(200);
    expect(res.body.users).toEqual({ active: 3, invited: 0, deactivated: 0 });
    expect(res.body.usage.users).toEqual({ used: 3, limit: 10 });
    expect(res.body.pendingApprovals).toBe(0);
    expect(res.body.recentActivity[0]).toMatchObject({ action: 'auth.login', actor: { email: 'owner@ctgwholesale.test' } });
    expect(res.body.recentActivity.every((a: { actor: { email: string } | null }) => !a.actor || a.actor.email.endsWith('@ctgwholesale.test'))).toBe(true);
    expect(res.body.gettingStarted.find((s: { key: string }) => s.key === 'team').done).toBe(true);
  });

  it('hides recent activity from roles without audit.read', async () => {
    const sales = await as('sales@dhakatraders.test');
    const res = await sales.get('/dashboard').expect(200);
    expect(res.body.recentActivity).toBeNull();
    expect(res.body.users.active).toBe(8);
  });

  describe('date filter', () => {
    const DAY = 86_400_000;
    const dhaka = (at: number) => new Date(at + 6 * 3_600_000).toISOString().slice(0, 10);

    it('defaults to the last 30 days and follows the timezone of the organization', async () => {
      const owner = await as('owner@dhakatraders.test');
      const res = await owner.get('/dashboard').expect(200);
      expect(res.body.period).toEqual({ range: '30d', from: dhaka(Date.now() - 29 * DAY), to: dhaka(Date.now()), timezone: 'Asia/Dhaka' });
      await prisma.organizationSettings.updateMany({ where: { organization: { email: 'info@dhakatraders.test' } }, data: { timezone: 'UTC' } });
      const utc = await owner.get('/dashboard?range=today').expect(200);
      const today = new Date().toISOString().slice(0, 10);
      expect(utc.body.period).toEqual({ range: 'today', from: today, to: today, timezone: 'UTC' });
      await prisma.organizationSettings.updateMany({ where: { organization: { email: 'info@dhakatraders.test' } }, data: { timezone: 'Asia/Dhaka' } });
    });

    it('sales, profit and activity follow the period to the exact midnight; stock stays as of now', async () => {
      await seedInventoryDemo(prisma);
      const owner = await as('owner@dhakatraders.test');
      const org = await prisma.organization.findUniqueOrThrow({ where: { email: 'info@dhakatraders.test' } });
      const oil = await prisma.cogsEntry.findFirstOrThrow({ where: { organizationId: org.id, product: { sku: 'OIL-5L' } } });
      const rice = await prisma.cogsEntry.findFirstOrThrow({ where: { organizationId: org.id, product: { sku: 'RICE-25KG' } } });
      // Last millisecond of 10 March and first of 11 March 2026 in Dhaka (UTC+6).
      await prisma.cogsEntry.update({ where: { id: oil.id }, data: { createdAt: new Date('2026-03-10T17:59:59.999Z') } });
      await prisma.cogsEntry.update({ where: { id: rice.id }, data: { createdAt: new Date('2026-03-10T18:00:00.000Z') } });
      await prisma.salesOrder.update({ where: { id: rice.salesOrderId }, data: { createdAt: new Date('2026-03-10T18:00:00.000Z') } });

      const get = async (from: string, to: string) => (await owner.get(`/dashboard?range=custom&from=${from}&to=${to}`).expect(200)).body;
      const tenth = await get('2026-03-10', '2026-03-10');
      const eleventh = await get('2026-03-11', '2026-03-11');
      expect(tenth.widgets.finance).toEqual({ revenue: 8000, grossProfit: 1500, bucket: 'day', profit: [{ label: '10 Mar', value: 1500 }] });
      // The brief's example: 150 x 200 - FIFO cost 16,000.
      expect(eleventh.widgets.finance).toMatchObject({ revenue: 30_000, grossProfit: 14_000 });
      expect(eleventh.widgets.sales).toEqual({ orders: 1, value: 30_000 });
      expect(tenth.widgets.sales).toEqual({ orders: 0, value: 0 });
      expect((await get('2026-03-10', '2026-03-11')).widgets.finance).toMatchObject({ revenue: 38_000, grossProfit: 15_500 });
      expect((await get('2026-02-01', '2026-04-30')).widgets.finance).toMatchObject({
        bucket: 'month', profit: [{ label: 'Feb 2026', value: 0 }, { label: 'Mar 2026', value: 15_500 }, { label: 'Apr 2026', value: 0 }],
      });
      expect(tenth.recentActivity).toEqual([]);
      expect(tenth.activityCount).toBe(0);

      const now = (await owner.get('/dashboard?range=today').expect(200)).body;
      expect(now.activityCount).toBeGreaterThan(0);
      expect(tenth.widgets.inventory).toEqual(now.widgets.inventory);
      expect(tenth.widgets.inventory.stockValueByWarehouse[0].value).toBeGreaterThan(0);
      expect(tenth.widgets.procurement).toEqual(now.widgets.procurement);
      // Another organization sees none of it.
      const other = (await (await as('owner@ctgwholesale.test')).get('/dashboard?range=custom&from=2026-03-10&to=2026-03-11').expect(200)).body;
      expect(other.widgets.finance).toMatchObject({ revenue: 0, grossProfit: 0 });
      expect(other.widgets.sales.orders).toBe(0);
    });

    it('refuses a wrong or incomplete period with a message for the field', async () => {
      const owner = await as('owner@ctgwholesale.test');
      for (const [query, field] of [
        ['range=custom&to=2026-03-01', 'from'], ['range=custom&from=2026-03-01', 'to'], ['range=custom&from=2026-03-02&to=2026-03-01', 'to'],
        ['range=custom&from=2024-01-01&to=2026-01-01', 'to'], ['range=custom&from=2026-02-30&to=2026-03-01', 'from'], ['range=year', 'range'],
      ]) {
        const res = await owner.get(`/dashboard?${query}`);
        expect(res.status, query).toBe(400);
        expect(Object.keys(res.body.error.fields), query).toContain(field);
      }
    });
  });

  it('requires dashboard.read and a login', async () => {
    expect((await new TestClient(app).get('/dashboard')).status).toBe(401);
    expect((await (await as('superadmin@stocklayer.test')).get('/dashboard')).status).toBe(403);
  });
});
