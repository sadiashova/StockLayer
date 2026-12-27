import { validateEnv } from './env.validation.js';

const valid = {
  DATABASE_URL: 'postgresql://postgres:secret@localhost:5432/stocklayer?schema=public',
  API_PORT: '4000',
  WEB_ORIGIN: 'http://localhost:3000',
  SESSION_SECRET: 'a'.repeat(64),
};

describe('validateEnv', () => {
  it('accepts a complete configuration and converts the port to a number', () => {
    const env = validateEnv(valid);
    expect(env.API_PORT).toBe(4000);
    expect(env.DATABASE_URL).toBe(valid.DATABASE_URL);
  });

  it('rejects a missing DATABASE_URL', () => {
    expect(() => validateEnv({ ...valid, DATABASE_URL: undefined })).toThrow(/DATABASE_URL/);
  });

  it('rejects the placeholder password from .env.example', () => {
    expect(() =>
      validateEnv({ ...valid, DATABASE_URL: 'postgresql://postgres:YOUR_POSTGRES_PASSWORD@localhost:5432/x' }),
    ).toThrow(/YOUR_POSTGRES_PASSWORD/);
  });

  it('rejects a short or placeholder SESSION_SECRET', () => {
    expect(() => validateEnv({ ...valid, SESSION_SECRET: 'short' })).toThrow(/SESSION_SECRET/);
    expect(() => validateEnv({ ...valid, SESSION_SECRET: 'CHANGE_ME_TO_A_LONG_RANDOM_STRING' })).toThrow(
      /SESSION_SECRET/,
    );
  });

  it('rejects an invalid port', () => {
    expect(() => validateEnv({ ...valid, API_PORT: 'abc' })).toThrow(/API_PORT/);
  });

  it('trusts only loopback proxies by default', () => {
    expect(validateEnv(valid).TRUST_PROXY).toBe('loopback');
    expect(validateEnv({ ...valid, TRUST_PROXY: '  ' }).TRUST_PROXY).toBe('loopback');
  });

  it.each(['loopback, uniquelocal', '10.0.0.0/8', '172.18.0.2', 'fd00::/8, loopback'])('accepts TRUST_PROXY=%s', (value) => {
    expect(() => validateEnv({ ...valid, TRUST_PROXY: value })).not.toThrow();
  });

  it.each(['true', '*', '1', 'everyone', 'loopback; rm -rf', '10.0.0.0/40', '10.0.0.0/8/1'])('refuses TRUST_PROXY=%s (clients could fake their IP)', (value) => {
    expect(() => validateEnv({ ...valid, TRUST_PROXY: value })).toThrow(/TRUST_PROXY/);
  });

  describe('SMTP (optional)', () => {
    const smtp = { SMTP_HOST: 'smtp.gmail.com', SMTP_USER: 'me@gmail.com', SMTP_PASSWORD: 'app-password', MAIL_FROM: 'StockLayer <me@gmail.com>' };

    it('is off when SMTP_HOST is empty (console mode), even if other SMTP values are set', () => {
      expect(validateEnv(valid).SMTP).toBeNull();
      expect(validateEnv({ ...valid, SMTP_HOST: '', SMTP_PORT: 'nonsense' }).SMTP).toBeNull();
    });

    it('reads a complete configuration; port 587 uses STARTTLS by default, 465 uses TLS', () => {
      expect(validateEnv({ ...valid, ...smtp }).SMTP).toEqual({
        host: 'smtp.gmail.com', port: 587, secure: false, user: 'me@gmail.com', password: 'app-password', from: 'StockLayer <me@gmail.com>',
      });
      expect(validateEnv({ ...valid, ...smtp, SMTP_PORT: '465' }).SMTP?.secure).toBe(true);
      expect(validateEnv({ ...valid, ...smtp, SMTP_PORT: '2525', SMTP_SECURE: 'true' }).SMTP?.secure).toBe(true);
    });

    it('allows a server without login (no user and no password)', () => {
      expect(validateEnv({ ...valid, SMTP_HOST: 'localhost', SMTP_PORT: '1025', MAIL_FROM: 'a@b.test' }).SMTP?.user).toBeNull();
    });

    it.each([
      ['a bad port', { SMTP_PORT: '99999' }, /SMTP_PORT/],
      ['a bad SMTP_SECURE', { SMTP_SECURE: 'yes' }, /SMTP_SECURE/],
      ['a user without a password', { SMTP_PASSWORD: '' }, /SMTP_USER and SMTP_PASSWORD/],
      ['a missing sender', { MAIL_FROM: '' }, /MAIL_FROM/],
      ['an invalid sender', { MAIL_FROM: 'StockLayer' }, /MAIL_FROM/],
      ['placeholder values', { SMTP_HOST: 'YOUR_SMTP_HOST' }, /placeholder/],
      ['a placeholder password', { SMTP_PASSWORD: 'CHANGE_ME' }, /placeholders/],
    ])('refuses %s', (_label, change, message) => {
      expect(() => validateEnv({ ...valid, ...smtp, ...change })).toThrow(message);
    });
  });
});
