# Bug tracking board

Workflow: Open → In Progress → Fixed → Ready for QA → Retesting → Closed.
These are the real defects found while building and testing Phases 1 to 7. Every one is **Closed**, and the test
that found it (or a test added for it) stays in the regression suite. The board can be copied card by card to
GitHub Projects.

Summary: 10 defects. Critical 0 · High 1 · Medium 3 · Low 6. Open 0.

| ID | Title | Severity | Priority | Status | Found in | Fixed in commit |
|---|---|---|---|---|---|---|
| BUG-001 | Viewer/Auditor role got `audit.read` twice | Low | Medium | Closed | Phase 1 | 009a53b |
| BUG-002 | Lint and browser tooling scanned build output / could not find labelled fields | Low | Low | Closed | Phase 2 | a5adf7e |
| BUG-003 | Invite token created inside the tenant transaction | Medium | High | Closed | Phase 3 | 80d522d |
| BUG-004 | React state set inside effects (lint `set-state-in-effect`) | Low | Medium | Closed | Phase 3 | 80d522d |
| BUG-005 | Desktop browser project also ran phone-only tests | Low | Low | Closed | Phase 3 | 80d522d |
| BUG-006 | Parallel creates time out: audit write inside a locked transaction exhausts the pool | **High** | High | Closed | Phase 4 | 79ed2ea |
| BUG-007 | Dialogs open with focus on the close button instead of the first field | Medium | Medium | Closed | Phase 5 | 27bf0c1 |
| BUG-008 | Inventory Manager cannot fill the role-change approval form | Medium | High | Closed | Phase 6 | c09d8fd |
| BUG-009 | Data tables announce a duplicate heading to screen readers | Low | Low | Closed | Phase 6 | c09d8fd |
| BUG-010 | Test titles used wrong brief IDs (BB-13/14/15 mislabelled) | Low | Medium | Closed | Phase 6 | c09d8fd |

---

### BUG-001: Viewer/Auditor role got `audit.read` twice
- **Description**: the role matrix listed `audit.read` twice for Viewer/Auditor, so seeding tried to insert a duplicate RolePermission.
- **Steps**: reset the test database → run the seed → inspect the Viewer/Auditor permissions.
- **Expected**: each permission once per role. **Actual**: the permission appeared twice (found by the seed test).
- **Severity / priority**: Low / Medium. **Owner**: Member 1.
- **Evidence**: `apps/api/test/seed.e2e-spec.ts` (seed and role-matrix checks).
- **Fix**: duplicate removed from the shared role matrix. **Retest**: seed e2e passes (Phase 1 and every later run). **Status**: Closed.

### BUG-002: Lint and browser tooling problems
- **Description**: ESLint scanned the Playwright build folder; Playwright could not find "Password" by exact label because the required "*" is part of the label.
- **Steps**: `npm run lint`; run `auth.spec.ts`.
- **Expected**: lint only checks source; tests find fields by their accessible name. **Actual**: lint errors on generated files; locator timeouts.
- **Severity / priority**: Low / Low (test tooling, not product). **Owner**: Member 1.
- **Evidence**: Phase 2 notes in `docs/PROGRESS.md`.
- **Fix**: folder ignored; tests use `getByRole("textbox", { name, exact })`. **Retest**: lint 0, browser tests pass. **Status**: Closed.

### BUG-003: Invite token created inside the tenant transaction
- **Description**: the one-time invite token was written inside the transaction that creates the user; if the transaction rolled back, the token could point to a user that does not exist (foreign-key risk) and a mail could be sent for nothing.
- **Steps**: code review of `UsersService.create` while adding plan limits.
- **Expected**: token and mail only after the user row is committed. **Actual**: token issued before commit.
- **Severity / priority**: Medium / High. **Owner**: Member 1.
- **Evidence**: `users.e2e-spec.ts` invite tests; `docs/PROGRESS.md` Phase 3.
- **Fix**: token issued after the create succeeds. **Retest**: invite + accept-invite tests pass. **Status**: Closed.

### BUG-004: React state set inside effects
- **Description**: `useApi` and the settings form set state inside `useEffect`, causing extra renders (React lint rule).
- **Steps**: `npm run lint` in `apps/web`.
- **Expected**: 0 lint errors. **Actual**: `react-hooks/set-state-in-effect` errors.
- **Severity / priority**: Low / Medium. **Owner**: Member 1.
- **Evidence**: lint output during Phase 3.
- **Fix**: `useApi` keeps results keyed by request; settings form split out and keyed by its data. **Retest**: lint 0; users/settings browser tests pass. **Status**: Closed.

### BUG-005: Desktop browser project ran phone-only tests
- **Description**: tests tagged `@mobile` also ran in the desktop project, where they check the wrong layout.
- **Steps**: `npx playwright test` with both projects.
- **Expected**: `@mobile` only on Pixel 7. **Actual**: failed on desktop.
- **Severity / priority**: Low / Low (test config). **Owner**: Member 1.
- **Evidence**: `apps/web/playwright.config.ts` (`grepInvert: /@mobile/`).
- **Fix**: `grepInvert` on the desktop project. **Retest**: 28/28 pass. **Status**: Closed.

