# StockLayer: what is done and what is left

Date: 2026-12-26 · Branch: `integration/full-project` (Members 1, 2 and 3 joined; not pushed yet).
Compared with `docs/Group_Project_Assessment.pdf` (the brief) and `docs/Task_Distribution.pdf`.
Section numbers like "4.C" and "BB-08" refer to the brief.

Priority words come from the task distribution: **MVP** (needed for the MVP or the acceptance checklist),
**Next** (after the MVP works), **Document** (a design or plan is enough).

**Owner-only features (not built, on purpose):** supplier payments, supplier comparison, RFQ, bins/locations,
serial numbers, CSV import. Each owner decides how to build them. They are listed under the owner below.

## 1. Acceptance checklist (brief section 15)

| # | Item | Status | Evidence / what is missing |
|---|---|---|---|
| 1 | Organization onboarding flow is demonstrated | Done | 3-step wizard, BB-01, BB-02 |
| 2 | Role- and permission-based access | Done | 9 roles, deny-by-default guards, BB-04 (platform, inventory, procurement) |
| 3 | Tenant isolation is enforced and tested | Done | BB-13 in `tenancy.e2e-spec.ts` and `integration.e2e-spec.ts` |
| 4 | Product and multi-warehouse inventory workflows | Done | Products, 2+ warehouses, stock per warehouse, transfers |
| 5 | Purchase and sales workflows | Done | PO → GRN → stock; sales order → reserve → dispatch |
| 6 | Partial receiving and partial fulfillment | Done | BB-05, BB-06, partial dispatch, backorder + allocate |
| 7 | FIFO and WAC verified with sample data | Done | 16,000 vs 16,500 on the brief data, BB-10, finance page |
| 8 | At least one inventory intelligence feature | Done | Low stock + reorder suggestion (BB-07) |
| 9 | Subscription plan and usage limits | Done | BB-09 for users and warehouses |
| 10 | Responsive light and dark themes | Done | BB-14, theme choice saved in the browser |
| 11 | Empty, loading, error and confirmation states | Done | Shared UI kit used on every page, BB-15 |
| 12 | Black box tests have execution evidence | Done | `07_Testing_QA/evidence/*-2026-12-26.txt` |
| 13 | White box tests and coverage evidence | Partly | Coverage 90.34% / 74.27%. Members 2 and 3 have few **unit** tests of their own (see sections 4 and 5) |
| 14 | Bug board with recorded defects | Partly | `07_Testing_QA/bug-board.md` (25 defects). No GitHub Projects/Jira board link yet |
| 15 | Project documentation complete and organized | **Missing parts** | Folders 01, 02, 10 do not exist; 05 and 08 are thin |
| 16 | Deployed, or reproducible local setup | Done (local) | `06_Application/README.md`. Not deployed; Docker files ready |
| 17 | Individual contribution evidence | Partly | Git history exists for all three. Members 2 and 3 should add their own notes in 05 and 09 |

## 2. Submission folders (brief section 13)

| Folder | Owner | Status | Missing |
|---|---|---|---|
| 01_Product_Strategy | Member 3 (BRD/PRD from Member 2) | **Missing** | Market research, BRD, PRD, personas, roadmap |
| 02_Requirements | Member 2 | **Missing** | SRS, FRS, user stories, acceptance criteria, use cases |
| 03_UI_UX | Member 1 | Done | Figma link (optional; the running app is the prototype) |
| 04_Architecture | Member 1 | Done | – (updated for the integration) |
| 05_Project_Management | Member 3 | Partly | Has WBS + sprint plan. Missing: Gantt, sprint board link, risk register, change log, meeting minutes, task ownership table |
| 06_Application | Member 1 | Done | Deployment link (not deployed) |
| 07_Testing_QA | Member 2 (consolidated) | Mostly | QA sign-off by Member 2; Members 2 and 3 white-box sections |
| 08_Reports_Analytics | Member 3 (+ Member 2 inventory reports) | Partly | Has FIFO/WAC scenarios. Missing: sample inventory, sales, expiry, purchase, supplier, profitability reports |
| 09_AI_Usage | each member | Partly | Member 1 rows done (human verification column empty on purpose). Members 2 and 3 add theirs |
| 10_Final_Presentation | Member 3 | **Missing** | Slides, demo script, final status summary |

