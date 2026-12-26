// Part A of the remaining work: emails in both modes, request limits, large adjustments, CSV export.
// No real email: console mode, or a fake transport.
import type { INestApplication } from '@nestjs/common';
import { MailerService, type MailTransport } from '../src/core/mail/mailer.service.js';
import { PUBLIC_LIMITS } from '../src/core/rate-limit/public-rate-limit.guard.js';
import type { PrismaClient } from '../src/generated/prisma/client.js';
import { DEMO_PASSWORD, seedDemo } from '../src/modules/platform/onboarding/seed-demo.js';
import { API, createTestApp, registerBody, TestClient } from './support/app.js';
import { createTestPrisma, resetDatabase } from './support/db.js';

const DHAKA = 'dhakatraders.test';

describe.each(['console', 'smtp'] as const)('Account emails work in %s mode', (mode) => {
  let app: INestApplication;
  let prisma: PrismaClient;
  const sendMail = vi.fn<MailTransport['sendMail']>().mockResolvedValue({});

  /** The token of the last mail to this address, read from where the mail really went. */
  const tokenFor = async (email: string) => {
    const mailer = app.get(MailerService);
    await mailer.idle();
    const text = mode === 'smtp' ? sendMail.mock.calls.findLast(([m]) => m.to === email)![0].text : mailer.lastTo(email)!.text;
    return new URL(text.match(/https?:\/\/\S+/)![0]).searchParams.get('token')!;
  };

  beforeAll(async () => {
    prisma = createTestPrisma();
    await resetDatabase(prisma);
    await seedDemo(prisma);
    app = await createTestApp(mode === 'smtp' ? { mailTransport: { sendMail } } : {});
  });
  afterAll(async () => {
    await app.close();
    await prisma.$disconnect();
  });

  it('uses the expected mode', () => {
    expect(app.get(MailerService).mode).toBe(mode);
  });

  it('email verification', async () => {
    const c = new TestClient(app);
    expect((await c.post('/auth/register', registerBody())).status).toBe(201);
    const token = await tokenFor('owner@testorg.test');
    expect((await new TestClient(app).post('/auth/verify-email/confirm', { token })).status).toBe(204);
    expect((await c.get('/auth/me')).body.user.emailVerified).toBe(true);
    expect((await new TestClient(app).post('/auth/verify-email/confirm', { token })).status).toBe(400); // works once
  });

  it('password reset', async () => {
    const email = `sales@${DHAKA}`;
    expect((await new TestClient(app).post('/auth/password-reset/request', { email })).status).toBe(204);
    const token = await tokenFor(email);
    expect((await new TestClient(app).post('/auth/password-reset/confirm', { token, password: 'New-strong-pass-1' })).status).toBe(204);
    await new TestClient(app).login(email, 'New-strong-pass-1');
  });

  it('invitation', async () => {
    const admin = new TestClient(app);
    await admin.login(`admin@${DHAKA}`, DEMO_PASSWORD);
    const role = await prisma.role.findFirstOrThrow({ where: { key: 'VIEWER_AUDITOR', organization: { email: `info@${DHAKA}` } } });
    const email = `new-viewer@${DHAKA}`;
    expect((await admin.post('/users', { mode: 'invite', name: 'New Viewer', email, roleId: role.id })).status).toBe(201);
    const accepted = await new TestClient(app).post('/auth/accept-invite', { token: await tokenFor(email), password: 'Viewer-pass-123' });
    expect(accepted.status).toBe(200);
    expect(accepted.body).toMatchObject({ user: { email, emailVerified: true }, role: { key: 'VIEWER_AUDITOR' } });
  });
});

