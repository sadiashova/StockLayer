import { readSmtp, type SmtpSettings } from '../config/env.validation.js';
import { createSmtpTransport, maskEmail, type MailTransport } from './mailer.service.js';

type Print = (line: string) => void;

/** Removes the SMTP password (plain or base64, as SMTP sends it) from a text. */
export function redactSecrets(text: string, smtp: Pick<SmtpSettings, 'user' | 'password'>): string {
  const secrets = [smtp.password, smtp.password?.replaceAll(' ', '')].filter((s): s is string => Boolean(s));
  const encoded = secrets.flatMap((s) => [
    Buffer.from(s).toString('base64'),
    Buffer.from(`\0${smtp.user ?? ''}\0${s}`).toString('base64'),
  ]);
  return [...encoded, ...secrets].reduce((t, s) => t.replaceAll(s, '[hidden]'), text);
}

/** What to do next, from the nodemailer error code. */
export function mailErrorHint(code: string | undefined): string {
  switch (code) {
    case 'EAUTH':
      return 'The server refused the login. Gmail needs an App Password (16 letters), not your normal password, and SMTP_USER must be the full Gmail address.';
    case 'EDNS':
    case 'ENOTFOUND':
      return 'The server name was not found. Check SMTP_HOST (Gmail: smtp.gmail.com) and your internet connection.';
    case 'ECONNECTION':
    case 'ECONNREFUSED':
    case 'ETIMEDOUT':
    case 'ESOCKET':
    case 'ETLS':
      return 'No secure connection. Check SMTP_PORT and SMTP_SECURE (587 with false, or 465 with true). Some networks block these ports.';
    case 'EENVELOPE':
      return 'The server refused the sender or the receiver. Check MAIL_FROM and the address you typed.';
    default:
      return 'Check the SMTP_* and MAIL_FROM lines in .env (see 06_Application/README.md, section 6.1).';
  }
}

/**
 * `npm run mail:test -- you@example.com`: sends ONE test email with the SMTP settings in .env.
 * Returns the exit code. The transport can be replaced, so automated tests send nothing.
 */
export async function runMailTest(
  args: string[],
  env: Record<string, unknown>,
  print: Print,
  createTransport: (smtp: SmtpSettings) => MailTransport = createSmtpTransport,
): Promise<number> {
  const to = args[0]?.trim() ?? '';
  if (args.length !== 1 || !/^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+$/.test(to)) {
    print('Usage: npm run mail:test -- you@example.com');
    return 2;
  }
  const errors: string[] = [];
  const smtp = readSmtp(env, errors);
  if (errors.length) {
    print('The email settings in .env are not complete:');
    for (const e of errors) print(`- ${e}`);
    return 1;
  }
  if (!smtp) {
    print('SMTP_HOST is empty: console mode. The app prints emails in the API console and sends nothing.');
    return 1;
  }
  print(`Sending a test email to ${maskEmail(to)} through ${smtp.host}:${smtp.port} (${smtp.secure ? 'TLS' : 'STARTTLS'}) ...`);
  try {
    await createTransport(smtp).sendMail({
      from: smtp.from,
      to,
      subject: 'StockLayer test email',
      text: 'This is a test email from StockLayer. Your SMTP settings work.',
    });
  } catch (err) {
    const e = err as Error & { code?: string };
    print(`Not sent: ${redactSecrets(e?.message ?? String(err), smtp)}`);
    print(mailErrorHint(e?.code));
    return 1;
  }
  print('The mail server accepted the email. Check the inbox, and the spam folder too.');
  return 0;
}
