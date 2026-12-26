// Tests for real email sending with a FAKE transport (no network, no real email).
import type { ConfigService } from '@nestjs/config';
import type { AppEnv } from '../config/env.validation.js';
import { mailTransportProvider, MailerService, maskEmail, type MailTransport } from './mailer.service.js';

const smtpConfig = {
  get: () => ({ host: 'smtp.example.test', port: 587, secure: false, user: 'u', password: 'p', from: 'StockLayer <no-reply@example.test>' }),
} as unknown as ConfigService<AppEnv, true>;

const mail = { to: 'rahim@example.test', subject: 'Reset your StockLayer password', text: 'link: https://x/reset?token=SECRET', link: 'https://x/reset?token=SECRET' };

describe('MailerService', () => {
  it('sends through the SMTP transport with the configured sender', async () => {
    const sendMail = vi.fn().mockResolvedValue({ messageId: '1' });
    const mailer = new MailerService({ sendMail }, smtpConfig);
    expect(mailer.mode).toBe('smtp');
    mailer.send(mail);
    await mailer.idle();
    expect(sendMail).toHaveBeenCalledWith({ from: 'StockLayer <no-reply@example.test>', to: mail.to, subject: mail.subject, text: mail.text });
  });

  it('does not wait for the mail server (a slow server cannot slow down a request)', () => {
    let finish!: () => void;
    const sendMail = vi.fn(() => new Promise<void>((resolve) => (finish = resolve)));
    const mailer = new MailerService({ sendMail }, smtpConfig);
    expect(mailer.send(mail)).toBeUndefined(); // returns at once, before the server answers
    expect(sendMail).toHaveBeenCalledOnce();
    finish();
  });

  it('never throws when sending fails, and logs without the secret link', async () => {
    const transport: MailTransport = { sendMail: vi.fn().mockRejectedValue(new Error('535 authentication failed')) };
    const mailer = new MailerService(transport, smtpConfig);
    const logged = vi.spyOn((mailer as unknown as { logger: { error: (m: string) => void } }).logger, 'error').mockImplementation(() => {});
    expect(() => mailer.send(mail)).not.toThrow();
    await mailer.idle();
    expect(logged).toHaveBeenCalledOnce();
    const line = logged.mock.calls[0][0];
    expect(line).toContain('535 authentication failed');
    expect(line).toContain('r***@example.test');
    expect(line).not.toContain('SECRET');
    expect(line).not.toContain('rahim@');
  });

  it('console mode when SMTP is not configured: nothing is sent, the mail is kept for tests', () => {
    const mailer = new MailerService(null);
    expect(mailer.mode).toBe('console');
    mailer.send(mail);
    expect(mailer.lastTo(mail.to)?.link).toBe(mail.link);
  });

  it('keeps only the last 50 mails', () => {
    const mailer = new MailerService(null);
    for (let i = 0; i < 55; i++) mailer.send({ ...mail, to: `u${i}@x.test` });
    expect(mailer.lastTo('u0@x.test')).toBeUndefined();
    expect(mailer.lastTo('u54@x.test')).toBeDefined();
  });

  it('keeps no copy of the mails in production (they contain one-time links)', () => {
    const before = process.env.NODE_ENV;
    process.env.NODE_ENV = 'production';
    try {
      const mailer = new MailerService({ sendMail: vi.fn().mockResolvedValue({}) }, smtpConfig);
      mailer.send(mail);
      expect(mailer.lastTo(mail.to)).toBeUndefined();
    } finally {
      process.env.NODE_ENV = before;
    }
  });

  it('masks addresses for logs', () => {
    expect(maskEmail('rahim@example.test')).toBe('r***@example.test');
    expect(maskEmail('broken')).toBe('***');
  });

  it('console mode prints the link for the developer', () => {
    const before = process.env.NODE_ENV;
    process.env.NODE_ENV = 'development';
    try {
      const mailer = new MailerService(null);
      const logged = vi.spyOn((mailer as unknown as { logger: { log: (m: string) => void } }).logger, 'log').mockImplementation(() => {});
      mailer.send(mail);
      expect(logged.mock.calls[0][0]).toContain(mail.link);
    } finally {
      process.env.NODE_ENV = before;
    }
  });

  it('SAFETY: with NODE_ENV=test no real transport is made, even with full SMTP settings', () => {
    expect(process.env.NODE_ENV).toBe('test');
    expect(mailTransportProvider.useFactory(smtpConfig)).toBeNull();
  });

  it('outside tests: SMTP settings give a transport, no settings give console mode', () => {
    const before = process.env.NODE_ENV;
    process.env.NODE_ENV = 'development';
    try {
      expect(mailTransportProvider.useFactory(smtpConfig)).not.toBeNull(); // created only, never used
      expect(mailTransportProvider.useFactory({ get: () => null } as unknown as ConfigService<AppEnv, true>)).toBeNull();
    } finally {
      process.env.NODE_ENV = before;
    }
  });
});
