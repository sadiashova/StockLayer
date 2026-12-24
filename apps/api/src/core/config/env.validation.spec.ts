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
});
