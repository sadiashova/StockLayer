import { daysLeft, expiryStatus, isExpired } from './expiry.js';

const now = new Date('2026-12-27T10:00:00Z');
const at = (iso: string) => new Date(iso);

describe('expiry rules', () => {
  it('no date never expires; the exact expiry moment counts as expired', () => {
    expect(isExpired(null, now)).toBe(false);
    expect(isExpired(at('2026-12-27T10:00:00Z'), now)).toBe(true);
    expect(isExpired(at('2026-12-27T10:00:01Z'), now)).toBe(false);
  });
  it('days left are rounded up and 0 or less means expired', () => {
    expect(daysLeft(at('2026-12-28T09:00:00Z'), now)).toBe(1);
    expect(daysLeft(at('2026-12-27T10:00:00Z'), now)).toBe(0);
    expect(daysLeft(at('2026-12-27T09:00:00Z'), now)).toBe(0);
    expect(daysLeft(at('2026-12-20T10:00:00Z'), now)).toBe(-7);
  });
  it('near expiry includes the last day of the window', () => {
    expect(expiryStatus(at('2027-01-26T10:00:00Z'), 30, now)).toBe('NEAR_EXPIRY');
    expect(expiryStatus(at('2027-01-26T10:00:01Z'), 30, now)).toBe('OK');
    expect(expiryStatus(at('2026-12-01T00:00:00Z'), 30, now)).toBe('EXPIRED');
  });
});
