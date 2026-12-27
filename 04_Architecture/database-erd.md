# Database design and ERD (all three parts)

Database: PostgreSQL. Schema files: `apps/api/prisma/schema/platform.prisma` (Member 1),
`inventory.prisma` (Member 2), `procurement.prisma` (Member 3). Migrations: `apps/api/prisma/migrations`
(first: `20261224190133_platform_init`; inventory + procurement: `20261226090000_inventory_procurement`; units: `20261227090000_product_units`; payments and purchase returns: `20261227120000_supplier_payments_returns`; all additive). All ids are UUIDs.

## 1. ERD

```mermaid
erDiagram
  Organization ||--o| OrganizationSettings : has
  Organization ||--o{ User : employs
  Organization ||--o{ Role : defines
  Organization ||--o| Subscription : has
  Organization ||--o{ AuditLog : records
  Organization ||--o{ ApprovalRequest : owns
  Role ||--o{ User : "assigned to"
  Role ||--o{ RolePermission : grants
  Permission ||--o{ RolePermission : "is granted by"
  Plan ||--o{ Subscription : "current plan"
  Plan ||--o{ Subscription : "pending plan"
  User ||--o{ Session : "logs in with"
  User ||--o{ UserToken : "receives links"
  User ||--o{ AuditLog : "acts in"
  User ||--o{ ApprovalRequest : requests
  User ||--o{ ApprovalRequest : decides

  Organization {
    uuid id PK
    string name
    string email UK
    enum businessType
    enum status "ACTIVE | SUSPENDED"
    datetime suspendedAt
    string suspendedReason
  }
  OrganizationSettings {
    uuid id PK
    uuid organizationId FK,UK
    string currency "BDT"
    string timezone "Asia/Dhaka"
    string dateFormat "DD/MM/YYYY"
    bool taxEnabled
    decimal taxRatePercent
    string defaultUnit
  }
  User {
    uuid id PK
    uuid organizationId FK "null for Super Admin"
    string email UK
    string passwordHash "Argon2id, null while invited"
    uuid roleId FK
    bool isSuperAdmin
    enum status "INVITED | ACTIVE | DEACTIVATED"
    datetime emailVerifiedAt
    int failedLoginCount
    datetime lockedUntil
  }
  Role {
    uuid id PK
    uuid organizationId FK
    string key "UK with organizationId"
    string name
    int rank
    bool isSystem
  }
  Permission {
    uuid id PK
    string key UK
  }
  RolePermission {
    uuid roleId PK,FK
    uuid permissionId PK,FK
  }
  Plan {
    uuid id PK
    string code UK
    int priceMonthlyBdt
    int maxUsers
    int maxWarehouses
    int maxProducts
  }
  Subscription {
    uuid id PK
    uuid organizationId FK,UK
    uuid planId FK
    enum status "TRIALING | ACTIVE | EXPIRED"
    datetime trialEndsAt
    datetime currentPeriodEnd
    uuid pendingPlanId FK
    datetime pendingEffectiveAt
  }
  Session {
    uuid id PK
    uuid userId FK
    string tokenHash UK "SHA-256"
    datetime expiresAt
    datetime revokedAt
  }
  UserToken {
    uuid id PK
    uuid userId FK
    enum purpose "INVITE | PASSWORD_RESET | EMAIL_VERIFICATION"
    string tokenHash UK
    datetime expiresAt
    datetime usedAt
  }
  LoginAttempt {
    uuid id PK
    string email
    uuid userId
    string ip
    bool success
    string reason
  }
  AuditLog {
    uuid id PK
    uuid organizationId FK
    uuid actorUserId FK
    string action
    enum outcome "SUCCESS | FAILURE"
    json metadata
    string requestId
  }
  ApprovalRequest {
    uuid id PK
    uuid organizationId FK
    string type
    json payload
    enum status "PENDING | APPROVED | DENIED | CANCELLED"
    uuid requestedById FK
    uuid decidedById FK
    string executionError
  }
```

### Inventory and procurement (integrated, 2026-12-26)

Every table below also has `organizationId` → `Organization` (omitted from the diagram for readability).

