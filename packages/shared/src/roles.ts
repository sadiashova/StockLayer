import { ALL_PERMISSIONS, PERMISSIONS as P, type PermissionKey } from './permissions.js';

// The eight organization roles suggested in the brief. (The ninth, Super Admin,
// is a platform role: a flag on the user, not a role inside an organization.)
// `rank` is the role's power level. Rule: nobody can give a role with a higher
// rank than their own.

export const ROLE_KEYS = {
  OWNER: 'OWNER',
  ORG_ADMIN: 'ORG_ADMIN',
  INVENTORY_MANAGER: 'INVENTORY_MANAGER',
  WAREHOUSE_MANAGER: 'WAREHOUSE_MANAGER',
  PROCUREMENT_OFFICER: 'PROCUREMENT_OFFICER',
  SALES_MANAGER: 'SALES_MANAGER',
  FINANCE_OFFICER: 'FINANCE_OFFICER',
  VIEWER_AUDITOR: 'VIEWER_AUDITOR',
} as const;

export type RoleKey = (typeof ROLE_KEYS)[keyof typeof ROLE_KEYS];

export interface RoleTemplate {
  key: RoleKey;
  name: string;
  description: string;
  rank: number;
  permissions: readonly PermissionKey[];
}

/** Every "*.read" permission (audit.read is one of them). */
const readOnly: PermissionKey[] = ALL_PERMISSIONS.filter((p) => p.endsWith('.read'));

export const ROLE_TEMPLATES: readonly RoleTemplate[] = [
  {
    key: 'OWNER',
    name: 'Organization Owner',
    description: 'Full control, including subscription and billing.',
    rank: 100,
    permissions: ALL_PERMISSIONS,
  },
  {
    key: 'ORG_ADMIN',
    name: 'Organization Admin',
    description: 'Manages users and settings. Cannot change the subscription.',
    rank: 80,
    permissions: ALL_PERMISSIONS.filter((p) => p !== P.SUBSCRIPTION_MANAGE),
  },
  {
    key: 'INVENTORY_MANAGER',
    name: 'Inventory Manager',
    description: 'Owns products, stock and warehouses across the organization.',
    rank: 50,
    permissions: [
      P.DASHBOARD_READ, P.INVENTORY_READ, P.INVENTORY_MANAGE, P.WAREHOUSES_MANAGE,
      P.TRANSFERS_APPROVE, P.STOCK_ADJUST, P.SALES_READ, P.PROCUREMENT_READ,
      P.APPROVALS_REQUEST, P.APPROVALS_DECIDE,
    ],
  },
  {
    key: 'WAREHOUSE_MANAGER',
    name: 'Warehouse Manager',
    description: 'Runs day-to-day warehouse work: stock, transfers, counts.',
    rank: 40,
    permissions: [
      P.DASHBOARD_READ, P.INVENTORY_READ, P.INVENTORY_MANAGE, P.TRANSFERS_APPROVE,
      P.STOCK_ADJUST, P.APPROVALS_REQUEST,
    ],
  },
  {
    key: 'PROCUREMENT_OFFICER',
    name: 'Procurement Officer',
    description: 'Suppliers, purchase orders and goods receiving.',
    rank: 40,
    permissions: [
      P.DASHBOARD_READ, P.INVENTORY_READ, P.PROCUREMENT_READ, P.PROCUREMENT_MANAGE,
      P.APPROVALS_REQUEST,
    ],
  },
  {
    key: 'SALES_MANAGER',
    name: 'Sales Manager',
    description: 'Sales orders, reservations and fulfilment.',
    rank: 40,
    permissions: [
      P.DASHBOARD_READ, P.INVENTORY_READ, P.SALES_READ, P.SALES_MANAGE, P.APPROVALS_REQUEST,
    ],
  },
  {
    key: 'FINANCE_OFFICER',
    name: 'Finance Officer',
    description: 'Valuation, COGS, profit, supplier payments and usage reports.',
    rank: 40,
    permissions: [
      P.DASHBOARD_READ, P.INVENTORY_READ, P.SALES_READ, P.PROCUREMENT_READ, P.FINANCE_READ,
      P.FINANCE_MANAGE, P.SUBSCRIPTION_READ, P.REPORTS_READ, P.APPROVALS_REQUEST,
    ],
  },
  {
    key: 'VIEWER_AUDITOR',
    name: 'Viewer / Auditor',
    description: 'Read-only access to everything, including the audit log.',
    rank: 10,
    permissions: readOnly,
  },
];

export const SUPER_ADMIN_LABEL = 'Super Admin';