## 3. Member 1: SaaS platform, security and shared UI (A, B, dashboard part of H; workflows 8, 9, 10)

### Done
- Onboarding, login/logout, sessions, CSRF, login limits, password reset, email verification (optional SMTP),
  change password, account activity, failed-login monitoring.
- Tenant isolation layer, RBAC with 9 roles, users, roles, settings, approvals (no self-approval), audit log.
- Plans, limits (users, warehouses, products), trial, reminder, read-only after trial, demo payment, upgrade,
  scheduled downgrade, suspend/reactivate, Super Admin console.
- Shared UI kit, light/dark, phone layout, dashboard with live inventory/procurement/finance widgets.
- Integration: joined both branches and fixed I-1 to I-15 (`docs/INTEGRATION_CHANGES.md`).
- Folders 03, 04, 06, 09 (own part); white-box WB-1 to WB-4; BB-01, 02, 03, 04, 09, 13, 14, 15.

### Missing
| Item | Brief | Priority |
|---|---|---|
| Deployed URL | 13 (06), 16 | Optional ("where possible"); Docker + Caddy files are ready |
| Branding (logo, brand colour) | 4.A | Document (plan in `docs/OPTIONAL_FEATURES_PLAN.md`) |
| Custom roles | 4.B | Document (plan exists) |
| Show/hide dashboard widgets | 5 | Document (plan exists) |
| CSV/PDF export helper | 4.H | Document (plan exists) |
| Bug board on GitHub Projects (link) | 8.D, 16 | MVP for submission (copy `bug-board.md` cards) |

### To fix in own code
- Large stock adjustments do not go through the approval service yet (approvals exist, the adjustment route does
  not ask for one). Optional: register an "adjustment above N units" approval type.
- No general request limiter on registration (only login and email limits). Add `@nestjs/throttler` before going public.

### Git steps
Member 1 works on `integration/full-project` directly (it is already checked out):
```bash
git status                       # must be clean before starting
git push -u origin integration/full-project      # once, after checking the work
# then on GitHub: open a pull request integration/full-project -> main
```
New work after the PR: `git switch -c member1/<topic> integration/full-project`, commit, push, PR into `main`.

### Viva points
- How tenant context is set (session → `RequestContext`) and applied (`TenantPrismaService`), and why a missing
  organization is refused (WB-1).
- Guard order CSRF → Auth → Access (deny by default) → ReadOnly, and why the backend checks even if the menu hides a link.
- Plan limits with a row lock (why two parallel invites cannot both pass), BUG-006 (audit outside the transaction).
- The integration story: what I-3 and I-11 were and why they broke tenant isolation.
- SMTP: console mode vs real sending; why "forgot password" gives the same answer for every email.

## 4. Member 2: inventory, warehouse and sales fulfilment (C, D except GRN, expiry; workflows 2, 3, 4, 5)

### Done (on the joined branch)
- Products, categories with parent (subcategories), cost, price, status, min/max levels, batch/expiry flags.
- Warehouses (2+), stock per warehouse and per state (AVAILABLE, RESERVED, DAMAGED, QUARANTINED, EXPIRED), ledger.
- Adjustments with audit; sales orders with transaction-safe reservation, partial dispatch, backorder + allocate.
- Transfers: request → approve (not by the requester) → dispatch → partial receive → close short with discrepancy.
- Returns: from a sales order, limited to what was dispatched, inspection → restock / quarantine / damage.
- Stock counts: count → variance → approval (not by the counter) → adjustment + audit.
- Expired batches cannot be reserved or dispatched (BB-08). BB-06, 08, 11, 12 pass (integration suite).
- The integration rewrote the service internals (locks, cost layers, organization on every row). Member 2's
  pages and routes were kept; changes are listed in `docs/INTEGRATION_CHANGES.md` section 3.

