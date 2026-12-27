# Functional requirements (FRS) and traceability

Each requirement links to the page or endpoint that does it, and to a test. Test files:
API end-to-end in `apps/api/test/`, unit tests (`*.spec.ts`) in `apps/api/src/`, browser tests in `apps/web/e2e/`
(marked "web"). **Built** = works and is tested. **Partly** = a part is missing (named). **Planned** = only a plan in
`docs/OPTIONAL_FEATURES_PLAN.md` (section number given).

## A. Organizations and subscription (Member 1)

| ID | Requirement | Feature | Test | Status |
|---|---|---|---|---|
| FR-A01 | A new organization registers with name, owner, business type and settings; a used email is refused | `/register` | `auth.e2e-spec.ts` BB-01, BB-02 | Built |
| FR-A02 | Settings: currency, time zone, date format, tax, default unit | `/settings` | `users.e2e-spec.ts` "organization settings: validation errors are per field"; `tax.e2e-spec.ts` | Built (one tax rate per organization) |
| FR-A03 | Own logo and colour | – | – | Planned (1) |
| FR-A04 | Compare plans with their limits | `/subscription` | `limits-audit.spec.ts` web "subscription page shows usage against limits and the plan comparison" | Built |
| FR-A05 | 14-day trial, reminder, then read-only until (demo) payment | Banner, `/subscription` | `phase6.e2e-spec.ts` "an ended trial becomes read-only" | Built (demo payment) |
| FR-A06 | Limits for users, warehouses and products, with a clear message | All create forms | `limits-audit.e2e-spec.ts` BB-09 | Built |
| FR-A07 | Upgrade at once; downgrade at the end of the period | `/subscription` | `phase6.e2e-spec.ts` "upgrade is immediate; downgrade waits for the end of the period" | Built |
| FR-A08 | Data of organizations is separated | Tenant data layer | `tenancy.e2e-spec.ts`, `integration.e2e-spec.ts` BB-13 | Built |
| FR-A09 | Suspend and reactivate, with reason and history | `/admin` | `phase6.e2e-spec.ts` "suspending blocks every user"; `phase6.spec.ts` web BB-15 | Built |
| FR-A10 | Super Admin sees organizations, plans and usage | `/admin` | `phase6.e2e-spec.ts` "overview and organization list work across tenants" | Built |

## B. Users and security (Member 1)

| ID | Requirement | Feature | Test | Status |
|---|---|---|---|---|
| FR-B01 | Login and logout; the message does not say which part was wrong | `/login` | `auth.e2e-spec.ts` BB-03 | Built |
| FR-B02 | Password reset with a link that works once | `/forgot-password` | `phase6.e2e-spec.ts` "reset link works once" | Built |
| FR-B03 | Email verification and invitation by link | `/verify-email`, `/accept-invite` | `platform-extra.e2e-spec.ts` "email verification", "invitation" | Built |
| FR-B04 | Eight roles; each action needs a permission on the server | `/roles` | `users.e2e-spec.ts` BB-04, `integration.e2e-spec.ts` BB-04 | Built |
| FR-B05 | Nobody gives a role above their own; one owner always stays | `/users` | `users.e2e-spec.ts` "the last Owner is protected" | Built |
| FR-B06 | Own roles | – | – | Planned (2) |
| FR-B07 | Restricted actions need approval by another person | `/approvals` | `phase6.e2e-spec.ts` "no self-approval" | Built |
| FR-B08 | Successful and failed critical actions are logged | `/audit` | `limits-audit.e2e-spec.ts` "a failed action is still logged"; `audit.service.spec.ts` | Built |
| FR-B09 | Session control, account lock, failed-login list, own activity | `/account`, `/users` | `phase6.e2e-spec.ts` "an admin can unlock a user"; `auth.e2e-spec.ts` "blocks the 6th attempt" | Built |
| FR-B10 | Limits for requests without login | Public endpoints | `platform-extra.e2e-spec.ts` "registration: refused above the limit" | Built |

## C. Products and stock (Member 2)

