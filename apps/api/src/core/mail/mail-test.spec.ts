// The mail:test command with a FAKE transport: nothing is sent and .env is not read.
import type { MailTransport } from './mailer.service.js';
import { mailErrorHint, runMailTest } from './mail-test.js';

const PASSWORD = 'abcd efgh ijkl mnop';
const env = { SMTP_HOST: 'smtp.example.test', SMTP_PORT: '587', SMTP_USER: 'me@example.test', SMTP_PASSWORD: PASSWORD, MAIL_FROM: 'StockLayer <me@example.test>' };

async function run(args: string[], e: Record<string, unknown> = env, sendMail: MailTransport['sendMail'] = vi.fn().mockResolvedValue({})) {
  const out: string[] = [];
  const code = await runMailTest(args, e, (l) => out.push(l), () => ({ sendMail }));
  return { code, text: out.join('\n'), sendMail };
}

describe('npm run mail:test', () => {
  it('sends one email to the given address and says so', async () => {
    const r = await run(['you@example.test']);
    expect(r.code).toBe(0);
    expect(r.sendMail).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ to: 'you@example.test', from: env.MAIL_FROM }));
    expect(r.text).toContain('accepted the email');
  });

  it.each([[[]], [['not-an-address']], [['a@b.test,c@d.test']], [['a@b.test', 'c@d.test']]])('sends nothing for %j', async (args) => {
    const r = await run(args);
    expect(r.code).toBe(2);
    expect(r.text).toContain('Usage');
    expect(r.sendMail).not.toHaveBeenCalled();
  });

  it('explains console mode and incomplete settings', async () => {
    expect((await run(['a@b.test'], {})).text).toContain('console mode');
    const r = await run(['a@b.test'], { ...env, SMTP_USER: '' });
    expect(r.code).toBe(1);
    expect(r.text).toContain('Set both SMTP_USER and SMTP_PASSWORD');
    expect(r.text).not.toContain(PASSWORD);
  });

  it('never prints the password, also when the server error contains it', async () => {
    const b64 = Buffer.from(`\0${env.SMTP_USER}\0${PASSWORD}`).toString('base64');
    const err = Object.assign(new Error(`535 bad login ${PASSWORD} ${PASSWORD.replaceAll(' ', '')} AUTH PLAIN ${b64} ${Buffer.from(PASSWORD).toString('base64')}`), { code: 'EAUTH' });
    const r = await run(['you@example.test'], env, vi.fn().mockRejectedValue(err));
    expect(r.code).toBe(1);
    expect(r.text).toContain('App Password');
    for (const secret of [PASSWORD, PASSWORD.replaceAll(' ', ''), b64, Buffer.from(PASSWORD).toString('base64')]) expect(r.text).not.toContain(secret);
  });

  it('gives a hint for every common problem', () => {
    expect(mailErrorHint('EDNS')).toContain('SMTP_HOST');
    expect(mailErrorHint('ETIMEDOUT')).toContain('SMTP_PORT');
    expect(mailErrorHint('EENVELOPE')).toContain('MAIL_FROM');
    expect(mailErrorHint(undefined)).toContain('.env');
  });
});
