/**
 * TENANT MODEL REGISTRY
 *
 * Every Prisma model that has an `organizationId` column MUST be listed here.
 * The tenant-scoped client uses this list to add `organizationId = <logged-in org>`
 * to every query. A unit test (tenant-models.spec.ts) reads all *.prisma files and
 * fails if a model with `organizationId` is missing, so nobody can forget.
 *
 * Member 2 / Member 3: add your models (e.g. 'Product', 'Warehouse', 'PurchaseOrder').
 */
export const TENANT_MODELS: ReadonlySet<string> = new Set([
  // Member 1
  'OrganizationSettings',
  'User',
  'Role',
  'Subscription',
  'AuditLog',
  'ApprovalRequest',
  // Member 2: inventory
  'Category',
  'Product',
  'ProductBatch',
  'ProductUnit',
  'Warehouse',
  'WarehouseBin',
  'StockBalance',
  'StockMovement',
  'StockTransfer',
  'TransferItem',
  'SalesOrder',
  'SalesOrderItem',
  'ProductReturn',
  'ReturnItem',
  'StockReconciliation',
  'ReconciliationLine',
  // Member 3: procurement and finance
  'Supplier',
  'PurchaseOrder',
  'PurchaseOrderItem',
  'GoodsReceiptNote',
  'CostLayer',
  'CostLayerConsumption',
  'CogsEntry',
  'ReorderRule',
  'SupplierPayment',
  'PurchaseReturn',
  'PurchaseReturnItem',
  // Test-only stand-in model used by the plan-limit tests (exists only in the test database):
]);

/** Global catalogue tables: the same rows for everyone. Read-only through the tenant client. */
export const GLOBAL_READ_ONLY_MODELS: ReadonlySet<string> = new Set(['Permission', 'Plan']);

/**
 * Platform-only tables. They are not tenant-owned rows a feature should touch,
 * so the tenant client refuses them (use the dedicated platform services).
 */
export const PLATFORM_ONLY_MODELS: ReadonlySet<string> = new Set([
  'Session',
  'UserToken',
  'LoginAttempt',
  'RolePermission',
]);
