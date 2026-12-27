# Integration changes (branch `integration/full-project`)

Date: 2026-12-26. This file lists every change made while joining the three members' work, so each member
can see what happened to their code and why. Nothing was pushed; teammates' branches were not changed.

## 1. How the branches were joined

| Step | Commit | What |
|---|---|---|
| SMTP | `8b5572c` | Optional real email sending (Member 1, before the merges) |
| Merge Member 2 | `6b53de4` | `origin/member2/inventory` merged with `--no-ff`, no conflicts |
| Merge Member 3 | `69270af` | `origin/feat/procurement-prisma-tx` (newest; contains `shuvro3/procurement-finance`) merged with `--no-ff`; `app.module.ts` conflict solved by keeping all modules |
| Schema | `ce6b338` | One database schema for all three parts + additive migration |
| API | `c604d73` | Inventory and procurement services wired into one ledger |
| Web + seed | `d0079c9` | New pages, live dashboard, demo inventory seed |
| Test | `1e9bb8c` | Allocate case added to the integration test |

## 2. Problems found and confirmed (before fixing)

| # | Problem | How it was confirmed |
|---|---|---|
| I-1 | Prisma client could not be generated: 10 errors (missing relations to `Organization`) | `prisma generate` failed after the merge |
| I-2 | Member 3's models used cuid ids and no relations; the rest of the API uses UUIDs and `IdParam()` | Read `procurement.prisma` |
| I-3 | Child rows (transfer, sales, return, count lines) had no `organizationId`, and nested creates are not tenant-scoped | Tenant client only scopes top-level queries (D-rule in `FOR_TEAMMATES.md`) |
| I-4 | Ids from the request (product, warehouse) were not checked against the organization in nested creates | Read `sales.service.ts`, `transfers.service.ts` |
| I-5 | No row locks: two dispatches of the same order, or 10 orders for the last unit, could all succeed | Code review; now proven fixed by tests |
| I-6 | Dispatch reduced RESERVED but the ledger row showed a different balance; no cost was recorded | Read `sales.service.ts fulfill()` |
| I-7 | A short order threw an error; there was no documented backorder rule (BB-06) | Read `stock.service.ts reserveStock()` |
| I-8 | The requester could approve their own transfer; the counter could approve their own count | Read `approve()` in both services |
| I-9 | Returns were not checked against what was sold, and the sales order link was optional | Read `returns.service.ts` |
| I-10 | Order and return numbers came from `count() + 1` (two requests get the same number) | Read `generateOrderNumber()` |
| I-11 | Member 3's controller had no access decorators (AccessGuard refused every route) and took `organizationId` from the body | Read `procurement.controller.ts`; violates rule 1 |
| I-12 | A goods receipt created cost layers but did not add stock (BB-05 not possible) | Read `commitGrnReceipt()` |
| I-13 | Web pages called `/inventory/products/categories` (no such route) and asked for `pageSize=200` (API max 100) | Read the pages and the controller |
| I-14 | `/inventory/transfers` tab had no page; procurement and finance had only a placeholder; dashboard showed sample data | Opened the web app |
| I-15 | Plan-limit counters for products and warehouses were never registered | `GET /subscription` showed "not counted yet" |

## 3. Member 2 (inventory, warehouses, sales): what changed

The design was kept: same controllers and routes, same status names, `StockService` as the one place that
changes stock. Changes:

- **Schema** (`inventory.prisma`): `organizationId` on `TransferItem`, `SalesOrderItem`, `ReturnItem`,
  `ReconciliationLine`, `WarehouseBin`; relations to Member 3's tables; `CLOSED_SHORT` transfer status with
  `closedById`, `closedAt`, `discrepancyNote`; `SalesOrderItem.quantityBackordered`; `ReturnItem.salesOrderItemId`.
- **New helpers**: `stock/locks.ts` (row locks in a fixed order, race-safe document numbers),
  `stock/refs.ts` (ids from a request are looked up through the tenant client).
