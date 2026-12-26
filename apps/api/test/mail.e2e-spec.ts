// Real email sending (SMTP) with a FAKE transport that always fails:
// the app must keep working and must not reveal whether an account exists.
import type { INestApplication } from '@nestjs/common';
import { MailerService, type MailTransport } from '../src/core/mail/mailer.service.js';
import type { PrismaClient } from '../src/generated/prisma/client.js';
import { DEMO_PASSWORD, seedDemo } from '../src/modules/platform/onboarding/seed-demo.js';
import { createTestApp, registerBody, TestClient } from './support/app.js';
import { createTestPrisma, resetDatabase } from './support/db.js';

describe('Email sending through SMTP (fake transport)', () => {
  let app: INestApplication;
  let mailer: MailerService;
  let prisma: PrismaClient;
  const sendMail = vi.fn<MailTransport['sendMail']>();

  beforeAll(async () => {
    prisma = createTestPrisma();
    await resetDatabase(prisma);
    await seedDemo(prisma);
    app = await createTestApp({ mailTransport: { sendMail } });
    mailer = app.get(MailerService);
  });
  afterAll(async () => {
    await app.close();
    await prisma.$disconnect();
  });
  beforeEach(() => {
    sendMail.mockReset();
    sendMail.mockRejectedValue(new Error('SMTP server down'));
  });

  it('registration still succeeds when the verification email cannot be sent', async () => {
    const res = await new TestClient(app).post('/auth/register', registerBody({ orgEmail: 'mailtest@org.test', ownerEmail: 'mailowner@org.test' }));
    expect(res.status).toBe(201);
    await mailer.idle();
    expect(sendMail).toHaveBeenCalledWith(expect.objectContaining({ to: 'mailowner@org.test', subject: expect.stringMatching(/Verify/) }));
  });

  it('password reset: same answer for a known and an unknown email, even when sending fails', async () => {
    const known = await new TestClient(app).post('/auth/password-reset/request', { email: 'owner@dhakatraders.test' });
    const unknown = await new TestClient(app).post('/auth/password-reset/request', { email: 'nobody@nowhere.test' });
    expect(known.status).toBe(204);
    expect(unknown.status).toBe(204);
    expect(known.text).toBe(unknown.text);
    await mailer.idle();
    expect(sendMail).toHaveBeenCalledOnce(); // only the real account gets a mail
    expect(sendMail.mock.calls[0][0].to).toBe('owner@dhakatraders.test');
  });

  it('inviting a user still succeeds when the invitation email cannot be sent', async () => {
    const admin = new TestClient(app);
    await admin.login('admin@dhakatraders.test', DEMO_PASSWORD);
    const dhaka = await prisma.organization.findUniqueOrThrow({ where: { email: 'info@dhakatraders.test' } });
    const viewer = await prisma.role.findUniqueOrThrow({ where: { organizationId_key: { organizationId: dhaka.id, key: 'VIEWER_AUDITOR' } } });
    const res = await admin.post('/users', { mode: 'invite', name: 'Mail Invitee', email: 'invitee-mail@dhakatraders.test', roleId: viewer.id });
    expect(res.status).toBe(201);
    await mailer.idle();
    expect(sendMail).toHaveBeenCalledWith(expect.objectContaining({ to: 'invitee-mail@dhakatraders.test' }));
  });

  it('when the server accepts the mail, the link in it works', async () => {
    sendMail.mockResolvedValue({ messageId: 'ok' });
    await new TestClient(app).post('/auth/password-reset/request', { email: 'sales@dhakatraders.test' });
    await mailer.idle();
    const text = sendMail.mock.calls[0][0].text;
    const token = new URL(text.match(/https?:\/\/\S+/)![0]).searchParams.get('token')!;
    const confirm = await new TestClient(app).post('/auth/password-reset/confirm', { token, password: 'New-strong-pass-1' });
    expect(confirm.status).toBe(204);
    await new TestClient(app).login('sales@dhakatraders.test', 'New-strong-pass-1');
  });
});