### BUG-006: Parallel creates time out (audit inside a locked transaction)
- **Description**: with 10 parallel creates against a plan limit, requests waited 5 s and failed. Each transaction held the organization row lock and then waited for a second pool connection to write its audit row; the pool ran out.
- **Steps**: run `limits-audit.e2e-spec.ts` "10 parallel creates with 2 free warehouse places".
- **Expected**: exactly 2 succeed, 8 refused with `PLAN_LIMIT_REACHED`, quickly. **Actual**: transaction timeouts (5-second interactive transaction limit).
- **Severity / priority**: **High** / High (would hit real users under load; limits are a security/business rule). **Owner**: Member 1.
- **Evidence**: the parallel test; decision D42 in `docs/DECISIONS.md`.
- **Fix**: the limit error is thrown inside the transaction and audited **after** it; `audit.track()` wraps transactions. Same rule applied to subscription changes in Phase 6. **Retest**: parallel test passes in every run since. **Status**: Closed.

### BUG-007: Dialog focus on the close button
- **Description**: when a dialog opened, focus landed on "Close" instead of the first field, because React `autoFocus` ran before `showModal()`.
- **Steps**: keyboard only: open "Add user" with Enter.
- **Expected**: focus in "Full name"; after closing, focus back on the opening button. **Actual**: focus on the close button.
- **Severity / priority**: Medium / Medium (accessibility). **Owner**: Member 1.
- **Evidence**: `dashboard-ui.spec.ts` "keyboard: sort a table and open/close a dialog without a mouse".
- **Fix**: focus chosen after `showModal()` via `data-autofocus`; focus restored on close (D50). **Retest**: keyboard test passes. **Status**: Closed.

### BUG-008: Inventory Manager cannot fill the role-change request form
- **Description**: the approval request form loaded users from `GET /users`, which needs `users.read`. An Inventory Manager may request a change but got 403, so the form was empty.
- **Steps**: log in as inventory@dhakatraders.test (Inventory Manager) → Approvals → New request → "Change a user's role".
- **Expected**: a list of users and roles to choose from. **Actual**: permission error, empty list.
- **Severity / priority**: Medium / High (feature unusable for its main user). **Owner**: Member 1.
- **Evidence**: `phase6.e2e-spec.ts` "the request form options list only the own organization (also for requesters without users.read)".
- **Fix**: `GET /approvals/types/:type/options` returns names and ids only, from the executor, tenant-scoped (D57). **Retest**: API and browser approval tests pass. **Status**: Closed.

### BUG-009: Duplicate table heading for screen readers
- **Description**: DataTable rendered a hidden `<h2>` with the caption next to the page's own heading; screen readers and Playwright saw two headings with the same name.
- **Steps**: open /admin with a screen reader / `getByRole("heading")`.
- **Expected**: one heading per section. **Actual**: duplicate heading (strict-mode locator error).
- **Severity / priority**: Low / Low. **Owner**: Member 1.
- **Evidence**: `phase6.spec.ts` admin test.
- **Fix**: hidden heading removed; table named with `aria-label`. **Retest**: 28/28 browser tests pass. **Status**: Closed.

### BUG-010: Test titles used wrong brief IDs
- **Description**: some tests were labelled BB-13/14/15 with meanings that did not match the brief (traceability error, not a code error).
- **Steps**: compare test titles with the brief's black-box table.
- **Expected**: BB-13 tenant isolation, BB-14 mobile, BB-15 confirmation. **Actual**: labels on other tests.
- **Severity / priority**: Low / Medium (wrong QA evidence would mislead markers). **Owner**: Member 1.
- **Evidence**: `black-box-cases.md` mapping.
- **Fix**: titles corrected after re-reading the brief. **Retest**: `grep "BB-"` mapping matches the brief. **Status**: Closed.

## Integration defects (found when the three members' work was joined, 2026-12-26)

Details and how each was confirmed: `docs/INTEGRATION_CHANGES.md` section 2. All are **Closed** on
`integration/full-project` (commits ce6b338, c604d73, d0079c9) and each has a test in the integration suites.

| ID | Title | Severity | Priority | Status | Fixed in commit |
|---|---|---|---|---|---|
| I-1 | Prisma client could not be generated after the merge (missing `Organization` relations) | **Critical** | High | Closed | ce6b338 |
| I-2 | Procurement models used cuid ids and no relations | Medium | Medium | Closed | ce6b338 |
| I-3 | Child rows had no `organizationId`; nested creates not tenant-scoped | **High** | High | Closed | ce6b338, c604d73 |
| I-4 | Product/warehouse ids from the request not checked against the organization | **High** | High | Closed | c604d73 |
| I-5 | No row locks: double dispatch / overselling the last unit possible | **High** | High | Closed | c604d73 |
| I-6 | Dispatch ledger balance wrong and no cost recorded | **High** | High | Closed | c604d73 |
| I-7 | Short order threw an error; no backorder rule | Medium | High | Closed | c604d73 |
| I-8 | Self-approval possible for transfers and stock counts | **High** | High | Closed | c604d73 |
| I-9 | Returns not checked against what was sold | **High** | High | Closed | c604d73 |
| I-10 | Document numbers from `count() + 1` (duplicates under load) | Medium | Medium | Closed | c604d73 |
| I-11 | Procurement controller had no access decorators and took `organizationId` from the body | **Critical** | High | Closed | c604d73 |
| I-12 | Goods receipt did not add stock | **High** | High | Closed | c604d73 |
| I-13 | Web pages called a missing route and used `pageSize=200` | Medium | Medium | Closed | c604d73, d0079c9 |
| I-14 | Transfers page missing; procurement/finance placeholders; dashboard sample data | Medium | Medium | Closed | d0079c9 |
| I-15 | Plan-limit counters for products and warehouses never registered | Medium | Medium | Closed | c604d73 |