### Missing
| Item | Brief | Priority |
|---|---|---|
| SKU generation (SKU is typed by hand today) | 4.C | MVP |
| Inventory summary, sales and expiry reports | 4.H, task list | MVP deliverable |
| Own white-box unit tests: stock reservation, order fulfilment, expiry engine, transaction rollback | 8.B | MVP deliverable (now only covered by API e2e tests) |
| Near-expiry list (expiring in N days) | 4.F expiry tracking | Next |
| In-transit shown as its own balance (today it is the open quantity on the transfer) | 4.C | Next |
| Unit-of-measure conversion rules (only `unitFactor` field exists) | 4.C | Next |
| Images, variants, barcode/QR, CSV export, picking/packing status | 4.C, 4.D | Document |
| **Owner-only, not built:** bins/locations, serial numbers, CSV import | 4.C, 4.D | Document (Member 2 decides) |
| Folder 02 (SRS, FRS, user stories, acceptance criteria, use cases); BRD and PRD for folder 01 | 9, 13 | MVP for submission |
| Consolidated QA sign-off in folder 07 | 8.C, 13 | MVP for submission |

### To fix in own code
- Warehouse code has the lowest coverage (58% statements); products 71%, sales 73%. Add tests.
- Product picker in forms is a plain list; with many products it needs search.
- `products.service.ts` throws `ConflictException` directly for a used SKU; use `Errors.conflict(...)` so the
  web page shows the same error shape as everywhere else.
- Reports page links: once inventory reports exist, add them to the Reports menu.

### Git steps (from the joined branch, after Member 1 has pushed it)
```bash
git fetch origin
git switch -c member2/after-integration origin/integration/full-project
npm install
npm run build:shared
# own .env from .env.example (never commit .env), then:
npm run db:deploy && npm run db:seed
# if db:deploy fails because your local database already has tables from "prisma db push",
# create a new empty local database for yourself and point DATABASE_URL at it
npm test && npm run test:e2e     # all must pass before you start
# ... work, small commits ...
git push -u origin member2/after-integration
# GitHub: pull request member2/after-integration -> main (or -> integration/full-project if it is not merged yet)
```
Do not continue on `member2/inventory`: its services were replaced during the integration. Keep it as history.

### Viva points
- Why reservation cannot oversell: the product rows are locked (`FOR UPDATE`) in id order; the 10-parallel-orders test.
- Stock states and the invariant "cost layers = AVAILABLE + RESERVED".
- The backorder rule (refuse by default; with "allow backorder" reserve what exists, `allocate` later).
- Transfer and count approvals: why the requester/counter cannot approve (segregation of duties).
- Return rules: cannot return more than dispatched; restock at the sold cost.

## 5. Member 3: procurement, finance and intelligence (E, rest of F, G; workflows 1, 6, 7)

### Done (on the joined branch)
- Member 3's FIFO, WAC and reorder calculators, and the GRN planner, are used as written.
- Suppliers, purchase orders (create, issue, cancel), partial GRN with batch/expiry, stock + cost layer per receipt.
- WAC recalculated after every receipt (brief example: 110). FIFO COGS per dispatch (brief example: 16,000).
- COGS and gross profit per dispatch; valuation per product and warehouse (FIFO and WAC side by side);
  profit by date range; low-stock list and reorder suggestions (available + pending PO).
- Pages: purchase orders, suppliers, reorder, finance. BB-05, 07, 10 pass.
- The integration added the database service around the pure calculators and the access rules on the controller;
  changes are listed in `docs/INTEGRATION_CHANGES.md` section 4.

### Missing
| Item | Brief | Priority |
|---|---|---|
| White-box unit tests for the GRN planner and `derivePoStatus` (no unit test today), financial engine | 8.B | MVP deliverable (90% on financial logic) |
| Reorder per warehouse (`ReorderRule` table exists, the service uses product-level min/max) | 4.F | MVP (min/max "per product and warehouse") |
| Purchase returns; cost effect of sales returns in WAC | 4.E, 4.G | Next |
| Stock analysis: fast/slow-moving, dead stock, aging buckets, overstock/stockout risk | 4.F | Next |
| Holding cost with stated assumptions; demand forecast | 4.F, 4.G | Document |
| Purchase, supplier, low-stock, aging, dead-stock, profitability sample reports (folder 08) | 4.H, 13 | MVP for submission |
| **Owner-only, not built:** supplier payments + outstanding payable, supplier comparison/scoring, RFQ | 4.E, 4.G | Next / Document (Member 3 decides) |
| Folders 01, 05 (Gantt, risk register, change log, meeting minutes), 10 (slides, demo script) | 9, 13 | MVP for submission |

