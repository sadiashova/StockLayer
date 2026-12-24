// Every permission in the system. The backend guard checks these keys and the
// frontend uses the same keys to decide which menu items to show.
// Member 1 owns the platform keys. The inventory/procurement/finance keys are a
// starting proposal for Member 2 and Member 3: they may rename or add keys here.

export const PERMISSIONS = {
  // --- Member 1: platform ---
  DASHBOARD_READ: 'dashboard.read',
  ORG_SETTINGS_READ: 'org.settings.read',
  ORG_SETTINGS_UPDATE: 'org.settings.update',
  USERS_READ: 'users.read',
  USERS_MANAGE: 'users.manage',
  ROLES_READ: 'roles.read',
  SUBSCRIPTION_READ: 'subscription.read',
  SUBSCRIPTION_MANAGE: 'subscription.manage',
  AUDIT_READ: 'audit.read',
  APPROVALS_REQUEST: 'approvals.request',
  APPROVALS_DECIDE: 'approvals.decide',
  REPORTS_READ: 'reports.read',

  // --- Member 2: inventory, warehouse, sales ---
  INVENTORY_READ: 'inventory.read',
  INVENTORY_MANAGE: 'inventory.manage',
  WAREHOUSES_MANAGE: 'warehouses.manage',
  TRANSFERS_APPROVE: 'transfers.approve',
  STOCK_ADJUST: 'stock.adjust',
  SALES_READ: 'sales.read',
  SALES_MANAGE: 'sales.manage',

  // --- Member 3: procurement, finance, intelligence ---
  PROCUREMENT_READ: 'procurement.read',
  PROCUREMENT_MANAGE: 'procurement.manage',
  FINANCE_READ: 'finance.read',
  FINANCE_MANAGE: 'finance.manage',
} as const;

export type PermissionKey = (typeof PERMISSIONS)[keyof typeof PERMISSIONS];

export const ALL_PERMISSIONS: readonly PermissionKey[] = Object.values(PERMISSIONS);

/** Human-readable descriptions, shown in the permission matrix screen and seeded into the DB. */
export const PERMISSION_DESCRIPTIONS: Record<PermissionKey, string> = {
  'dashboard.read': 'View the dashboard',
  'org.settings.read': 'View organization settings',
  'org.settings.update': 'Change organization settings',
  'users.read': 'View users',
  'users.manage': 'Create, invite, change role, activate or deactivate users',
  'roles.read': 'View roles and the permission matrix',
  'subscription.read': 'View plan, usage and limits',
  'subscription.manage': 'Choose, pay for (demo), upgrade or downgrade the plan',
  'audit.read': 'View the audit log',
  'approvals.request': 'Request approval for a restricted action',
  'approvals.decide': 'Approve or deny other users\u2019 requests',
  'reports.read': 'View user activity and subscription usage reports',
  'inventory.read': 'View products and stock',
  'inventory.manage': 'Create and edit products',
  'warehouses.manage': 'Create and edit warehouses',
  'transfers.approve': 'Approve stock transfers',
  'stock.adjust': 'Adjust stock quantities',
  'sales.read': 'View sales orders',
  'sales.manage': 'Create and fulfil sales orders',
  'procurement.read': 'View suppliers and purchase orders',
  'procurement.manage': 'Create purchase orders and receive goods',
  'finance.read': 'View valuation, COGS and profit reports',
  'finance.manage': 'Record supplier payments and finance adjustments',
};
