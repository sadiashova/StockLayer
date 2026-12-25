import type { INestApplication } from '@nestjs/common';
import type { PrismaClient } from '../src/generated/prisma/client.js';
import { DEMO_PASSWORD, seedDemo } from '../src/modules/platform/onboarding/seed-demo.js';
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

  it('requires dashboard.read and a login', async () => {
    expect((await new TestClient(app).get('/dashboard')).status).toBe(401);
    expect((await (await as('superadmin@stocklayer.test')).get('/dashboard')).status).toBe(403);
  });
});
