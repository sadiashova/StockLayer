# Optional features: implementation plan (not built)

Status: **only planned**. Sections 1 to 4 come from Member 1's task list, 5 to 14 from Members 2 and 3. Nothing below exists in the code yet, except the CSV export named in section 4.
Each plan names the files to change, the steps, the security points and how to test it.

## 1. Organization branding (logo and brand colour)

- Data: `OrganizationSettings.logoUrl` and `brandColor` already exist in the schema (unused).
- API: extend `updateOrganizationSchema` with `brandColor` (`/^#[0-9a-f]{6}$/i`) and a logo upload endpoint
  `POST /organization/logo` (`org.settings.update`): accept PNG/JPEG/SVG-free images up to 200 KB, check the
  magic bytes (not only the extension), store under `uploads/<organizationId>/logo.<ext>` with a random name.
- Web: settings page section "Branding" with colour picker and file input; the app shell reads `brandColor`
  and sets `--primary` for that organization only, after checking contrast against `--surface` (WCAG AA 4.5:1);
  if contrast fails, keep the default colour and show a warning.
- Security: no SVG (script risk); files served with `Content-Type` from the stored type and
  `X-Content-Type-Options: nosniff`; one organization can never read another's path (id from the session).
- Tests: schema validation (bad colour), upload type/size limits, contrast fallback unit test, cross-tenant 404.

## 2. Custom roles

- Data: `Role.isSystem` already separates templates from custom roles.
- API: `POST /roles`, `PATCH /roles/:id`, `DELETE /roles/:id` with a new permission `roles.manage` (Owner, Admin).
  Rules: a custom role's permissions must be a subset of the creator's permissions and its rank must be lower
  than the creator's rank (reuse `canAssignRole`); system roles cannot be edited or deleted; a role in use
  cannot be deleted (409, "move its users first"); all changes audited.
- Web: roles page gets "New role" with a permission checklist grouped by area; matrix shows custom roles too.
- Tests: rank/permission subset rules, system role protection, delete-in-use, cross-tenant.

## 3. Dashboard widget customisation

- Data: new table `DashboardPreference (id, organizationId, userId, layout Json, updatedAt)` registered in
  `TENANT_MODELS`.
- API: `GET/PUT /dashboard/preferences` (`dashboard.read`), validated against the widget ids in the registry.
- Web: "Customise" mode on the dashboard: show/hide widgets and move them up/down with buttons (keyboard
  accessible; no drag-only interaction). Permission filtering still applies after the user's choice.
- Tests: unknown widget ids rejected, user A cannot read user B's preferences, hidden widget stays hidden.

## 4. PDF export (CSV export is built)

CSV export exists for every report (decision D84). PDF is not built.

- API: `GET .../export?format=pdf` from the same `ReportTable` object, made with a server-side library (e.g. `pdfkit`),
  with the organization name, filters, page numbers and the time in Asia/Dhaka. Needs a font with the ৳ sign.
- Security: same permission and audit entry as the CSV export; a limit of rows per file.
- Tests: file starts with `%PDF`, permission denied, other tenant's data absent.

# Member 2

## 5. Bins / locations inside a warehouse

- Data: `Bin (id, organizationId, warehouseId, code, isActive)`, unique `(warehouseId, code)`; optional `binId` on
  `CostLayer` and `StockMovement`. `StockBalance` stays per warehouse, so all present rules keep working.
- API: `GET/POST/PATCH /inventory/warehouses/:id/bins` (`inventory.manage`); optional `binId` when receiving goods;
  `POST /inventory/stock/move-bin` moves units of a layer between bins of one warehouse, without a cost change.
- Web: bin list on the warehouse page, bin column on stock and on the dispatch list.
- Rule: sum of a product's layers over all bins = warehouse stock. A bin with stock cannot be closed (409).
- Tests: move more than the bin holds, bin of another warehouse or tenant, the sum rule after a transfer.

## 6. Serial numbers

- Data: `Product.hasSerial`; `SerialNumber (id, organizationId, productId, serial, status, warehouseId, costLayerId,
  salesOrderItemId)`, unique `(organizationId, productId, serial)`.
- Flow: a goods receipt needs exactly one serial per unit; dispatch names the serials; a return checks that this
  serial was sold on that order. Quantity must be whole.
