# Member 1 progress log

Branch: `member-1-platform`. Each phase ends with typecheck, lint, unit tests and e2e tests,
a manual check of the running app, and a local commit. Results below are copied from real runs.

## Status overview

| Phase | Status |
|---|---|
| 0 Setup | Done (commit on `main`) |
| 1 Database and seed | Done |
| 2 Onboarding and login | Done |
| 3 Tenant isolation and RBAC | Done |
| 4 Audit log and plan limits | Done |
| 5 Shared UI and dashboard | Done |
| 6 Remaining features | Done |
| 7 Testing and QA report | Done |
| 8 Documents and deployment guide | Done |

## Phase 1: Database and seed data

**Plan**
- Prisma models in `apps/api/prisma/schema/platform.prisma`: Organization, OrganizationSettings,
  User, Role, Permission, RolePermission, Plan, Subscription, Session, AuditLog, ApprovalRequest,
  plus UserToken (invite / password reset / email verification) and LoginAttempt (failed-login monitoring).
- Roles are stored per organization (8 org roles copied from a template on onboarding), so custom
  roles can be added later without special cases. Super Admin is a flag on User, not an org role.
- Permission keys, role keys, the role-permission matrix and the demo plans live in
  `packages/shared` so the API and the web app use the same names.
- First migration applied to `stocklayer` with `prisma migrate dev` (no reset).
- Idempotent seed (`npm run db:seed`): 3 demo plans, permissions, Super Admin, two demo organizations
  with users for every role.
- Tests: seed matrix rules (unit), migration + seed against `stocklayer_test` (e2e).

**Result (Phase 1)**
- Built: 13 Prisma models, migration `platform_init` applied to `stocklayer` (no reset),
  shared role/permission/plan definitions, `provisionOrganization()`, idempotent demo seed
  (`npm run db:seed`), e2e test-database reset helper that refuses non-`_test` databases.
- Real results: typecheck exit 0, lint exit 0 (0 warnings), unit `17 passed (17)`, e2e `8 passed (8)`.
- Seed on `stocklayer`: first run created 2 organizations + Super Admin; second run created nothing.
- Bug found by tests and fixed: Viewer/Auditor had `audit.read` twice (duplicate RolePermission).
- No new endpoints or screens in this phase (nothing new to check in the browser).
- Known problems: none.

## Phase 2: Onboarding and login

**Plan**
- Core: request context (AsyncLocalStorage), one JSON error format + global filter, Zod validation pipe,
  shared Zod schemas in `packages/shared` (web forms and API use the same rules).
- Sessions: random token in an httpOnly `sl_session` cookie (SameSite=Lax, Secure in production),
  SHA-256 hash in `Session`, 12-hour lifetime. CSRF: double-submit `sl_csrf` cookie + `X-CSRF-Token` header
  on every POST/PUT/PATCH/DELETE.
- Global guards in order: CSRF → Auth (loads session, checks user and organization status on every
  request) → Access (deny by default: every route needs @Public, @Authenticated, @RequirePermissions or @SuperAdminOnly).
- Endpoints: GET /auth/csrf, POST /auth/register, POST /auth/login, POST /auth/logout, GET /auth/me.
- Login protection: same message for unknown email and wrong password, dummy hash for timing,
  max 5 failures per email and 20 per IP in 15 minutes, account lock for 15 minutes after 5 failures in a row.
- Audit service (basic) used for register/login/logout; extended in Phase 4.
- Web: design tokens + basic UI components, login page, 3-step onboarding wizard, protected dashboard placeholder.
- Tests: unit (schemas, guards, subscription state), e2e (register, duplicate org email, login, logout, CSRF, rate limit).

**Result (Phase 2)**
- Built (API): request context, error filter (one JSON error shape), Zod validation pipe, sessions
  (httpOnly cookie + SHA-256 in DB), CSRF double-submit guard, AuthGuard (user + org status on every request),
  AccessGuard (deny by default), ReadOnlyGuard (expired trial), AuditService (`log` + `track`),
  endpoints `GET /auth/csrf`, `POST /auth/register`, `POST /auth/login`, `POST /auth/logout`, `GET /auth/me`,
  login rate limit (5/email, 20/IP per 15 min) and 15-minute lock after 5 failures in a row, Swagger at `/api/docs`.
