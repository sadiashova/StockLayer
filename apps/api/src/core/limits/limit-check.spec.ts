import { describe, expect, it } from 'vitest';
import { checkLimit, noun } from './limit-check.js';

describe('checkLimit', () => {
  it('allows while there is room and reports what is left', () => {
    expect(checkLimit('users', 2, 3, 1, 'Starter')).toEqual({ ok: true, remaining: 0 });
    expect(checkLimit('products', 0, 50, 10, 'Starter')).toEqual({ ok: true, remaining: 40 });
  });

  it('refuses exactly at the limit', () => {
    const d = checkLimit('users', 3, 3, 1, 'Starter');
    expect(d).toMatchObject({ ok: false, used: 3, limit: 3 });
    if (!d.ok) expect(d.message).toBe('Your Starter plan allows 3 users and you have 3. Upgrade your plan to add more users.');
  });

  it('refuses a batch that would pass the limit', () => {
    expect(checkLimit('products', 45, 50, 10, 'Starter').ok).toBe(false);
  });

  it('explains that data is kept when usage is already above the limit (after a downgrade)', () => {
    const d = checkLimit('warehouses', 5, 2, 1, 'Starter');
    expect(d.ok).toBe(false);
    if (!d.ok) expect(d.message).toMatch(/already have 5\. Your existing warehouses are kept/);
  });

  it('uses singular nouns for one item', () => {
    expect(noun('warehouses', 1)).toBe('1 warehouse');
    expect(noun('warehouses', 2)).toBe('2 warehouses');
  });
});
