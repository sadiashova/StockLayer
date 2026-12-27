# API reference (platform: Member 1 · inventory: Member 2 · procurement and finance: Member 3)

- Base URL: `/api/v1` (through the web origin in the browser, e.g. `https://<domain>/api/v1`).
- Interactive docs (Swagger/OpenAPI): `http://localhost:4000/api/docs` when the API runs.
- Format: JSON. Ids are UUIDs; a malformed id returns 404.
- Auth: `sl_session` httpOnly cookie, set by login/register/accept-invite.
- CSRF: every POST/PUT/PATCH/DELETE needs header `x-csrf-token` equal to the `sl_csrf` cookie
  (get it from `GET /auth/csrf`).
- Every response has an `x-request-id` header.

## Access legend

`Public` = no login · `Auth` = any logged-in user (also the Super Admin) · `perm` = organization user with that permission (Super Admins are refused, security rule 9) ·
`SA` = Super Admin only · `RO✓` = still allowed when the subscription is read-only (trial ended).
Any route without one of these is denied (deny by default).

## Endpoints

| Method | Path | Access | Purpose |
|---|---|---|---|
| GET | `/health` | Public | Liveness + database check |
| GET | `/auth/csrf` | Public | Issue the CSRF cookie/token |
| POST | `/auth/register` | Public | Create organization, owner, settings, roles, 14-day trial (BB-01/02) |
| POST | `/auth/login` | Public | Log in; same error for wrong email or password; rate-limited (BB-03) |
| POST | `/auth/logout` | Public, RO✓ | Revoke the session |
| GET | `/auth/me` | Auth | Current user, organization, role, permissions, subscription summary |
| POST | `/auth/accept-invite` | Public | Set password from an invite link |
| POST | `/auth/password-reset/request` | Public | Always 204; max 3 links per account per hour |
| POST | `/auth/password-reset/confirm` | Public | Set a new password with a one-time link; revokes all sessions |
| POST | `/auth/verify-email/confirm` | Public, RO✓ | Verify email with a one-time link |
| POST | `/account/verify-email` | Auth, RO✓ | Send a new verification link (max 5 per hour) |
| POST | `/account/password` | Auth, RO✓ | Change password (needs the current one); revokes other sessions |
| GET | `/account/activity` | Auth | Own login history and own audit actions |
| GET | `/organization` | `org.settings.read` | Organization profile and settings |
| PATCH | `/organization` | `org.settings.update` | Update profile and settings |
| GET | `/organization/order-tax` | `dashboard.read` | `{ taxRatePercent }` for the order forms (D95) |
| GET | `/users` | `users.read` | Paginated list; search, status, role, sort |
| GET | `/users/:id` | `users.read` | One user (404 for another tenant's id) |
| POST | `/users` | `users.manage` | Invite a user (plan limit checked, BB-09) |
| PATCH | `/users/:id` | `users.manage` | Change name |
| PATCH | `/users/:id/role` | `users.manage` | Change role (rank/permission rules, last Owner kept) |
| PATCH | `/users/:id/status` | `users.manage` | Activate/deactivate (deactivation revokes sessions) |
| POST | `/users/:id/unlock` | `users.manage` | Clear a login lock |
| POST | `/users/:id/resend-invite` | `users.manage` | New invite link |
| DELETE | `/users/:id` | `users.manage` | Delete a pending invitation only |
| GET | `/security/failed-logins` | `users.manage` | Failed logins and locks of the own organization's users |
| GET | `/roles` | `roles.read` | Roles with permissions and which ones the caller may assign |
| GET | `/subscription` | `subscription.read` | Plan, status, usage vs. limits, plans to compare |
| POST | `/subscription/demo-payment` | `subscription.manage`, RO✓ | Labelled demo payment (TRIALING/EXPIRED → ACTIVE for 30 days) |
| POST | `/subscription/change-plan` | `subscription.manage` | Upgrade now or schedule a downgrade at period end |
| DELETE | `/subscription/pending-change` | `subscription.manage` | Cancel a scheduled downgrade |
| GET | `/audit-logs` | `audit.read` | Filter by action, outcome, actor, entity, date range (Asia/Dhaka days) |
| GET | `/dashboard?range&from&to` | `dashboard.read` | `range`: `today`, `7d`, `30d` (default), `month`, `custom` (with `from`, `to`, at most 366 days). Tiles; `recentActivity` and `activityCount` only with `audit.read`; `period` says which days were used (D96) |
| GET | `/approvals/types` | `approvals.request` | Registered approval types |
| GET | `/approvals/types/:type/options` | `approvals.request` | Choices for a request form (names and ids only) |
| GET | `/approvals` | `approvals.request` | Approvers see all; others see their own |
| POST | `/approvals` | `approvals.request` | Create a request `{ type, payload, reason }` |
| POST | `/approvals/:id/decision` | `approvals.decide` (+ type permission) | Approve/deny; never your own request; race-safe |
| POST | `/approvals/:id/cancel` | `approvals.request` | Requester cancels a pending request |
| GET | `/reports/user-activity?from&to` | `reports.read` | Logins, failures and actions per user |
| GET | `/reports/subscription-usage` | `reports.read` | Usage vs. limits and plan history |
| GET | `/audit-logs/export`, `/reports/user-activity/export`, `/reports/subscription-usage/export` | same as the page | CSV of the same report (D84) |
| GET | `/admin/overview` | SA | Platform tiles |
| GET | `/admin/organizations` | SA | All organizations with plan, status, users |
| POST | `/admin/organizations/:id/suspend` | SA | Suspend with `{ reason }`; revokes its sessions; audited |
| POST | `/admin/organizations/:id/reactivate` | SA | Reactivate; audited |
| GET | `/admin/failed-logins` | SA | Failed logins across the platform |

## Inventory, warehouses and sales (Member 2, integrated)

All stock writes run in one transaction with row locks (document first, then products) and keep the cost layers in step (D67–D69).

| Method | Path | Access | Purpose |
|---|---|---|---|
| GET | `/inventory/products?search&categoryId&status&page&pageSize` | `inventory.read` | Paged list (pageSize ≤ 200); empty list for no match (BB-11) |
| GET / POST | `/inventory/products/categories` | `inventory.read` / `inventory.manage` | List / create categories |
| GET | `/inventory/products/:id` | `inventory.read` | Product with balances and batches |
| POST | `/inventory/products` | `inventory.manage` | Create; plan limit `products` (BB-09); an empty SKU is made automatically (D86) |
| PUT | `/inventory/products/:id/units` | `inventory.manage` | Bigger units, e.g. `{ units: [{ name: "carton", factor: 24 }] }` (D87) |
| PATCH | `/inventory/products/:id`, `/:id/status` | `inventory.manage` | Edit; status (re-activating a discontinued product needs a free place) |
| DELETE | `/inventory/products/:id` | `inventory.manage` | Only without movements (409 `PRODUCT_IN_USE`) |
| GET | `/inventory/warehouses/:id` | `inventory.read` | One warehouse |
| GET / POST | `/inventory/warehouses` | `inventory.read` / `warehouses.manage` | List / create (plan limit `warehouses`) |
| PATCH | `/inventory/warehouses/:id`, `/:id/deactivate` | `warehouses.manage` | Edit; deactivate only when empty |
| GET | `/inventory/stock/balances?productId&warehouseId` | `inventory.read` | Balances by quality |
| GET | `/inventory/stock/balances/export` | `inventory.read` | CSV of the balances |
| GET | `/inventory/stock/in-transit` | `inventory.read` | Dispatched and not received yet (D88) |
| GET | `/inventory/stock/movements`, `/products/:id/history` | `inventory.read` | Ledger |
| GET | `/inventory/stock/low-stock` | `inventory.read` | Products at or below the minimum, per warehouse limit (BB-07, D91) |
| POST | `/inventory/stock/adjust` | `stock.adjust` | `{ productId, warehouseId, quantityChange ≠ 0, unitCost?, note? }`; below zero → 409 (BB-12); a large change becomes an approval request (D83) |
| GET / POST | `/inventory/transfers` | `inventory.read` / `inventory.manage` | List (status filter) / request |
| PATCH | `/inventory/transfers/:id/approve`, `/reject` | `transfers.approve` | Not by the requester (403) |
| PATCH | `/inventory/transfers/:id/dispatch` | `inventory.manage` | Stock + layers leave the source; twice → 409 |
| PATCH | `/inventory/transfers/:id/receive` | `inventory.manage` | `{ items: [{ transferItemId, quantityReceived }] }`, partial allowed |
| PATCH | `/inventory/transfers/:id/close-short` | `transfers.approve` | `{ note }` → `CLOSED_SHORT` with discrepancy per line |
| GET / POST | `/inventory/sales` | `sales.read` / `sales.manage` | List / create and reserve; short → 409 unless `allowBackorder` (BB-06) |
| PATCH | `/inventory/sales/:id/allocate` | `sales.manage` | Reserve stock for backordered lines |
| PATCH | `/inventory/sales/:id/fulfill` | `sales.manage` | Dispatch (partial allowed); FIFO + WAC COGS; expired → 409 `EXPIRED_STOCK` (BB-08) |
| PATCH | `/inventory/sales/:id/cancel` | `sales.manage` | Releases reservations |
| GET / POST | `/inventory/returns` | `inventory.read` / `sales.manage` | `{ salesOrderId, items: [{ salesOrderItemId, quantityReturned }] }`; more than sold → 409 |
| PATCH | `/inventory/returns/:id/inspect` | `inventory.manage` | Each line: `AVAILABLE` (restock at sold cost), `DAMAGED`, `QUARANTINED` |
| GET / POST | `/inventory/reconciliation` | `inventory.read` / `stock.adjust` | Count with variance |
| GET | `/inventory/reports/summary`, `/expiry` (+ `/export`) | `inventory.read` | Inventory summary; expired and near-expiry batches (D89) |
| GET | `/inventory/reports/sales` (+ `/export`) | `sales.read` | Sales by product, customer, warehouse or day |
| PATCH | `/inventory/reconciliation/:id/approve`, `/reject` | `stock.adjust` | Not by the creator (403); applies the variance |

## Procurement and finance (Member 3, integrated)

| Method | Path | Access | Purpose |
|---|---|---|---|
| GET / POST | `/procurement/suppliers` | `procurement.read` / `procurement.manage` | List / create (name unique per organization) |
| PATCH | `/procurement/suppliers/:id` | `procurement.manage` | Edit or deactivate |
| GET | `/procurement/purchase-orders?status` | `procurement.read` | List |
| GET | `/procurement/purchase-orders/:id` | `procurement.read` | Lines and goods receipts |
| POST | `/procurement/purchase-orders` | `procurement.manage` | Draft PO; `poNumber` optional (auto `PO-YYYY-00001`) |
| PATCH | `/procurement/purchase-orders/:id/issue`, `/cancel` | `procurement.manage` | Issue a draft; cancel before any receipt |
| POST | `/procurement/purchase-orders/:id/grn` | `procurement.manage` | Receive (partial/full, BB-05): stock, cost layer, batch/expiry, new WAC in one transaction; over-receipt → 400; used number or closed PO → 409 |
| GET | `/procurement/reorder-suggestions` | `procurement.read` | Low-stock products with suggested quantity, per warehouse limit (D91) |
| GET / PUT | `/procurement/reorder-rules` | `procurement.read` / `inventory.manage` | Limits per product and warehouse; PUT adds or changes one |
| DELETE | `/procurement/reorder-rules/:id` | `inventory.manage` | Back to the product's own limits |
| GET | `/procurement/purchase-returns/receipts?supplierId` | `procurement.read` | Goods receipts with what can still be sent back |
| GET / POST | `/procurement/purchase-returns` | `procurement.read` / `procurement.manage` | Send goods back: stock, cost layer, average cost and debt in one transaction (D94) |
| GET | `/procurement/reports/purchases`, `/suppliers`, `/low-stock`, `/analysis`, `/aging`, `/dead-stock` (+ `/export`) | `procurement.read` | Reports; paid and owed columns only with `finance.read` |
| GET | `/procurement/reports/financial`, `/profitability` (+ `/export`) | `finance.read` | Financial summary with holding cost (D92); profit per product and warehouse |
| POST | `/procurement/costing/fifo`, `/wac`, `/reorder-suggestion` | `procurement.read` | Stateless calculators |
| GET | `/finance/payables` | `finance.read` | Received, sent back, paid and owed per supplier (D93) |
| GET | `/finance/payables/statement?supplierId` (+ `/export`) | `finance.read` | Account statement of one supplier |
| GET / POST | `/finance/payments` | `finance.read` / `finance.manage` | Payment history / record a payment; above the debt → 409 `PAYMENT_TOO_HIGH` |
| PATCH | `/finance/payments/:id/void` | `finance.manage` | Void a wrong payment with a reason |
| GET | `/finance/valuation/export`, `/finance/profit/export` | `finance.read` | CSV |
| GET | `/finance/valuation` | `finance.read` | FIFO value next to WAC value per product and warehouse (BB-10) |
| GET | `/finance/profit?from&to` | `finance.read` | Revenue, COGS (FIFO, WAC), gross profit and margin; returns subtracted |

Sales and purchase orders contain `subtotal`, `taxRatePercent`, `taxAmount` and `total`. The server calculates them when the order
is created; a tax value from the client is not used. Supplier debts count received goods with tax; valuation and profit are without tax.

`GET /dashboard` also returns `widgets.inventory`, `widgets.sales`, `widgets.procurement` and `widgets.finance` (each `null` without
the read permission). Only `sales` and `finance` follow the period; `inventory` and `procurement` show the position now.

## Error format

```json
{ "error": { "code": "PLAN_LIMIT_REACHED", "message": "Your Starter plan allows 3 users and you have 3. Upgrade your plan to add more users.", "fields": {} }, "requestId": "6f1c…" }
```

| HTTP | Typical codes |
|---|---|
| 400 | `VALIDATION_FAILED` (with `fields`), `BAD_REQUEST` |
| 401 | `AUTH_REQUIRED`, `INVALID_CREDENTIALS` |
| 403 | `FORBIDDEN`, `CSRF_INVALID`, `PLAN_LIMIT_REACHED`, `SUBSCRIPTION_READ_ONLY`, `ORG_SUSPENDED`, `ACCOUNT_DEACTIVATED`, `LAST_OWNER` |
| 404 | `NOT_FOUND` (also for other tenants' records and malformed ids) |
| 409 | `ORG_EMAIL_TAKEN`, `ALREADY_EXISTS`, `SAME_PLAN`, `ALREADY_ACTIVE`, `INSUFFICIENT_STOCK`, `EXPIRED_STOCK`, `PRODUCT_IN_USE`, `PAYMENT_TOO_HIGH` |
| 429 | `TOO_MANY_ATTEMPTS` (login), `TOO_MANY_REQUESTS` (public endpoints, D82; with a `Retry-After` header) |
| 500 | `INTERNAL_ERROR` (general message only; details in the server log with the request id) |
