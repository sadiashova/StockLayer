# Test execution report (all members, after integration)

Date: 2026-12-26 · Branch: `integration/full-project` (Members 1, 2 and 3 joined) · Environment: Windows 11,
Node 26.15.1, PostgreSQL (`stocklayer_test`), Chromium via Playwright 1.66.

## 1. Execution summary

| Suite | Command | Total | Executed | Passed | Failed | Blocked | Not executed |
|---|---|---|---|---|---|---|---|
| Static: typecheck | `npm run typecheck` | 3 workspaces | 3 | 3 (exit 0) | 0 | 0 | 0 |
| Static: lint | `npm run lint` | 2 workspaces | 2 | 2 (exit 0) | 0 | 0 | 0 |
| API unit (white box) | `npm test` | 205 | 205 | 205 | 0 | 0 | 0 |
| API e2e (black + white box) | `npm run test:e2e` | 116 | 116 | 116 | 0 | 0 | 0 |
| Browser e2e (black box, desktop + phone) | `npm run test:browser` | 33 | 33 | 33 | 0 | 0 | 0 |
| **Automated total** | | **354** | **354** | **354** | **0** | **0** | **0** |
| Brief black-box cases BB-01 to BB-15 | see `black-box-cases.md` | 15 | 15 | 15 | 0 | 0 | 0 |

Raw outputs: `evidence/api-tests-2026-12-26.txt` (unit + API e2e), `evidence/browser-e2e-2026-12-26.txt`.
The coverage run (`npm run test:cov:all`) executes unit and API e2e together: 28 files, 321 tests, all passed
(its output was read in the terminal and not saved as a file). Earlier Member 1 runs (2026-12-25) are kept in
the other `evidence/` files.

New in this run: `test/integration.e2e-spec.ts` (18 API tests: brief cases BB-04 to BB-13 for inventory and
procurement, two race tests, the stock invariant) and `e2e/integration.spec.ts` (5 browser tests).
Tests changed on purpose during the integration are listed in `docs/INTEGRATION_CHANGES.md` section 6.

## 2. Defect summary (details in `bug-board.md`)

| Severity | Found | Fixed | Closed | Open |
|---|---|---|---|---|
| Critical | 2 | 2 | 2 | 0 |
| High | 8 | 8 | 8 | 0 |
| Medium | 9 | 9 | 9 | 0 |
| Low | 6 | 6 | 6 | 0 |
| **Total** | **25** | **25** | **25** | **0** |

10 defects from the Member 1 phases (BUG-001 to BUG-010) and 15 found while joining the three members' work
(I-1 to I-15, both Critical ones are integration defects).

## 3. Coverage summary

Tool: Vitest 5.1.2 with `@vitest/coverage-v8`. Command (repository root): `npm run test:cov:all`.

| Measure | Target | Result (all API code, 2026-12-26) | Security logic (2026-12-25 run; not measured separately after the integration) |
|---|---|---|---|
| Statements | ≥ 80% | **90.34%** ✔ | **97.84%** ✔ (target 90%) |
| Branches | ≥ 70% | **74.27%** ✔ | **93.55%** ✔ (target 90%) |
| Functions | – | 88.99% | 98.65% |
| Lines | – | 90.81% | 99.68% |

Statement coverage by area (2026-12-26): procurement/finance 91%, dashboard 98%, stock 88%, transfers 85%,
returns 85%, reconciliation 83%, sales 73%, products 71%, warehouses 58%. The overall numbers fell from the
Member 1 run (94.88% / 80.53%) because the inventory code joined; they still meet the targets.
"Critical financial logic 90%": the procurement area (FIFO, WAC, GRN, valuation, profit) is at 91% statements.
The web app has no coverage number: it is tested by the browser tests only.

## 4. Retest and regression

- The full suite (static checks, unit, API e2e, browser) ran at the end of every phase. Results per phase
  (from `docs/PROGRESS.md`):

| Phase | Unit | API e2e | Browser |
|---|---|---|---|
| 1 Database and seed | 17/17 | 8/8 | – |
| 2 Onboarding and login | 68/68 | 22/22 | 7/7 |
| 3 Tenant isolation and RBAC | 120/120 | 58/58 | 13/13 |
| 4 Audit log and plan limits | 125/125 | 69/69 | 16/16 |
| 5 Shared UI and dashboard | 125/125 | 72/72 | 21/21 |
| 6 Remaining features | 138/138 | 92/92 | 28/28 |
| 7 Testing and QA (white-box additions) | 171/171 | 92/92 | 28/28 (Phase 6 run; no web change in Phase 7) |
| 8 Documents + deployment config (`TRUST_PROXY` setting and its 12 tests) | 183/183 | 92/92 | 28/28 |
| Integration (`integration/full-project`, 2026-12-26) | 205/205 | 116/116 | 33/33 |

- Every fixed defect was retested by the test that found it or a new one, and that test stays in the suite.
  No test was deleted, skipped or weakened to make a run pass.

## 5. Known limitations and residual risks

1. **Emails**: sent by SMTP only when `SMTP_HOST` is set; otherwise links are printed to the API console. No real
   email was sent during testing (the mail tests use a fake transport).
2. **Demo payment** is a simulation; no payment gateway is integrated.
3. **Subscription lifecycle runs on the next request** of the organization, not on a schedule; an inactive
   organization can show TRIALING in the admin list after its trial end until someone from it signs in.
4. **Rate limits cover login (per email and per IP) and reset/verification mails (per account)**, counted in the
   database. Other endpoints (e.g. registration) have no general request limiter yet; one should be added at the
   reverse proxy or with `@nestjs/throttler` before production.
5. **Single database, shared schema**: isolation depends on the shared tenant data layer (tested heavily), not on
   PostgreSQL row-level security. Raw SQL is limited to row locks with the session organization (D29).
6. No automated accessibility scanner (axe) and no cross-browser run (Chromium only).
7. Not built (see `docs/REMAINING_WORK.md`): supplier payments, supplier comparison, RFQ, purchase returns,
   bins, serial numbers, CSV import, stock aging/dead-stock analysis, units-of-measure conversion rules.
8. Sales returns and transfers keep the original layer cost; they do not change the weighted average cost.
9. Warehouse code has the lowest coverage (58% statements); more tests are needed there.

## 6. QA recommendation

**Ready with known issues**: all 354 automated tests pass, all 15 brief black-box cases pass, coverage
targets are met, and no Critical or High defect is open. The known issues above are features not built yet or
documented simplifications, not open defects. Members 2 and 3 should review the cases for their modules.
