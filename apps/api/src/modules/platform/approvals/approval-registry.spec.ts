import { describe, expect, it } from 'vitest';
import { canDecide } from './approval-registry.js';

const decider = { userId: 'boss', permissions: new Set(['approvals.decide', 'users.manage']) };

describe('canDecide', () => {
  it('allows another user with approvals.decide', () => {
    expect(canDecide({ status: 'PENDING', requestedById: 'clerk' }, decider)).toEqual({ ok: true });
  });
  it('refuses self-approval, even for a powerful user', () => {
    expect(canDecide({ status: 'PENDING', requestedById: 'boss' }, decider)).toMatchObject({ ok: false, status: 403, code: 'SELF_APPROVAL' });
  });
  it('refuses a request that is no longer pending', () => {
    for (const status of ['APPROVED', 'DENIED', 'CANCELLED']) {
      expect(canDecide({ status, requestedById: 'clerk' }, decider)).toMatchObject({ ok: false, status: 409, code: 'ALREADY_DECIDED' });
    }
  });
  it('needs approvals.decide and the type-specific permission', () => {
    expect(canDecide({ status: 'PENDING', requestedById: 'c' }, { userId: 'x', permissions: new Set(['users.manage']) })).toMatchObject({ ok: false, code: 'FORBIDDEN' });
    expect(canDecide({ status: 'PENDING', requestedById: 'c' }, { userId: 'x', permissions: new Set(['approvals.decide']) }, 'users.manage')).toMatchObject({ ok: false, code: 'FORBIDDEN' });
    expect(canDecide({ status: 'PENDING', requestedById: 'c' }, decider, 'users.manage').ok).toBe(true);
  });
});