- Built (web): design tokens (light/dark), Button, TextField, SelectField, CheckboxField, Alert, Card,
  Badge, Toast, Skeleton, theme toggle with saved preference, API client with CSRF, session provider,
  login page, 3-step onboarding wizard, protected app shell with role-based menu, trial reminder banner.
- Browser tests (Playwright) run on their own stack (API :4100, web :3100) against `stocklayer_test` only.
- Real results: typecheck exit 0, lint exit 0, unit `68 passed (68)`, API e2e `22 passed (22)`,
  browser `7 passed`.
- Problems met and fixed: Playwright could not find "Password" by exact label because the required "*" is
  inside the label (tests now use the accessible name); ESLint was scanning the browser-test build folder (now ignored).
- Not done in this phase: forgot-password page (Phase 6; the link exists), full dashboard (Phase 5).

## Phase 3: Tenant isolation and RBAC

**Plan**
- `TenantPrismaService` (`src/core/tenancy`): a Prisma client extension that adds
  `organizationId = <session organization>` to EVERY query on tenant-owned models (where for reads/updates/deletes,
  data for creates), strips `organizationId` from update data, refuses to run without a tenant context, and
  refuses platform-only models (Session, UserToken, LoginAttempt, RolePermission). The rewriting is a pure
  function (`scopeArgs`) so every branch can be unit-tested.