- **StockService**: `addStock` now creates FIFO cost layers; `removeStock` uses the oldest non-expired layers
  (Member 3's `calculateFifoIssue`) and records which layers were used; `reservable()` counts only stock backed
  by non-expired layers; `restoreConsumptions()` gives layers back with the original cost and date.
  Invariant (tested): cost layers = AVAILABLE + RESERVED for every product and warehouse.
- **Sales**: create reserves stock or refuses with a clear 409; `allowBackorder` reserves what is there and
  stores the rest; new `PATCH /inventory/sales/:id/allocate`; dispatch records a `CogsEntry` (revenue, FIFO
  cost, WAC cost); expired stock → 409 `EXPIRED_STOCK`.
- **Transfers**: requester cannot approve (403); new `reject` and `close-short` endpoints; partial receipt
  no longer writes a discrepancy on every receipt; layers move with the stock.
- **Returns**: `salesOrderId` and `salesOrderItemId` are required; quantity ≤ dispatched − already returned;
  restock goes back at the sold cost; negative `RETURN` cost entry.
- **Reconciliation**: creator cannot approve; surplus becomes a layer at average cost, shortage uses FIFO.
- **Products/warehouses**: plan-limit counters registered, creates go through `createWithinLimit`;
  categories endpoints; `pageSize` up to 200; audit entries.
- **Errors**: `NotFoundException`/`BadRequestException` in the reworked services replaced by the shared
  `Errors.*` (same `{error:{code,message,fields}}` shape everywhere).
- **Web**: new transfers page; returns form starts from a sales order; sales form has "Allow backorder" and an
  "Allocate arrived stock" action; alerts show field messages (`errorText`).

## 4. Member 3 (procurement, finance): what changed

The pure functions and their tests are **unchanged**: `calculateFifoIssue`, `calculateWacAfterReceipt`,
`calculateSuggestedReorder`, `derivePoStatus`, `planGrnReceipt`, `costing.spec.ts` (5 tests).

- **Schema** (`procurement.prisma`): UUID ids, active relations, `Supplier.isActive`, PO dates and creator,
  cost layer source/batch/expiry; new tables `CostLayerConsumption` and `CogsEntry`.
- **Security**: organization from the session only; all queries through `TenantPrismaService`;
  `@RequirePermissions('procurement.read' | 'procurement.manage' | 'finance.read')`; Zod bodies in
  `procurement.schemas.ts` (the old interface DTO files were removed: they carried `organizationId`).
- **New endpoints**: suppliers (list, create, update), PO list/get/create/issue/cancel, GRN, reorder
  suggestions, `GET /finance/valuation`, `GET /finance/profit`.
- **GRN** (`commitGrnReceipt`): in one transaction with a PO row lock: `planGrnReceipt` check, GRN row
  (number optional, duplicate → 409), stock via Member 2's `StockService`, cost layer, batch/expiry,
  new average cost (`calculateWacAfterReceipt` over all warehouses), PO lines and status.
- **Reorder**: `calculateSuggestedReorder` is called **without** `reservedStock`, because Member 2's
  AVAILABLE already excludes reserved units (subtracting again would double count).
- **CostingService.fetchFifoLayers** now takes `(productId, warehouseId, tx?)` and uses the tenant client.
- **Web**: purchase orders, suppliers, reorder suggestions, valuation & profit pages; dashboard widgets.

## 5. Member 1 (platform): what changed

- Optional SMTP sending (`MailerService`, console fallback, never blocks a request, fake transport in tests).
- `TENANT_MODELS` includes Member 3's models.
- Dashboard API returns live `widgets` (inventory, procurement, finance) only for users who may read them.
- Demo inventory seed (`seedInventoryDemo`) runs from `npm run db:seed` and the browser-test DB preparation.

## 6. Tests changed on purpose (behaviour changed by design)

| Test | Before | Now | Why |
|---|---|---|---|
| `scope-args.spec.ts` "refuses a model that is not registered" | used `'Product'` | uses `'UnregisteredModel'` | `Product` is now registered on purpose; the check itself is the same |
| `limits-audit.e2e-spec.ts` | test-only table `LimitTestItem` with stand-in counters | real `Warehouse`/`Product` tables and the real counters; one new HTTP case for a 3rd warehouse on Starter | the stand-in was only needed until Member 2's tables existed |
| `dashboard-ui.spec.ts` "sample widgets" | expected "Sample data" labels | expects live widgets and no "Sample data" | sample widgets replaced by real data |
| `dashboard-ui.spec.ts` "teammates' module pages" | expected the placeholder text | expects the real Products and Purchase orders pages | placeholders replaced |

No test was deleted, skipped or weakened.

## 7. New tests

- `apps/api/test/integration.e2e-spec.ts` (18): full chain with 7 roles, BB-04, 05, 06, 07, 08, 10, 11, 12, 13,
  10 parallel orders for the last unit, parallel duplicate dispatch and GRN, cross-tenant, layer invariant.
- `apps/api/test/seed.e2e-spec.ts` (+1): demo inventory seed numbers, idempotent, invariant.
- `apps/web/e2e/integration.spec.ts` (5): purchase → stock, BB-10 + sale → profit, BB-06, transfer with two
  users, phone layout.

## 8. Known simplifications (see `docs/REMAINING_WORK.md`)

- Product dropdowns load up to 200 products (no searchable select yet).
- WAC is one average per product across warehouses; returns and transfers do not change it.
- Manual stock adjustment does not go through the approval workflow yet.
- Profit by month is grouped in the API from the cost entries of the last 6 months.
