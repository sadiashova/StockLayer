# Product requirements document (PRD)

Status words: **Built** = works in the application and is tested. **Partly** = a part works. **Planned** = only a
written plan (`docs/OPTIONAL_FEATURES_PLAN.md`). Requirement IDs lead to `02_Requirements/FRS.md`, with the tests.

## 1. Users

Eight organization roles and the Super Admin. See [personas.md](personas.md).

## 2. Features by priority

### Must have (MVP of the brief)

| Feature | Requirement | Status |
|---|---|---|
| Registration in 3 steps, settings, login | FR-A01, A02, B01 | Built |
| Roles and permissions, checked on the server | FR-B04 | Built |
| Tenant isolation | FR-A08 | Built |
| Products, categories, automatic SKU | FR-C01, C02 | Built |
| Stock per warehouse and state, movement history | FR-C06, C07 | Built |
| Two or more warehouses with transfers | FR-D01, D03, D04 | Built |
| Suppliers, purchase orders, partial receiving | FR-E01, E02, E03 | Built |
| Sales orders, reservation, partial delivery, backorder | FR-D05, D06, D07 | Built |
| Low stock and reorder suggestion, per warehouse | FR-F01, F02 | Built |
| FIFO and weighted average cost | FR-G01, G02 | Built |
| Audit log | FR-B08 | Built |
| Dashboard; loading, empty, error and confirmation states | FR-H01, NFR-06 | Built |
| Plans and limits | FR-A04, A06 | Built |

### Should have

| Feature | Requirement | Status |
|---|---|---|
| Trial, demo payment, upgrade and downgrade | FR-A05, A07 | Built |
| Suspend and reactivate, Super Admin console | FR-A09, A10 | Built |
| Password reset, email verification, invitations | FR-B02, B03 | Built |
| Approvals, also for large stock changes | FR-B07, C05 | Built |
| Batches, expiry, units, goods in transit | FR-C03, C04, C08 | Built |
| Customer returns, stock counts | FR-D08, D09 | Built |
| Purchase returns, supplier payments | FR-E04, E05 | Built |
| Stock analysis, aging, dead stock | FR-F03 to F06 | Built |
| Profit, valuation, holding cost | FR-G03 to G05 | Built |
| Reports with CSV export | FR-H02 to H05 | Built (PDF planned) |

### Could have

| Feature | Requirement | Status |
|---|---|---|
| Logo and brand colour, custom roles, choose dashboard widgets | FR-A03, B06, H06 | Planned |
| Barcode or QR, images, variants, serial numbers, CSV import | FR-C09 to C12 | Planned |
| Bins, picking and packing status | FR-D02, D10 | Planned |
| Purchase requisition, RFQ, supplier comparison | FR-E06, E07 | Planned |
| Demand forecast | FR-F07 | Planned |

### Will not have now

Payment gateway, general ledger, native mobile app, scanner hardware.

## 3. Main flows

1. **Purchase to stock:** purchase order → goods receipt (also partial) → stock, cost layer and debt to the supplier.
2. **Sale to profit:** order → reservation → dispatch (also partial) → cost of goods sold → profit report.
3. **Transfer:** request → approval by another person → dispatch → in transit → receipt, or closed short with a note.
4. **Replenishment:** low-stock signal → suggestion → purchase order form, already filled in.

## 4. What "good" means

Quality targets are in `02_Requirements/SRS.md` (NFR-01 to NFR-10). Release check: `07_Testing_QA/execution-report.md`.

## 5. Known limits of this version

No PDF export; one currency per organization; request limits are kept in memory of one API process; tested only in
Chromium; not deployed.
