// White-box tests for password hashing and token helpers (security logic).
import { getDummyHash, hashPassword, verifyPassword } from './password.js';
import { hmac, randomToken, safeEqual, sha256 } from './tokens.js';

describe('password (Argon2id)', () => {
  it('stores a hash, not the password, and verifies only the right password', async () => {
    const stored = await hashPassword('Correct-Horse-9');
    expect(stored).toMatch(/^\$argon2id\$/);
    expect(stored).not.toContain('Correct-Horse-9');
    await expect(verifyPassword(stored, 'Correct-Horse-9')).resolves.toBe(true);
    await expect(verifyPassword(stored, 'correct-horse-9')).resolves.toBe(false);
  });

  it.each([null, undefined, ''])('returns false for a missing hash (%s), e.g. an invited user', async (h) => {
    await expect(verifyPassword(h, 'anything')).resolves.toBe(false);
  });

  it('returns false (never throws) for a corrupt hash', async () => {
    await expect(verifyPassword('not-a-hash', 'anything')).resolves.toBe(false);
  });

  it('reuses one dummy hash for unknown emails, and it matches no password', async () => {
    const a = await getDummyHash();
    expect(await getDummyHash()).toBe(a);
    await expect(verifyPassword(a, 'dummy')).resolves.toBe(false);
  });
});

describe('tokens', () => {
  it('randomToken is URL-safe, 43 characters, and different every time', () => {
    const a = randomToken();
    expect(a).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(randomToken()).not.toBe(a);
  });

  it('sha256 and hmac are stable and depend on the input', () => {
    expect(sha256('x')).toHaveLength(64);
    expect(sha256('x')).toBe(sha256('x'));
    expect(hmac('secret', 'x')).toBe(hmac('secret', 'x'));
    expect(hmac('secret', 'x')).not.toBe(hmac('other', 'x'));
  });

  it.each([
    ['abc', 'abc', true],
    ['abc', 'abd', false],
    ['abc', 'abcd', false],
    ['', '', true],
  ])('safeEqual(%s, %s) is %s', (a, b, expected) => {
    expect(safeEqual(a, b)).toBe(expected);
  });
});
