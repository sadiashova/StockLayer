import { ALL_PERMISSIONS } from '@stocklayer/shared';
import type { PrismaClient } from '../src/generated/prisma/client.js';
import { verifyPassword } from '../src/core/auth/password.js';
import { DEMO_PASSWORD, seedDemo } from '../src/modules/platform/onboarding/seed-demo.js';
import { seedInventoryDemo } from '../src/modules/inventory/demo/seed-inventory-demo.js';
import { createTestPrisma, resetDatabase } from './support/db.js';

describe('Phase 1: migration + demo seed (test database)', () => {
  let prisma: PrismaClient;

  beforeAll(async () => {
    prisma = createTestPrisma();
    await resetDatabase(prisma);
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('creates plans, permissions, three organizations, all roles and demo users', async () => {
    const summary = await seedDemo(prisma);
    expect(summary.createdOrganizations).toEqual(['Dhaka Traders Ltd', 'Chattogram Wholesale', 'Rajshahi Mini Mart']);
    expect(summary.superAdminCreated).toBe(true);

    expect(await prisma.plan.count()).toBe(3);
    expect(await prisma.permission.count()).toBe(ALL_PERMISSIONS.length);
    expect(await prisma.organization.count()).toBe(3);
    expect(await prisma.role.count()).toBe(24); // 8 roles x 3 organizations
    expect(await prisma.user.count({ where: { isSuperAdmin: true, organizationId: null } })).toBe(1);
    expect(await prisma.user.count({ where: { organizationId: { not: null } } })).toBe(14);
  });

  it('stores Argon2 hashes, never the plain demo password', async () => {
    const users = await prisma.user.findMany({ select: { passwordHash: true } });
    for (const u of users) {
      expect(u.passwordHash).toMatch(/^\$argon2id\$/);
      expect(u.passwordHash).not.toContain(DEMO_PASSWORD);
    }
    expect(await verifyPassword(users[0].passwordHash, DEMO_PASSWORD)).toBe(true);
    expect(await verifyPassword(users[0].passwordHash, 'wrong-password')).toBe(false);
  });

  it('gives each organization exactly one Owner and the right subscription', async () => {
    const orgs = await prisma.organization.findMany({
      include: { subscription: { include: { plan: true } }, users: { include: { role: true } } },
      orderBy: { name: 'asc' },
    });
    for (const org of orgs) {
      expect(org.users.filter((u) => u.role?.key === 'OWNER')).toHaveLength(1);
      expect(org.subscription?.plan.code).toBe(org.name === 'Rajshahi Mini Mart' ? 'STARTER' : 'GROWTH');
      // every user's role belongs to the user's own organization
      for (const u of org.users) expect(u.role?.organizationId).toBe(org.id);
    }
    const ctg = orgs.find((o) => o.name === 'Chattogram Wholesale')!;
    expect(ctg.subscription?.status).toBe('TRIALING');
    const dhaka = orgs.find((o) => o.name === 'Dhaka Traders Ltd')!;
    expect(dhaka.subscription?.status).toBe('ACTIVE');
    const rajshahi = orgs.find((o) => o.name === 'Rajshahi Mini Mart')!;
    expect(rajshahi.subscription?.status).toBe('ACTIVE');
    expect(rajshahi.users).toHaveLength(rajshahi.subscription!.plan.maxUsers); // all seats used (BB-09 demo)
  });

  it('is idempotent: a second run creates nothing new', async () => {
    const summary = await seedDemo(prisma);
    expect(summary.createdOrganizations).toEqual([]);
    expect(summary.superAdminCreated).toBe(false);
    expect(await prisma.organization.count()).toBe(3);
    expect(await prisma.user.count()).toBe(15);
  });

  it('rejects a second organization with the same email (database unique constraint)', async () => {
    await expect(
      prisma.organization.create({
        data: { name: 'Copy', email: 'info@dhakatraders.test', businessType: 'OTHER' },
      }),
    ).rejects.toMatchObject({ code: 'P2002' });
  });

  it('inventory demo (Dhaka): the brief FIFO/WAC example, consistent stock, and safe to run twice', async () => {
    const first = await seedInventoryDemo(prisma);
    expect(first).toEqual({ created: true, riceFifoCogs: 16000, riceWacCogs: 16500, riceAverageCost: 110 });
    const dhaka = await prisma.organization.findUniqueOrThrow({ where: { email: 'info@dhakatraders.test' } });
    const counts = async () => ({
      products: await prisma.product.count(),
      layers: await prisma.costLayer.count(),
      movements: await prisma.stockMovement.count(),
      orders: await prisma.salesOrder.count(),
      units: await prisma.productUnit.count(),
      rules: await prisma.reorderRule.count(),
      payments: await prisma.supplierPayment.count(),
    });
    const before = await counts();
    expect(before).toMatchObject({ products: 5, units: 1, rules: 1, payments: 1 });
    expect(await prisma.purchaseOrder.count({ where: { organizationId: dhaka.id, status: 'PARTIAL' } })).toBe(1);
    expect(await prisma.stockTransfer.count({ where: { status: 'PENDING_APPROVAL' } })).toBe(1);
    expect(await prisma.stockReconciliation.count({ where: { status: 'PENDING_APPROVAL' } })).toBe(1);

    const second = await seedInventoryDemo(prisma);
    expect(second).toEqual({ created: false, riceFifoCogs: 16000, riceWacCogs: 16500, riceAverageCost: 110 });
    expect(await counts()).toEqual(before);

    // Cost layers cover exactly the sellable stock (AVAILABLE + RESERVED) everywhere.
    const balances = await prisma.stockBalance.groupBy({ by: ['productId', 'warehouseId'], where: { quality: { in: ['AVAILABLE', 'RESERVED'] } }, _sum: { quantity: true } });
    for (const b of balances) {
      const layers = await prisma.costLayer.aggregate({ where: { productId: b.productId, warehouseId: b.warehouseId }, _sum: { remainingQty: true } });
      expect(Number(layers._sum.remainingQty ?? 0)).toBe(Number(b._sum.quantity ?? 0));
    }
    // Other organizations get no inventory demo data.
    expect(await prisma.product.count({ where: { organizationId: { not: dhaka.id } } })).toBe(0);
  });
});