### To fix in own code
- Returns and transfers keep the original layer cost and do not change WAC. Decide whether that is the rule
  (then write it in `DECISIONS.md` and the viva answer) or update WAC on restock.
- `GET /procurement/reorder-suggestions` does not subtract reserved stock again, because AVAILABLE already
  excludes it (D78). Be ready to explain this, since the brief mentions reserved stock.
- Old branch `shuvro3/procurement-finance` has a separate Git history and is still the GitHub default branch.
  Do not merge it into `main`; continue from the joined branch.

### Git steps (from the joined branch, after Member 1 has pushed it)
```bash
git fetch origin
git switch -c member3/after-integration origin/integration/full-project
npm install
npm run build:shared
# own .env from .env.example (never commit .env), then:
npm run db:deploy && npm run db:seed
# if db:deploy fails because your local database already has tables from "prisma db push",
# create a new empty local database for yourself and point DATABASE_URL at it
npm test && npm run test:e2e
# ... work, small commits ...
git push -u origin member3/after-integration
# GitHub: pull request member3/after-integration -> main
```

### Viva points
- FIFO vs WAC on the brief data (16,000 vs 16,500) and where each is stored (`CostLayerConsumption`, `CogsEntry`).
- Why a GRN cannot be booked twice (PO row lock + unique GRN number; the "same GRN twice" race test).
- The reorder formula used and its assumptions (max − available − pending PO, never below 0).
- How a partial GRN changes the PO status (ISSUED → PARTIAL → RECEIVED).
- How returns, adjustments and rounding are handled (4 decimals; returns at the sold cost).

## 6. Team messages (to send in the group chat)

**To Member 2:**
> Hi! Amader tin joner kaj ekhon ekta branch e join kora hoyeche: `integration/full-project` (ami push korar por pabe).
> Tomar inventory, sales, transfer, return, count sob kaj korche, ar BB-06, 08, 11, 12 test pass korche. 🎉
> Join korar somoy kichu jinish thik korte hoyeche (row lock, protita row e organizationId, self-approval bondho,
> return limit). Ki ki change hoyeche ta `docs/INTEGRATION_CHANGES.md` section 3 e ache, please ekbar pore nio.
> Tomar baki kaj `docs/REMAINING_WORK.md` section 4 e: SKU generation, inventory/sales/expiry report, nijer unit test
> (reservation, fulfilment, expiry, rollback), ar 02_Requirements folder + QA sign-off. Notun branch kholo
> `origin/integration/full-project` theke (command same file e ache), purono `member2/inventory` e ar kaj koro na.
> Kono kichu bujhte somossa hole amake bolo, ek sathe dekhe nibo!

**To Member 3:**
> Hi! Tomar procurement ar finance ekhon inventory-r sathe join kora: PO → GRN → stock → sale → FIFO/WAC → profit
> puro flow kaj korche, brief er example 16,000 vs 16,500 o test e pass. 🎉 Tomar FIFO, WAC, reorder ar GRN planner
> function gulo jemon chilo temon e use kora hoyeche; tar charpashe database service ar permission add korechi.
> Details `docs/INTEGRATION_CHANGES.md` section 4 e. Baki kaj `docs/REMAINING_WORK.md` section 5 e: GRN planner er
> unit test, warehouse-wise reorder, stock analysis, report gulo, ar 01, 05, 10 folder. Supplier payment, comparison,
> RFQ tumi nije decide koro kivabe korbe. Ekta important kotha: `shuvro3/procurement-finance` branch er history
> alada, oita `main` e merge koro na; notun branch kholo `origin/integration/full-project` theke.

**To Member 1 (self-note / to share with the team as the integration summary):**
> Integration done: `integration/full-project` e sob test pass (unit 205, API e2e 116, browser 33; details in
> `07_Testing_QA/execution-report.md`). Amar baki: branch push kora, `main` e PR khola, GitHub e `main` ke default
> branch kora, bug board GitHub Projects e tola, ar chaile deploy. Sobai notun kaj `integration/full-project`
> theke notun branch e korbe, purono branch e na. Viva-r jonno `docs/VIVA_NOTES.md` er "Integration" section pore nio.
