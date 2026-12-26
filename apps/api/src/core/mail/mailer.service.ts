import { Inject, Injectable, Logger, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createTransport } from 'nodemailer';
import type { AppEnv, SmtpSettings } from '../config/env.validation.js';

export interface OutgoingMail {
  to: string;
  subject: string;
  text: string;
  /** The action link inside the mail (invite, reset, verify). */
  link?: string;
  sentAt: Date;
}

/** The part of a nodemailer transport we use. Tests pass a fake one. */
export interface MailTransport {
  sendMail(message: { from: string; to: string; subject: string; text: string }): Promise<unknown>;
}

/** DI token: a MailTransport, or null when SMTP is not configured. */
export const MAIL_TRANSPORT = Symbol('MAIL_TRANSPORT');

export function createSmtpTransport(smtp: SmtpSettings): MailTransport {
  return createTransport({
    host: smtp.host,
    port: smtp.port,
    secure: smtp.secure,
    // STARTTLS is required on non-TLS ports, so passwords never travel unencrypted.
    requireTLS: !smtp.secure,
    auth: smtp.user && smtp.password ? { user: smtp.user, pass: smtp.password } : undefined,
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 20_000,
  });
}

/**
 * Nest provider: SMTP transport when SMTP_HOST is set, otherwise null (console mode).
 * With NODE_ENV=test it is ALWAYS null, also when the developer's .env has real SMTP values:
 * automated tests must never send real emails. Tests that need SMTP inject a fake transport.
 */
export const mailTransportProvider = {
  provide: MAIL_TRANSPORT,
  inject: [ConfigService],
  useFactory: (config: ConfigService<AppEnv, true>): MailTransport | null => {
    if (process.env.NODE_ENV === 'test') return null;
    const smtp = config.get('SMTP', { infer: true });
    return smtp ? createSmtpTransport(smtp) : null;
  },
};

/**
 * Sends the app's emails (invites, password reset, email verification).
 *
 * - SMTP configured (SMTP_HOST etc. in .env): the mail is sent through that server.
 * - Not configured: nothing is sent; the mail and its link are printed to the API console.
 *
 * `send()` never throws and never waits for the mail server. A slow or broken server
 * therefore cannot break registration or a reset request, and the response time does
 * not show whether an account exists (rule 7). Failures are logged without the link.
 *
 * Outside production the last 50 mails are kept in memory so tests can "click" the links.
 */
@Injectable()
export class MailerService {
  private readonly logger = new Logger('Mail');
  private readonly outbox: OutgoingMail[] = [];
  private readonly pending = new Set<Promise<void>>();
  private readonly from: string;

  constructor(
    @Optional() @Inject(MAIL_TRANSPORT) private readonly transport: MailTransport | null = null,
    @Optional() config?: ConfigService<AppEnv, true>,
  ) {
    this.from = config?.get('SMTP', { infer: true })?.from ?? 'StockLayer <no-reply@stocklayer.test>';
  }

  /** "smtp" or "console": shown in the startup log so the operator knows which mode is active. */
  get mode(): 'smtp' | 'console' {
    return this.transport ? 'smtp' : 'console';
  }

  send(mail: Omit<OutgoingMail, 'sentAt'>): void {
    const entry = { ...mail, sentAt: new Date() };
    if (process.env.NODE_ENV !== 'production') {
      this.outbox.push(entry);
      if (this.outbox.length > 50) this.outbox.shift();
    }

    if (!this.transport) {
      if (process.env.NODE_ENV !== 'test') {
        this.logger.log(`\n[EMAIL - console mode, not sent]\nTo: ${mail.to}\nSubject: ${mail.subject}\n${mail.text}\n`);
      }
      return;
    }

    const delivery = this.transport
      .sendMail({ from: this.from, to: mail.to, subject: mail.subject, text: mail.text })
      .then(
        () => undefined,
        (err: unknown) => {
          // Never log the link or the text: they contain one-time tokens.
          this.logger.error(`Could not send "${mail.subject}" to ${maskEmail(mail.to)}: ${(err as Error)?.message ?? err}`);
        },
      )
      .finally(() => this.pending.delete(delivery));
    this.pending.add(delivery);
  }

  /** Waits until every started delivery has finished (tests, graceful shutdown). */
  async idle(): Promise<void> {
    await Promise.all(this.pending);
  }

  /** Last mail sent to this address (tests and local debugging only; empty in production). */
  lastTo(email: string): OutgoingMail | undefined {
    return [...this.outbox].reverse().find((m) => m.to === email);
  }
}

/** "rahim@example.com" -> "r***@example.com" for logs. */
export function maskEmail(email: string): string {
  const [name, domain] = email.split('@');
  return domain ? `${name.slice(0, 1)}***@${domain}` : '***';
}
