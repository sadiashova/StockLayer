import { ALL_PERMISSIONS, PERMISSIONS, PLANS, ROLE_TEMPLATES, TRIAL_PLAN_CODE } from '@stocklayer/shared';

const role = (key: string) => ROLE_TEMPLATES.find((r) => r.key === key)!;

describe('role templates (role-permission matrix)', () => {
  it('defines exactly the 8 organization roles from the brief', () => {
    expect(ROLE_TEMPLATES.map((r) => r.key).sort()).toEqual(
      [
        'FINANCE_OFFICER', 'INVENTORY_MANAGER', 'ORG_ADMIN', 'OWNER', 'PROCUREMENT_OFFICER',
        'SALES_MANAGER', 'VIEWER_AUDITOR', 'WAREHOUSE_MANAGER',
      ].sort(),
    );
  });

  it('gives the Owner every permission and the highest rank', () => {
    expect([...role('OWNER').permissions].sort()).toEqual([...ALL_PERMISSIONS].sort());
    const maxOtherRank = Math.max(...ROLE_TEMPLATES.filter((r) => r.key !== 'OWNER').map((r) => r.rank));
    expect(role('OWNER').rank).toBeGreaterThan(maxOtherRank);
  });

  it('does not let the Org Admin manage the subscription', () => {
    expect(role('ORG_ADMIN').permissions).not.toContain(PERMISSIONS.SUBSCRIPTION_MANAGE);
    expect(role('ORG_ADMIN').permissions).toContain(PERMISSIONS.USERS_MANAGE);
  });

  it('keeps the Viewer/Auditor read-only (plus the audit log) with the lowest rank', () => {
    const auditor = role('VIEWER_AUDITOR');
    for (const key of auditor.permissions) expect(key === 'audit.read' || key.endsWith('.read')).toBe(true);
    expect(auditor.permissions).toContain(PERMISSIONS.AUDIT_READ);
    expect(auditor.rank).toBe(Math.min(...ROLE_TEMPLATES.map((r) => r.rank)));
  });

  it('only uses known permission keys and has no duplicates', () => {
    for (const r of ROLE_TEMPLATES) {
      for (const key of r.permissions) expect(ALL_PERMISSIONS).toContain(key);
      expect(new Set(r.permissions).size).toBe(r.permissions.length);
    }
  });

  it('lets every role see the dashboard', () => {
    for (const r of ROLE_TEMPLATES) expect(r.permissions).toContain(PERMISSIONS.DASHBOARD_READ);
  });

  it('gives user management only to Owner and Org Admin', () => {
    const withUsersManage = ROLE_TEMPLATES.filter((r) => r.permissions.includes(PERMISSIONS.USERS_MANAGE));
    expect(withUsersManage.map((r) => r.key).sort()).toEqual(['ORG_ADMIN', 'OWNER']);
  });
});

describe('demo plans', () => {
  it('match the team decision table', () => {
    expect(PLANS.map((p) => [p.code, p.limits.users, p.limits.warehouses, p.limits.products, p.priceMonthlyBdt])).toEqual([
      ['STARTER', 3, 2, 50, 1000],
      ['GROWTH', 10, 5, 1000, 3000],
      ['BUSINESS', 50, 20, 10000, 8000],
    ]);
  });

  it('grow in price and limits from plan to plan', () => {
    for (let i = 1; i < PLANS.length; i++) {
      expect(PLANS[i].priceMonthlyBdt).toBeGreaterThan(PLANS[i - 1].priceMonthlyBdt);
      expect(PLANS[i].limits.users).toBeGreaterThan(PLANS[i - 1].limits.users);
    }
  });

  it('uses Growth limits for the trial', () => {
    expect(TRIAL_PLAN_CODE).toBe('GROWTH');
  });
});