- Decision to make: with serials, the cost may be the cost of the exact unit (specific cost) instead of FIFO.
- Tests: duplicate serial, dispatch of a sold serial, two dispatches of one serial at once, wrong count of serials.

## 7. Barcode / QR code

- Data: `Product.barcode` (optional), unique per organization; a barcode per bigger unit later.
- Web: the product picker already searches on the server; add the barcode to that search. USB scanners type like a
  keyboard, so a focused search field is enough. Phone camera: the browser `BarcodeDetector` where it exists.
- Labels: a print page with a QR code of the SKU, made in the browser.
- Tests: unique per organization, the same code allowed in another organization, scan fills the product.
- Special scanner hardware is out of scope in the brief.

## 8. Product images

- Data: `ProductImage (id, organizationId, productId, storageKey, sortOrder)`.
- API: upload PNG/JPEG/WebP up to 2 MB; check the file's first bytes, not only its name; random file names; no SVG.
  Files go to a storage service behind one interface: local folder in development, S3-compatible in production.
- Security: files are read through the API with the session's organization, never by a guessable public address.
- Tests: wrong type, too large, other tenant's image is 404, deleting a product image removes the file.

## 9. Product variants

- Data: `ProductGroup (id, organizationId, name, optionNames)`; each variant stays a normal `Product` with `groupId`
  and `options` (e.g. size L, colour blue). Stock, cost and orders need no change.
- Web: "Add variants" makes one product per combination; the list can be grouped.
- Plan limit: each variant counts as one product.
- Tests: duplicate combination refused, limit reached in the middle creates nothing (one transaction).

## 10. CSV import of products

- Flow: upload → check every row with the same Zod schema as the form → show a preview with errors per row →
  confirm → create in one transaction inside the plan limit.
- Limits: 1 MB, 1,000 rows, UTF-8. Opening stock is not imported; it comes from a goods receipt, so it has a cost.
- Security: `inventory.manage`, audit entry with the number of rows, text stored as text (export already protects formulas).
- Tests: wrong header, duplicate SKU in the file and in the database, one row over the plan limit, rollback.

## 11. Picking and packing status

- Data: `SalesOrderItem.quantityPicked`, order steps `RESERVED → PICKING → PACKED → DISPATCHED`.
- Rule: picking changes no stock; only dispatch does (as today). Dispatch only what is packed when the setting is on.
- Web: a pick list per order, sorted by oldest batch (and by bin after section 5).
- Tests: pick more than reserved, cancel while picking releases the reservation, two pickers at once.

# Member 3

## 12. Supplier comparison

- Input exists already: price per receipt, `PurchaseOrder.expectedAt` and receipt dates, quantity sent back. The supplier
  report shows received %, on time % and sent back % today; the score and the price comparison are missing.
- Score per supplier and product: price 50% (lowest price / own price), delivery 30% (orders received by the expected
  date / all orders), quality 20% (1 − returned units / received units). The weights are an assumption.
- With fewer than 3 receipts show "not enough data" instead of a score.
- API: `GET /procurement/suppliers/compare?productId=` (`procurement.read`); web: a table with every part of the score.
- Tests: weights, missing dates, one supplier only, no division by zero.

## 13. Purchase requisition and RFQ

- Requisition: `PurchaseRequisition` + items; statuses `DRAFT → SUBMITTED → APPROVED / REJECTED → ORDERED`. Use the
  existing approvals module (no self-approval). The reorder page gets "Request" next to "Create PO".
- RFQ: `Rfq`, `RfqSupplier`, `Quotation` + items (price, delivery days, valid until). The buyer types in the answers;
  no supplier portal. "Choose" makes a draft purchase order with the quoted prices.
- Tests: expired quotation, choosing twice makes one order, approval by the requester refused, tenant isolation.

## 14. Demand forecast

- Start simple: average units sold per day over the last 90 days (already calculated for stock analysis), plus a
  weekly pattern when there are at least 8 weeks of sales.
- Use: minimum = sales per day × lead time + safety stock; maximum = minimum + sales per day × order period.
  Needs a lead time per supplier. The page proposes limits; a person accepts them.
- Check quality on past data: forecast the last 4 weeks from the weeks before and show the mean absolute error.
- Tests: no sales, a new product, one very large order (outlier), returns.
