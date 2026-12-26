# Test execution report (whole application)

Date: 2026-12-27 · Branch: `finish/remaining-work` · Environment: Windows 11, Node 26.15.1, PostgreSQL
(`stocklayer_test`), Chromium via Playwright 1.66.

## 1. Execution summary

| Suite | Command | Total | Executed | Passed | Failed | Blocked | Not executed |
|---|---|---|---|---|---|---|---|
| Types | `npm run typecheck` | 3 workspaces | 3 | 3 | 0 | 0 | 0 |
| Code rules | `npm run lint` | 2 workspaces | 2 | 2 | 0 | 0 | 0 |
| Unit (white box) | `npm test` | 292 | 292 | 292 | 0 | 0 | 0 |
| API end-to-end (black and white box) | `npm run test:e2e` | 173 | 173 | 173 | 0 | 0 | 0 |
| Browser (black box, desktop and phone) | `npm run test:browser` | 43 | 43 | 43 | 0 | 0 | 0 |
| **Automated tests together** | | **508** | **508** | **508** | **0** | **0** | **0** |
| Brief cases BB-01 to BB-15 | [black-box-cases.md](black-box-cases.md) | 15 | 15 | 15 | 0 | 0 | 0 |

Outputs of the real runs: `evidence/api-tests-2026-12-27.txt` (types, rules, unit, API), `evidence/browser-e2e-2026-12-27.txt`,
`evidence/coverage-2026-12-27.txt`. After the browser run only unit tests and documents were added, no application code.
The production build (`npm run build`) also finished without an error.

## 2. Defect summary (details in [bug-board.md](bug-board.md))

| Severity | Found | Fixed | Closed | Open |
|---|---|---|---|---|
| Critical | 2 | 2 | 2 | 0 |
| High | 10 | 10 | 10 | 0 |
| Medium | 11 | 11 | 11 | 0 |
| Low | 7 | 7 | 7 | 0 |
| **Total** | **30** | **30** | **30** | **0** |

## 3. Coverage summary

Tool: Vitest 5.1.2 with `@vitest/coverage-v8`. Command: `npm run test:cov:all` (unit and API tests together, 465 tests).

| Measure | Target of the brief | All API code | Cost and finance engine* | Security logic* |
|---|---|---|---|---|
| Statements | 80%; finance and security 90% | **93.09%** | **98.74%** | **97.84%** |
| Branches | 70% | **79.15%** | 91.04% | 93.19% |
| Functions | – | 94.07% | 100% | 98.65% |
| Lines | – | 95.36% | 100% | 99.68% |

\* Engine = `costing.service`, `analysis`, `reorder`, `reorder-rules.service`, `payables.service`. The whole finance and
purchasing part (8 files, with orders and reports) has 95.35% statements. Security = 16 files: login, sessions, guards,
tenant layer, role rules, limits, subscription, approvals and audit. The groups are added up from the file table.

The web application has no coverage number; the browser tests check it.

## 4. Retest and regression

All suites ran again at the end of each step:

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
| Remaining work A (platform) | 242/242 | 139/139 | 35/35 |
| Remaining work B (inventory) | 271/271 | 154/154 | 35 old tests in one run; 4 new ones in a second run after a wrong selector in the new test was fixed |
| Remaining work C (purchasing, finance) | 288/288 | 173/173 | 43/43 |
| Final run | 292/292 | 173/173 | 43/43 (run of step C) |

- Every fixed defect was tested again by the test that found it or by a new one, and that test stays.
- No test was deleted, skipped or made weaker. One old check was changed on purpose: the demo data now has 5 products
  instead of 4, so `seed.e2e-spec.ts` expects 5.
- First runs with failures are written in `docs/PROGRESS.md`.

## 5. Known limitations and remaining risks

1. **Emails:** tests use a fake transport. Nobody has recorded a check with a real mail server yet.
   `[TEAM TO FILL IN: result of npm run mail:test, without the address]`
2. The payment for the plan is a **demo**. Payments to suppliers are only recorded.
3. The subscription state changes at the **next request** of the organization, not on a timer.
4. Request counters are in memory: they restart with the API and count per process.
5. One shared database: isolation depends on the tenant data layer, not on PostgreSQL row-level security.
6. Only Chromium was tested. No automatic accessibility scan, no load test, no test with real users.
7. The Docker files were not built, and the application is not deployed.
8. Not built: see "Planned" in `02_Requirements/FRS.md`.
9. A person can split a large stock change into small ones to avoid the approval. Each one is in the audit log.

## 6. QA recommendation

**Ready with known issues.** All 508 automated tests and all 15 cases of the brief pass, the coverage targets are met,
and no defect is open. The known issues are the points in section 5.

This recommendation was written with the test results by the AI assistant. The sign-off belongs to a person:

| Role | Name | Date | Decision |
|---|---|---|---|
| QA Engineer (Member 2) | `[TEAM TO FILL IN]` | `[TEAM TO FILL IN]` | `[TEAM TO FILL IN]` |