| ID | Requirement | Feature | Test | Status |
|---|---|---|---|---|
| FR-C01 | Products with category, subcategory, cost, price and status | `/inventory/products` | `integration.e2e-spec.ts` BB-11 and "setup"; `inventory-extra.e2e-spec.ts` | Built |
| FR-C02 | A readable, unique SKU is made when the field is empty | Product form | `sku.spec.ts`; `inventory-extra.e2e-spec.ts` "stays unique when 8 products" | Built |
| FR-C03 | Bigger units such as carton and box | Product form, order forms | `units.spec.ts`; `inventory-extra.e2e-spec.ts` "purchase in cartons" | Built |
| FR-C04 | Batch number and expiry date | Goods receipt | `integration.e2e-spec.ts` BB-08; `expiry.spec.ts` | Built |
| FR-C05 | Stock changes are checked; large ones need approval | `/inventory/stock` | `integration.e2e-spec.ts` BB-12; `platform-extra.e2e-spec.ts` "above the unit limit becomes a request" | Built |
| FR-C06 | Every movement is in a ledger | Movements | `integration.e2e-spec.ts` "invariant" | Built |
| FR-C07 | Separate numbers for available, reserved, damaged, quarantined and expired | `/inventory/stock` | `sales.service.spec.ts`; `integration.e2e-spec.ts` "return: limited to what was dispatched" | Built |
| FR-C08 | Goods in transit are their own number | `/inventory/stock` | `inventory-extra.e2e-spec.ts` "in transit" | Built |
| FR-C09 | Images and variants | – | – | Planned (8, 9) |
| FR-C10 | Barcode or QR | – | – | Planned (7) |
| FR-C11 | Serial numbers | – | – | Planned (6) |
| FR-C12 | CSV import; CSV export | Export buttons | `platform-extra.e2e-spec.ts` "all other exports" | Partly: export built, import planned (10) |

## D. Warehouses and orders (Member 2)

| ID | Requirement | Feature | Test | Status |
|---|---|---|---|---|
| FR-D01 | Several warehouses with their own stock | `/inventory/warehouses` | `inventory-extra.e2e-spec.ts` "warehouse: read, rename"; `warehouses.service.spec.ts` | Built |
| FR-D02 | Bins | – | – | Planned (5) |
| FR-D03 | Transfer: request, approval by another person, dispatch, partial receipt | `/inventory/transfers` | `integration.e2e-spec.ts` "transfer: requester cannot approve" | Built |
| FR-D04 | Missing units of a transfer are closed with a note | Close short | the same test | Built |
| FR-D05 | Reservation cannot take more than there is, also at the same moment | `/inventory/sales` | `integration.e2e-spec.ts` BB-06, "race: 10 parallel orders"; `sales.service.spec.ts` | Built |
| FR-D06 | Partial delivery | Dispatch | `integration.e2e-spec.ts` "sale of 150" | Built |
| FR-D07 | Backorder and later allocation | Order form, Allocate | `integration.e2e-spec.ts` BB-06 | Built |
| FR-D08 | Return, inspection, then restock, quarantine or damage | `/inventory/returns` | `integration.e2e-spec.ts` "return: limited to what was dispatched" | Built |
| FR-D09 | Stock count, difference, approval by another person | `/inventory/reconciliation` | `integration.e2e-spec.ts` "stock count: the counter cannot approve" | Built |
| FR-D10 | Picking and packing status | – | – | Planned (11) |
| FR-D11 | Expired batches cannot be sent out | Dispatch | `integration.e2e-spec.ts` BB-08; `sales.service.spec.ts` | Built |

## E. Purchasing (Member 3)

