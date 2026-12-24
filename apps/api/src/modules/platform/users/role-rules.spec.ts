import { describe, expect, it } from 'vitest';
import { canAssignRole, canManageUser, keepsAnOwner, type Actor } from './role-rules.js';

const admin: Actor = { userId: 'admin', rank: 80, permissions: new Set(['users.read', 'users.manage', 'dashboard.read']) };

describe('canAssignRole', () => {
  it('allows a lower role whose permissions the actor has', () => {
    expect(canAssignRole(admin, { rank: 10, permissions: ['dashboard.read'] })).toEqual({ ok: true });
  });
  it('allows the same rank (an Admin can make another Admin)', () => {
    expect(canAssignRole(admin, { rank: 80, permissions: ['users.read'] }).ok).toBe(true);
  });
  it('refuses a higher rank', () => {
    const r = canAssignRole(admin, { rank: 100, permissions: [] });
    expect(r).toMatchObject({ ok: false, code: 'ROLE_TOO_POWERFUL' });
  });
  it('refuses a role with a permission the actor lacks, even at a lower rank', () => {
    const r = canAssignRole(admin, { rank: 40, permissions: ['subscription.manage'] });
    expect(r).toMatchObject({ ok: false, code: 'ROLE_TOO_POWERFUL' });
    if (!r.ok) expect(r.message).toMatch(/permissions you do not have/);
  });
});

describe('canManageUser', () => {
  it('refuses changing your own role', () => {
    expect(canManageUser(admin, { id: 'admin', rank: 80 }, 'role')).toMatchObject({ ok: false, code: 'CANNOT_CHANGE_SELF' });
  });
  it('refuses changing your own status', () => {
    const r = canManageUser(admin, { id: 'admin', rank: 80 }, 'status');
    expect(r).toMatchObject({ ok: false, code: 'CANNOT_CHANGE_SELF' });
    if (!r.ok) expect(r.message).toMatch(/status/);
  });
  it('allows editing your own profile', () => {
    expect(canManageUser(admin, { id: 'admin', rank: 80 }, 'profile').ok).toBe(true);
  });
  it('refuses a more powerful target', () => {
    expect(canManageUser(admin, { id: 'owner', rank: 100 }, 'status')).toMatchObject({ ok: false, code: 'TARGET_TOO_POWERFUL' });
  });
  it('allows equal or lower targets', () => {
    expect(canManageUser(admin, { id: 'a2', rank: 80 }, 'role').ok).toBe(true);
    expect(canManageUser(admin, { id: 'v', rank: 10 }, 'delete').ok).toBe(true);
  });
});

describe('keepsAnOwner', () => {
  it('needs at least one active owner left', () => {
    expect(keepsAnOwner(1).ok).toBe(true);
    expect(keepsAnOwner(0)).toMatchObject({ ok: false, code: 'LAST_OWNER' });
  });
});