- Registry of tenant models + a unit test that reads all `*.prisma` files and fails if a model with
  `organizationId` is missing from the registry (protects teammates' models too).
- Endpoints: organization + settings (GET/PATCH), users (list with search/filter/sort/pagination, get, create with
  password, invite, update name, change role, activate/deactivate, cancel invitation), accept invite,
  roles + permission matrix.
- Role rules (pure functions): no role above your own rank or with permissions you do not have, no changes to
  users who outrank you, no changes to your own role/status, always at least one active Owner (checked inside a
  transaction that locks the organization row).
- Dev mailer: prints invite links in the API console (and keeps them in memory for tests).
- Web: users page (data table, invite/create dialog, role change, activate/deactivate with confirmation),
  roles matrix, organization settings, accept-invite page.
- Tests: unit (scopeArgs, role rules, schema scan), e2e tenant isolation (Tenant A reads, lists, updates and
  deletes Tenant B's data: all fail with 404 and B's data is unchanged), RBAC allowed/denied paths, browser checks.

**Result (2026-12-25)**: Done.
- Built: tenant-scoped client + registry + schema-scan test; organization settings, users (list/search/filter/sort/
  pagination, get, add by invite or password, rename, change role, activate/deactivate, resend/cancel invitation),
  accept-invite, roles + permission matrix; role rules incl. race-safe last-Owner protection; dev mailer;
  shared UI (DataTable, Dialog, ConfirmDialog, Empty/Error/Loading states, useApi); pages /users, /roles,
  /settings, /accept-invite.
- Real test results (`check.sh` with BROWSER=1): typecheck 0 errors, lint 0 errors / 0 warnings,
  unit **120/120** (10 files), API e2e **58/58** (5 files), browser **13/13** (Chromium desktop + Pixel 7).
- Cross-tenant e2e (`test/tenancy.e2e-spec.ts`): read, list, search, update (name/role/status), delete,
  resend, settings update, foreign role id on create/update: all denied (404 or "role not found"),
  B's rows unchanged; also checked directly on the data layer and inside a transaction.
- App started by Playwright (API :4100 + web :3100 on `stocklayer_test`), screens checked by the browser tests,
  servers stopped by Playwright afterwards.
- Not done / known limits: no custom roles (optional item, Phase 6 plan only); the tenant extension does not
  scope nested writes or raw SQL (rules D28, D29 explain how code avoids them).

## Phase 4: Audit log and plan limits

**Plan**
- `PlanLimitService` (`src/core/limits`): `createWithinLimit(resource, (tx) => create)` locks the organization row
  (`FOR UPDATE`), counts current usage with a registered counter, refuses with `PLAN_LIMIT_REACHED` when the
  plan limit would be passed, and otherwise runs the create in the same transaction. `assertWithinLimit` for
  code that already has a transaction (e.g. reactivating a user). Users counter built in (active + invited);
  Member 2 registers `warehouses` and `products` counters. A test-only stand-in table in the test DB plays
  products/warehouses.
- User creation and reactivation go through the limit check. Downgrade below usage: data kept, creates blocked.
- Audit: `GET /audit-logs` (filters: search, action, outcome, entity type, date range; pagination), audit page.
  Test that a failed action is still logged when its transaction rolls back.
- `GET /subscription`: current plan, usage vs. limits, plan comparison; subscription page (actions in Phase 6).
- New demo organization on the Starter plan with all 3 user seats used (BB-09 demo).
- Tests: unit (limit maths), e2e (limit reached, 10 parallel creates never pass the limit, rollback audit,
  audit filters and tenant scoping), browser (audit page, BB-09 message, subscription page).
- Then write docs/FOR_TEAMMATES.md.

**Result (2026-12-25)**: Done.
- Built: PlanLimitService (row lock + count + create in one transaction, counter registry, usage), limits on
  user create and reactivation, `GET /audit-logs` with filters, `GET /subscription` overview, audit and
  subscription pages, Rajshahi Mini Mart demo org (Starter, full), `docs/FOR_TEAMMATES.md`.
- Real test results (`check.sh` with BROWSER=1): typecheck 0, lint 0 errors (1 test-file warning fixed after the
  run, file re-run 11/11), unit **125/125** (11 files), API e2e **69/69** (6 files), browser **16/16**.
- Key tests: BB-09 (API + browser), 10 parallel creates with 2 free places → exactly 2 succeed, per-organization
  limits, downgrade keeps data but blocks creates, failed action logged after rollback, audit tenant scoping.
- Bug found by the parallel test and fixed: audit row written inside the locked transaction exhausted the
  connection pool (timeouts). Fix: audit after the transaction (D42).
- Main database: `npm run db:seed` added only the new demo organization (no reset, no migration needed).
- Not done: products/warehouses counters (Member 2 registers them; documented in FOR_TEAMMATES §6).
  Subscription actions (upgrade, downgrade, demo payment) come in Phase 6.

## Phase 5: Shared UI and dashboard

**Plan**: dashboard API + page (stat tiles, getting started, recent activity), widget registry with labelled
sample widgets for Members 2 and 3, a small accessible chart, placeholder module pages, keyboard and phone checks.
(DataTable, Dialog, ConfirmDialog and the states were already built in Phase 3.)

**Result (2026-12-25)**: Done.
- Built: `GET /dashboard`; dashboard page; `widgets.tsx` registry (4 sample widgets, permission-filtered);
  `WidgetFrame`, `SimpleBarChart` (tooltip + table view); `/inventory`, `/procurement` placeholders;
  dialog focus fix (start field after `showModal`, focus returns to the opener).
- Real test results (`check.sh` with BROWSER=1): typecheck 0, lint 0, unit **125/125**, API e2e **72/72**
  (7 files), browser **21/21** (incl. keyboard-only sort + dialog, Pixel 7 no-overflow + menu).
- Bug found by the keyboard test and fixed: dialogs opened with focus on the close button (React autoFocus ran
  before `showModal`).
- Not done: no automated colour-contrast audit tool (axe) was added; contrast relies on the design tokens.

## Phase 6: Remaining features

**Plan** (security-relevant parts first)
1. Subscription lifecycle (pure function + lazy refresh on each request): trial → EXPIRED (read-only), demo
   periods renew, scheduled downgrade applied at period end. Actions (Owner, `subscription.manage`): labelled
   demo payment, upgrade (immediate), downgrade (end of period), cancel a scheduled change. Allowed while read-only.
2. Organization suspend / reactivate and platform overview (Super Admin only, `/admin/*`, audited).
3. Password reset and email verification with one-time links printed to the console; change password.
4. Account page: status, email verification, own login history and activity; organization failed-login
   monitoring with unlock.
5. Approval service: registry of executors (built-in `user.role.change`), request / approve / deny / cancel,
   no self-approval, race-safe decisions.
6. Reports: user activity and subscription usage. Super Admin dashboard page.
7. Optional items (branding, custom roles, widget customisation, CSV/PDF export): implementation plan only.

**Result (2026-12-25)**: Done.
- Built (API): subscription lifecycle (`subscription-lifecycle.ts`, applied in `SessionService.resolve`), demo payment,
  upgrade, scheduled downgrade + cancel; `/admin/*` overview, organizations, suspend (reason required) /
  reactivate, failed logins; password reset request/confirm, email verification send/confirm, change password,
  own activity; organization failed-login list; approvals (registry, request, approve/reject with claim,
  cancel, options endpoint); reports (user activity, subscription usage).
- Built (web): `/admin` dashboard, `/account` (both areas), `/approvals`, `/reports`, `/forgot-password`,
  `/reset-password`, `/verify-email`, subscription actions with confirm dialogs, failed-logins card with Unlock
  on `/users`, email-verification banner.
- Real test results (`check.sh` with BROWSER=1): typecheck 0 errors, lint 0, unit **138/138** (13 files),
  API e2e **92/92** (8 files), browser **28/28** (incl. BB-15 suspend confirmation and BB-14 phone checks).
- Bugs found and fixed in this phase: an Inventory Manager could not fill the role-change request form (no
  `users.read`) → options endpoint (D57); duplicate table heading read by screen readers → `aria-label` only.
- Optional items: plan only, see `docs/OPTIONAL_FEATURES_PLAN.md`.
- Approval example for teammates: `docs/FOR_TEAMMATES.md` section 9.
- Known limits: emails are console-only (D36); the lifecycle runs only when the organization makes a request
  (D51), so the Super Admin list can show a trial as TRIALING until its next request; demo payment is a
  simulation (D52).

## Phase 7: Testing and QA report

**Plan**
1. White-box unit tests for the remaining security services: audit service (all branches), plus check that
   tenant scoping (`scope-args`), RBAC guards, subscription lifecycle and role rules are covered.
2. Combined coverage of unit + API e2e (`npm run test:cov:all -w apps/api`, Vitest v8) against the test database.
3. Map BB-01, 02, 03, 04, 09, 13, 14, 15 to the real automated tests and their results.
4. Write `07_Testing_QA/` (test strategy, black-box cases, white-box cases, execution report, coverage, bug board)
   with only real results.

**Result (2026-12-25)**: Done.
- New white-box unit tests: `audit.service.spec.ts` (10), `tenant-prisma.service.spec.ts` (tenant middleware, 11),
  `password-tokens.spec.ts` (12). New combined coverage config `apps/api/vitest.config.cov.ts` and script
  `npm run test:cov:all` (root).
- Real results: typecheck 0, lint 0, unit **171/171** (16 files), API e2e **92/92** (8 files); browser 28/28 from
  the Phase 6 run (no web change in Phase 7). Coverage run: 24 files, **263/263** passed.
- Coverage (Vitest v8, `npm run test:cov:all`): statements **94.88%**, branches **80.53%**, functions 98.98%,
  lines 97.62%. Security logic group: statements **97.84%**, branches **93.55%**. All targets met.
- `07_Testing_QA/`: README, test strategy/plan, black-box cases (BB-01, 02, 03, 04, 09, 13, 14, 15 all Pass + 10
  platform cases), white-box cases (tenant middleware, RBAC, subscription, audit, other security code), execution
  report (QA recommendation: Ready with known issues), bug board (10 real defects, all Closed), evidence files.
- Not done: BB-05–08, 10–12 (Members 2/3); web app has no coverage number (browser tests only); no axe scan.

## Phase 8: Documents and deployment guide

**Plan**
1. `03_UI_UX`: design system (tokens, components, states), sitemap / information architecture, wireframes of key
   screens (text/ASCII + links to the real pages), responsive rules.
2. `04_Architecture`: architecture diagram, ERD, database notes, API reference, authentication flow, permission
   matrix, tenant isolation strategy, error handling, logging and audit, backup and recovery.
3. `06_Application`: README with setup, demo accounts and commands.
4. `09_AI_Usage`: tools, prompts, outputs, with the "human verification" column left empty for the team.
5. Deployment configuration (production build scripts, example env, Dockerfiles or platform config) and a
   step-by-step deployment guide. Claude does not deploy.

**Result (2026-12-25)**: Done.
- `03_UI_UX/`: design system (tokens with measured contrast, components, patterns), sitemap, wireframes.
- `04_Architecture/`: architecture, ERD + database notes, API reference (all 45 platform endpoints), security design
  (auth flow, generated permission matrix, tenant isolation, error handling, logging/audit), backup and recovery.
- `06_Application/`: README (setup, demo accounts, commands, env variables) and `DEPLOYMENT.md` (step by step).
- `09_AI_Usage/`: tools, prompts, outputs; "Human verification" column left empty for the student.
- Deployment configuration: `Dockerfile` (targets `api`, `web`), `.dockerignore`, `deploy/docker-compose.yml`
  (PostgreSQL, API, web, Caddy HTTPS), `deploy/Caddyfile`, `deploy/env.production.example`.
- Code change found while writing the deployment config: new optional `TRUST_PROXY` setting (D63) so the per-IP
  login limit works behind Docker; refuses `true`/`*`; 12 new unit tests (one first failed and showed that "1"
  was accepted; fixed with a strict IP check).
- Real results (`check.sh` with BROWSER=1): typecheck 0, lint 0, unit **183/183** (16 files), API e2e **92/92**,
  browser **28/28**. Production builds of API and web pass; the built API ran in production mode on a spare port
  (health OK, `Secure` cookies) and was stopped again.
- Not done / not verified: Docker images were **not built or run** (the Docker engine was not running and starting it
  would change a Windows service); no real deployment (the student deploys); no Figma file.
- Known issues recorded: `SESSION_SECRET` is validated but not used for signing (D64); no command to create only a
  Super Admin on a real server (see `06_Application/DEPLOYMENT.md` step 7); emails console-only; demo payment.

## Next steps (for the student)

1. Review the decisions (`docs/DECISIONS.md`) and the AI usage table (`09_AI_Usage/README.md`, fill the last column).
2. Run the 10-step browser checklist from the final report.
3. Push the branch `member-1-platform` and open a pull request to `main` (not done by Claude).
4. Deploy with `06_Application/DEPLOYMENT.md`, then add the URL to `06_Application/README.md`.

## Integration (branch `integration/full-project`, started 2026-12-26)

Goal: finish authentication, join all three members' work into one running project, list remaining work.

- [x] Step 1: fetched; newest Member 3 = `feat/procurement-prisma-tx` (contains `shuvro3/procurement-finance`).
- [x] Step 2: auth review; added optional SMTP sending (`8b5572c`). Unit 200/200, API e2e 96/96 at that commit.
- [x] Step 3: merged Member 2 and Member 3 with `--no-ff`; `app.module.ts` conflict resolved (all modules kept).
- [x] Step 4: fix integration problems (I-1 to I-15, `docs/INTEGRATION_CHANGES.md`).
  - [x] schema + additive migration `20261226090000_inventory_procurement` (commit `ce6b338`)
  - [x] API rework: locks, FIFO layers, COGS, backorder, transfers, returns, counts, GRN -> stock + WAC,
        suppliers/PO lifecycle, reorder, finance reports, dashboard widgets (commit `c604d73`)
  - [x] web pages: transfers, procurement (POs, suppliers, reorder), finance, live dashboard widgets,
        returns form from a sales order, backorder + allocate on sales
  - [x] demo inventory seed (FIFO 16,000 / WAC 110), also used by the browser tests
- [x] Step 5: tests for the full chain (final run 2026-12-26, evidence in `07_Testing_QA/evidence/`):
  typecheck and lint exit 0; unit 205/205 (18 files); API e2e 116/116 (10 files, integration suite 18/18);
  coverage run 321 tests, 90.34% statements / 74.27% branches; browser 33/33 (desktop + phone, 3.5 min); `npm run build` exit 0;
  24-step walkthrough through the web proxy on the test database: all OK.
- [x] Step 6: `docs/INTEGRATION_CHANGES.md`, `DECISIONS.md` D66–D80, API reference, ERD, `07_Testing_QA`
  (all BB-01..15, 25 defects), `06_Application` (SMTP guide, demo stock), `VIVA_NOTES.md`, `09_AI_Usage` (P6, O11–O16).
- [x] Step 7: `docs/REMAINING_WORK.md` (acceptance checklist, folders 01–10, per-member gaps, Git steps, viva
  points, three team messages). Owner-only features listed, not built.

Next (for the user): check the work, `git push -u origin integration/full-project`, open a PR into `main`,
make `main` the default branch on GitHub, then teammates branch from `integration/full-project`.

## Remaining work (branch `finish/remaining-work`, started 2026-12-27)

Instructions: `docs/Remaining_Work_Prompt.md`. Fetched first: no teammate had newer commits than `integration/full-project`.

### Part A: Member 1. Done 2026-12-27
- Email: verification, reset and invitation proven in console mode and SMTP mode (fake transport); `npm run mail:test`;
  tests can no longer reach a real mail server (D81).
- Request limits on public endpoints (D82). Large stock adjustments need approval (D83).
- CSV export: audit log, user activity, subscription usage, stock balances, valuation, profit (D84).
- Date-only filters of the profit report now mean whole days in Asia/Dhaka (they were UTC before).
- Test speed: one schema per test worker, browser tests on a production build (D85).
- Real results: typecheck 0, lint 0; unit **242/242** (22 files); API e2e **139/139** (11 files); browser **35/35**.
- Not run: `mail:test` against the real mail server (the user does this).

### Part B: Member 2. Done 2026-12-27
- Automatic SKU (D86), units of measurement (D87, migration `20261227090000_product_units`), goods in transit (D88).
- Reports: inventory summary, sales (product, customer, warehouse, day), expiry with near expiry; screen and CSV (D89).
- Product picker searches on the server; products can be sorted; stable error codes in products and warehouses;
  product and warehouse changes are in the audit log.
- Bug fixed: editing a product switched off its expiry and batch tracking.
- Unit tests for reservation, fulfilment, expiry, rollback (in-memory database) and warehouses; rollback also on PostgreSQL.
- Real results: typecheck 0, lint 0; unit **271/271** (27 files); API e2e **154/154** (12 files);
  browser: 35 old tests passed in the full run, the 4 new ones passed in a separate run after a wrong selector in the new test was fixed.

### Part C: Member 3. Done 2026-12-27
- Limits per warehouse with a screen (D91), stock analysis (D92), supplier payments (D93), purchase returns (D94,
  migration `20261227120000_supplier_payments_returns`), eight reports with CSV, unit tests for the GRN planner.
- Demo data has a carton unit, a warehouse limit, old unsold stock and a supplier payment; also added to a database that
  was seeded before.
- Written plans only: supplier comparison, requisition and RFQ, bins, serial numbers, barcode/QR, images, variants,
  CSV import, picking/packing, demand forecast (`docs/OPTIONAL_FEATURES_PLAN.md`).
- Real results: typecheck 0, lint 0; unit **288/288** (29 files); API e2e **173/173** (13 files); browser **43/43**.
  Before that, the first full runs had 1 failed API test (the demo now has 5 products, the test expected 4) and wrong
  expectations in the new browser tests (another test file adds 150 sugar). The application code was correct.

### Part D: Submission folders. Done 2026-12-27
- New: folders 01, 02, 10, `README.md`, most of 05, and 08 with 17 real sample exports. Gaps closed in 03, 04, 06, 07, 09.
- Every requirement has an ID, a feature and a test; a script checked that the named test files and names exist.
- Market facts were read on the linked pages; facts that could not be confirmed were left out.
- Cost engine: more unit tests, because `costing.service.ts` had only 80% coverage (now 100% statements).
- Final results: typecheck 0, lint 0; unit **292/292** (29 files); API e2e **173/173** (13 files); browser **43/43**;
  coverage 93.09% statements / 79.15% branches; `npm run build` without errors.
- Demo data of `stocklayer` extended with the normal seed.

### What comes next
Only work for people: see `docs/REMAINING_WORK.md`, sections 3 to 5.

## Final finish (branch `finish/remaining-work`, 2026-12-27)

Instructions: `docs/Final_Finish_Prompt.md`.

### Part 1: missing features. Done (`d972364`)
- Dashboard period filter (D96). Tax on sales and purchase orders (D95, migration `20261227180000_order_tax`, applied to `stocklayer`).
- `BROWSER_STACK=2` runs two halves of the browser tests at the same time (D97).

### Part 2: submission material. Done
- `10_Final_Presentation/StockLayer.pptx`: 12 slides, real screenshots, notes in Bangla and English. Every slide was looked at as an image from PowerPoint.
- `07_Testing_QA/bug-board-import.csv` (33 defects) and the steps for the online board.
- Demo script: every step was done in the running application on the test database, then the text was corrected. Found: BUG-016.
- `docs/PULL_REQUEST.md`.
- Clean install: a fresh clone in a temporary folder, only the README, an empty schema of `stocklayer_test`. The first run had two failures:
  the seed (BUG-017) and the login on another port (BUG-018, D98). After the fixes the seed, the web build and the login worked.
  The README was completed. The folder and the schema were deleted.

### Part 3: questions and last checks. Done
- `docs/TEAM_ANSWERS.md`: all open questions and a browser checklist for people.
- Real results: typecheck 0, lint 0; unit **307/307** (32 files); API e2e **184/184** (14 files); browser **47/47**;
  coverage 93.37% statements / 79.33% branches; production build without errors.

### What comes next
Part 4 of `docs/Final_Finish_Prompt.md`, when the team has answered `docs/TEAM_ANSWERS.md` and writes "answers ready".
Start with `git status`, then put the answers in the files.