| ID | Requirement | Feature | Test | Status |
|---|---|---|---|---|
| FR-E01 | Suppliers with contacts; purchase and return history | `/procurement/suppliers`, supplier report | `integration.e2e-spec.ts` "setup"; `procurement-extra.e2e-spec.ts` "purchases and suppliers" | Built |
| FR-E02 | Purchase order: draft, issue, cancel | `/procurement/purchase-orders` | `integration.e2e-spec.ts` BB-05 | Built |
| FR-E03 | Receive a part; never more than ordered; never the same receipt twice | Receive goods | `grn-planner.spec.ts`; `integration.e2e-spec.ts` BB-05, "race: the same goods receipt" | Built |
| FR-E04 | Send goods back to the supplier | `/procurement/returns` | `procurement-extra.e2e-spec.ts` "lowers stock, the cost layer" | Built |
| FR-E05 | Payments, history and what is owed; no overpayment | `/procurement/payments` | `procurement-extra.e2e-spec.ts` "two payments at the same time" | Built |
| FR-E06 | Purchase requisition and RFQ | – | – | Planned (13) |
| FR-E07 | Compare suppliers with a score | – | – | Planned (12) |

## F. Intelligence (Member 3, expiry: Member 2)

| ID | Requirement | Feature | Test | Status |
|---|---|---|---|---|
| FR-F01 | Low-stock signal at the minimum | Dashboard, stock page | `integration.e2e-spec.ts` BB-07 | Built |
| FR-F02 | Suggested order; limits per product and warehouse | `/procurement/reorder` | `procurement-extra.e2e-spec.ts` "a rule counts for its warehouse alone" | Built |
| FR-F03 | Fast and slow movers, dead stock | Stock analysis, Dead stock | `analysis.spec.ts` | Built |
| FR-F04 | Aging 0–30, 31–60, 61–90, 91–180, over 180 days | Stock aging | `analysis.spec.ts` "aging buckets at their edges" | Built |
| FR-F05 | Overstock and stockout risk | Stock analysis | `analysis.spec.ts` "stockout risk limits" | Built |
| FR-F06 | Expired and near-expiry batches with value | Expiry report | `inventory-extra.e2e-spec.ts` "expiry: expired and near-expiry batches" | Built |
| FR-F07 | Demand forecast | – | – | Planned (14) |

## G. Finance (Member 3)

| ID | Requirement | Feature | Test | Status |
|---|---|---|---|---|
| FR-G01 | FIFO value and cost from receipt layers | Valuation | `costing.spec.ts`; `integration.e2e-spec.ts` "sale of 150" | Built |
| FR-G02 | Weighted average after each receipt | Valuation | `costing.spec.ts`; `integration.e2e-spec.ts` "average cost becomes ৳110" | Built |
| FR-G03 | Cost of goods sold and gross profit | Profit | `integration.e2e-spec.ts` BB-10 | Built |
| FR-G04 | Value and profit per product and warehouse | Valuation, Profitability | `procurement-extra.e2e-spec.ts` "profitability and the financial summary agree" | Built |
| FR-G05 | Holding cost with a stated assumption (20% a year) | Financial summary | the same test | Built |
| FR-G06 | Returns change stock and finance correctly | Returns | `integration.e2e-spec.ts` "return: limited"; `analysis.spec.ts` "is the reverse of the receipt" | Built |

## H. Dashboard and reports (all)

| ID | Requirement | Feature | Test | Status |
|---|---|---|---|---|
| FR-H01 | Dashboard with live numbers, by permission | `/dashboard` | `dashboard.e2e-spec.ts`; `dashboard-ui.spec.ts` web; `tax-dashboard.spec.ts` web | Built, with a period filter |
| FR-H02 | Inventory, sales and expiry reports | `/inventory/reports` | `inventory-extra.e2e-spec.ts` "sales: by product" | Built |
| FR-H03 | Purchase, supplier, low-stock, aging, dead-stock, financial and profit reports | `/procurement/reports` | `procurement-extra.e2e-spec.ts`; `procurement-extra.spec.ts` web | Built |
| FR-H04 | User activity and subscription usage | `/reports` | `phase6.e2e-spec.ts` "user activity report" | Built |
| FR-H05 | Export with time and filters | Export CSV | `csv.spec.ts`; `platform-extra.e2e-spec.ts` "has the time, the filters and safe cells" | Partly: CSV built, PDF planned (4) |
| FR-H06 | Show or hide widgets | – | – | Planned (3) |
