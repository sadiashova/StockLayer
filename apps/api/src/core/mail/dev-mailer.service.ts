import { Injectable, Logger } from '@nestjs/common';

export interface OutgoingMail {
  to: string;
  subject: string;
  text: string;
  /** The action link inside the mail (invite, reset, verify). */
  link?: string;
  sentAt: Date;
}

/**
 * Development mailer: NO real email is sent (project rule). The message and its
 * link are printed to the API console, and the last 50 are kept in memory so
 * automated tests can "click" the link.
 *
 * To send real emails later, replace this class with one that calls an email
 * provider; callers do not change.
 */
@Injectable()
export class DevMailerService {
  private readonly logger = new Logger('Mail');
  private readonly outbox: OutgoingMail[] = [];

  send(mail: Omit<OutgoingMail, 'sentAt'>): void {
    const entry = { ...mail, sentAt: new Date() };
    this.outbox.push(entry);
    if (this.outbox.length > 50) this.outbox.shift();
    if (process.env.NODE_ENV !== 'test') {
      this.logger.log(`\n[DEV EMAIL - not really sent]\nTo: ${mail.to}\nSubject: ${mail.subject}\n${mail.text}\n`);
    }
  }

  /** Last mail sent to this address (tests and local debugging only). */
  lastTo(email: string): OutgoingMail | undefined {
    return [...this.outbox].reverse().find((m) => m.to === email);
  }
}