```mermaid
erDiagram
  Category ||--o{ Product : groups
  Product ||--o{ ProductBatch : "has batches"
  Product ||--o{ ProductUnit : "bigger units"
  Product ||--o{ ReorderRule : "limits per"
  Warehouse ||--o{ ReorderRule : "limits in"
  Warehouse ||--o{ StockBalance : holds
  Product ||--o{ StockBalance : "per quality"
  Product ||--o{ StockMovement : ledger
  Warehouse ||--o{ StockTransfer : "from / to"
  StockTransfer ||--o{ TransferItem : lines
  SalesOrder ||--o{ SalesOrderItem : lines
  SalesOrder ||--o{ ProductReturn : "returned from"
  ProductReturn ||--o{ ReturnItem : lines
  SalesOrderItem ||--o{ ReturnItem : "is returned by"
  StockReconciliation ||--o{ ReconciliationLine : lines
  Supplier ||--o{ PurchaseOrder : supplies
  PurchaseOrder ||--o{ PurchaseOrderItem : lines
  PurchaseOrder ||--o{ GoodsReceiptNote : "received by"
  GoodsReceiptNote ||--o{ CostLayer : creates
  ProductBatch ||--o{ CostLayer : "batch / expiry"
  Supplier ||--o{ SupplierPayment : "is paid by"
  Supplier ||--o{ PurchaseReturn : "takes back"
  GoodsReceiptNote ||--o{ PurchaseReturn : "returned from"
  PurchaseReturn ||--o{ PurchaseReturnItem : lines
  CostLayer ||--o{ PurchaseReturnItem : "exact layer"
  CostLayer ||--o{ CostLayerConsumption : "used by"
  SalesOrderItem ||--o{ CogsEntry : "revenue and cost"
  CostLayer {
    uuid id PK
    uuid productId FK
    uuid warehouseId FK
    enum source "GRN | TRANSFER_IN | RETURN | ADJUSTMENT"
    decimal receivedQty
    decimal remainingQty
    decimal unitCost
    datetime receivedAt "FIFO order"
    datetime expiresAt "BB-08"
  }
  CostLayerConsumption {
    uuid costLayerId FK
    enum reason "SALE | TRANSFER_OUT | ADJUSTMENT | PURCHASE_RETURN"
    string referenceId "order line / transfer line / movement"
    decimal quantity
    decimal restoredQty "given back"
    decimal unitCost
  }
  ProductUnit {
    uuid productId FK
    string name "UK with productId"
    decimal factor "base units in one, above 1"
  }
  ReorderRule {
    uuid productId FK "UK with warehouseId"
    uuid warehouseId FK
    decimal minStock
    decimal maxStock
  }
  SupplierPayment {
    uuid id PK
    string paymentNumber "UK per organization"
    uuid supplierId FK
    decimal amount "2 decimals"
    enum method
    datetime paidAt
    datetime voidedAt "null = counts"
    string voidReason
  }
  PurchaseReturn {
    uuid id PK
    string returnNumber "UK per organization"
    uuid supplierId FK
    uuid goodsReceiptNoteId FK
    uuid warehouseId FK
    string reason
  }
  PurchaseReturnItem {
    uuid purchaseReturnId FK
    uuid productId FK
    uuid costLayerId FK
    decimal quantity
    decimal unitCost "cost of the layer"
  }
  CogsEntry {
    enum kind "SALE | RETURN"
    uuid salesOrderItemId FK
    decimal quantity
    decimal revenue
    decimal fifoCost
    decimal wacCost
  }
```

Key rules: `sum(CostLayer.remainingQty) = AVAILABLE + RESERVED` per product and warehouse (tested);
`Product.avgCostPerUnit` is the WAC; unique numbers per organization: `SalesOrder.orderNumber`,
`ProductReturn.returnNumber`, `PurchaseOrder.poNumber`, `GoodsReceiptNote.grnNumber`, `SupplierPayment.paymentNumber`, `PurchaseReturn.returnNumber`, `Product.sku`,
`Warehouse.code`, `Supplier.name`.
Calculated, never stored: goods in transit (D88), the amount owed to a supplier (D93), stock analysis (D92).

## 2. Table groups

| Group | Tables | Access |
|---|---|---|
| **Tenant-owned** (have `organizationId`, registered in `TENANT_MODELS`) | OrganizationSettings, User, Role, Subscription, AuditLog, ApprovalRequest, all inventory tables (Member 2) and all procurement/finance tables (Member 3), including their line tables | Only through the tenant data layer, which adds the session's `organizationId` |
| **Global catalogues** (read-only for tenants) | Permission, Plan | Tenant layer allows reads, refuses writes |
| **Platform-only** | Session, UserToken, LoginAttempt, RolePermission | Only platform services with the unscoped client; the tenant layer refuses them |
| **Tenant root** | Organization | Tenant layer reads/updates only the own row; `status` and suspension fields cannot be changed there (only `/admin`) |

## 3. Integrity rules

- `Organization.email` and `User.email` are unique (stored lower-case, trimmed).
- `Role` is unique per `(organizationId, key)`; 8 system roles are copied from `ROLE_TEMPLATES` on registration.
- Deleting an organization cascades to its settings, users, roles, subscription, audit rows and approvals
  (no delete endpoint exists; suspension is used instead).
- `User.roleId` is `Restrict`: a role in use cannot be deleted.
- `AuditLog.actorUserId` is `SetNull`, so audit history survives if a user row is ever removed.
- Money is stored as `Int` BDT for plan prices and `Decimal(5,2)` for tax rates.
- `SalesOrder` and `PurchaseOrder` save `taxRatePercent` and `taxAmount` when they are created (migration `20261227180000_order_tax`),
  so a new rate changes no old order. The total is calculated: lines + `taxAmount` (D95).

## 4. Indexes (performance)

Every tenant table has an index that starts with `organizationId` (e.g. `User(organizationId, status)`,
`AuditLog(organizationId, createdAt)`, `ApprovalRequest(organizationId, status, createdAt)`). Login attempts are
indexed by `(email, createdAt)`, `(ip, createdAt)` and `(userId, createdAt)` for the rate-limit counts. Sessions are
looked up by the unique `tokenHash`.

## 5. Rules for Members 2 and 3 (see `docs/FOR_TEAMMATES.md`)

Every new tenant table needs `organizationId String` with a relation to `Organization`, an index starting with
`organizationId`, and an entry in `TENANT_MODELS` (a test fails if it is missing).