describe('Request limits, large adjustments and CSV export', () => {
  let app: INestApplication;
  let prisma: PrismaClient;
  const as: Record<string, TestClient> = {};
  let productId: string;
  let warehouseId: string;

  const available = async () =>
    Number((await prisma.stockBalance.findFirst({ where: { productId, warehouseId, quality: 'AVAILABLE' } }))?.quantity ?? 0);

  beforeAll(async () => {
    prisma = createTestPrisma();
    await resetDatabase(prisma);
    await seedDemo(prisma);
    app = await createTestApp();
    for (const [key, email] of [['inventory', `inventory@${DHAKA}`], ['warehouse', `warehouse@${DHAKA}`], ['admin', `admin@${DHAKA}`], ['sales', `sales@${DHAKA}`], ['auditor', `auditor@${DHAKA}`], ['ctg', 'owner@ctgwholesale.test']] as const) {
      as[key] = new TestClient(app);
      await as[key].login(email, DEMO_PASSWORD);
    }
    warehouseId = (await as.inventory!.post('/inventory/warehouses', { name: 'Main', code: 'MAIN' })).body.id;
    productId = (await as.inventory!.post('/inventory/products', { sku: 'EVIL-1', name: '=HYPERLINK("http://evil.test")' })).body.id;
  });
  afterAll(async () => {
    await app.close();
    await prisma.$disconnect();
  });

  describe('large adjustments', () => {
    const adjust = (client: TestClient, quantityChange: number, extra: object = {}) =>
      client.post('/inventory/stock/adjust', { productId, warehouseId, quantityChange, ...extra });
    let requestId: string;

    it('exactly on the limit is applied at once', async () => {
      const res = await adjust(as.inventory!, 100, { unitCost: 10 });
      expect(res.status).toBe(200);
      expect(res.body.status).toBe('APPLIED');
      expect(await available()).toBe(100);
    });

    it('above the limit needs a reason', async () => {
      const res = await adjust(as.inventory!, 101);
      expect(res.status).toBe(400);
      expect(res.body.error.fields.note).toMatch(/another person/);
    });

    it('above the unit limit becomes a request and changes no stock', async () => {
      const res = await adjust(as.inventory!, 101, { note: 'Found in the back room' });
      expect(res.status).toBe(202);
      expect(res.body.status).toBe('PENDING_APPROVAL');
      requestId = res.body.approvalId;
      expect(await available()).toBe(100);
    });

    it('above the value limit too, also when a low cost is typed for a costly product', async () => {
      const byValue = await adjust(as.inventory!, 10, { unitCost: 6000, note: 'Ten machines found' });
      expect(byValue.status).toBe(202);
      expect(await available()).toBe(100);
    });

    it('the requester cannot approve it, and a role without the permission cannot either', async () => {
      const own = await as.inventory!.post(`/approvals/${requestId}/decision`, { decision: 'APPROVE' });
      expect(own.status).toBe(403);
      expect(own.body.error.code).toBe('SELF_APPROVAL');
      expect((await as.warehouse!.post(`/approvals/${requestId}/decision`, { decision: 'APPROVE' })).status).toBe(403);
      expect((await as.ctg!.post(`/approvals/${requestId}/decision`, { decision: 'APPROVE' })).status).toBe(404);
      expect(await available()).toBe(100);
    });

    it('two approvers at the same time: the stock changes once', async () => {
      const owner = new TestClient(app);
      await owner.login(`owner@${DHAKA}`, DEMO_PASSWORD);
      const results = await Promise.all([as.admin!, owner].map((c) => c.post(`/approvals/${requestId}/decision`, { decision: 'APPROVE' })));
      expect(results.map((r) => r.status).sort((a, b) => a - b)).toEqual([200, 409]);
      expect(await available()).toBe(201);
    });

    it('a denied request changes nothing', async () => {
      const res = await adjust(as.inventory!, -150, { note: 'Water damage' });
      expect(res.status).toBe(202);
      expect((await as.admin!.post(`/approvals/${res.body.approvalId}/decision`, { decision: 'DENY' })).body.status).toBe('DENIED');
      expect(await available()).toBe(201);
    });

    it('stock that is gone at approval time: refused, and the request stays open with the reason', async () => {
      const res = await adjust(as.inventory!, -150, { note: 'Water damage' });
      expect((await adjust(as.warehouse!, -90)).status).toBe(200);
      const decision = await as.admin!.post(`/approvals/${res.body.approvalId}/decision`, { decision: 'APPROVE' });
      expect(decision.status).toBe(409);
      const after = (await as.admin!.get(`/approvals?status=PENDING`)).body.items.find((a: { id: string }) => a.id === res.body.approvalId);
      expect(after.executionError).toMatch(/Not enough/);
      expect(await available()).toBe(111);
    });

    it('the general approvals endpoint cannot be used to get around the permission', async () => {
      const res = await as.sales!.post('/approvals', { type: 'stock.adjust.large', payload: { productId, warehouseId, quantityChange: 500 }, reason: 'Please add stock' });
      expect(res.status).toBe(403);
    });
  });

  describe('CSV export', () => {
    it('has the time, the filters and safe cells', async () => {
      const res = await as.inventory!.get(`/inventory/stock/balances/export?warehouseId=${warehouseId}`).expect(200);
      expect(res.headers['content-type']).toContain('text/csv');
      expect(res.headers['content-disposition']).toMatch(/^attachment; filename="stocklayer-stock-balances-\d{4}-\d\d-\d\d\.csv"$/);
      expect(res.text).toMatch(/Generated at \(Asia\/Dhaka\),\d{4}-\d\d-\d\d \d\d:\d\d:\d\d/);
      expect(res.text).toContain('Filter: Warehouse,Main');
      expect(res.text).toContain(`EVIL-1,"'=HYPERLINK(""http://evil.test"")",Main,AVAILABLE,111,`);
      expect(await prisma.auditLog.count({ where: { action: 'report.export', entityId: 'stock-balances' } })).toBe(1);
    });

    it('all other exports answer with the table of the same report', async () => {
      const paths = ['/audit-logs/export?action=stock.', '/reports/user-activity/export?from=2026-01-01&to=2026-12-31', '/reports/subscription-usage/export', '/finance/valuation/export', '/finance/profit/export?from=2026-01-01&to=2026-12-31'];
      const [audit, activity, usage, valuation, profit] = await Promise.all(paths.map(async (p) => (await as.auditor!.get(p).expect(200)).text));
      expect(audit).toContain('Filter: Area,stock.');
      expect(audit).toContain('stock.adjust,SUCCESS');
      expect(audit).not.toContain('auth.login');
      expect(activity).toContain('Filter: From,2026-01-01');
      expect(activity).toContain(`inventory@${DHAKA}`);
      expect(usage).toContain('warehouses,1,');
      expect(valuation).toContain('EVIL-1');
      expect(profit).toContain('Filter: To (Asia/Dhaka),2026-12-31 23:59:59');
    });

    it('needs the permission of the report and shows only the own organization', async () => {
      expect((await as.sales!.get('/audit-logs/export')).status).toBe(403);
      expect((await as.sales!.get('/finance/valuation/export')).status).toBe(403);
      const ctg = (await as.ctg!.get('/inventory/stock/balances/export').expect(200)).text;
      expect(ctg).not.toContain('EVIL-1');
      expect((await as.ctg!.get('/audit-logs/export').expect(200)).text).not.toContain(DHAKA);
    });
  });

  // Last: these tests use up limits. Each uses its own client IP (the test proxy is trusted).
  describe('request limits on public endpoints', () => {
    const hit = (ip: string, path: string, body: object) =>
      new TestClient(app).agent.post(`${API}${path}`).set('x-forwarded-for', ip).send(body);

    it('registration: refused above the limit with a clear message, other addresses still work', async () => {
      for (let i = 0; i < PUBLIC_LIMITS.register.limit; i++) expect((await hit('203.0.113.7', '/auth/register', {})).status).not.toBe(429);
      const over = await hit('203.0.113.7', '/auth/register', {});
      expect(over.status).toBe(429);
      expect(over.body.error).toMatchObject({ code: 'TOO_MANY_REQUESTS', message: expect.stringMatching(/Please wait 60 minutes and try again/) });
      expect(Number(over.headers['retry-after'])).toBeGreaterThan(0);
      expect((await hit('203.0.113.8', '/auth/register', {})).status).not.toBe(429);
    });

    it('password reset requests are limited per address as well', async () => {
      for (let i = 0; i < PUBLIC_LIMITS.resetRequest.limit; i++) await hit('203.0.113.9', '/auth/password-reset/request', { email: `x${i}@none.test` });
      expect((await hit('203.0.113.9', '/auth/password-reset/request', { email: 'y@none.test' })).status).toBe(429);
    });

    it('every other public endpoint has the general limit; logged-in endpoints and health do not', async () => {
      const get = (path: string) => new TestClient(app).agent.get(`${API}${path}`).set('x-forwarded-for', '203.0.113.10');
      const statuses: number[] = [];
      for (let i = 0; i <= PUBLIC_LIMITS.general.limit; i++) statuses.push((await get('/auth/csrf')).status);
      expect(statuses.filter((s) => s === 429)).toHaveLength(1);
      expect(statuses.at(-1)).toBe(429);
      expect((await get('/health')).status).toBe(200);
      expect((await as.admin!.agent.get(`${API}/auth/me`).set('x-forwarded-for', '203.0.113.10')).status).toBe(200);
    });
  });
});
