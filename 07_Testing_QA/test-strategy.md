# Test strategy and test plan (Member 1: platform, security, shared UI)

## 1. Goals

1. Prove that one organization can never see or change another organization's data.
2. Prove that every protected action checks the user's permission on the server (deny by default).
3. Prove the SaaS rules: registration, login, plan limits, trial, read-only, upgrade/downgrade, suspension.
4. Prove that critical actions are audited, including failed ones.
5. Show that the shared UI works with a keyboard and on a phone.

Security is tested first and most deeply (target: 90% coverage of security logic).

## 2. Test levels and tools

| Level | What | Tool | Where |
|---|---|---|---|
| Static | Types, lint rules | `tsc`, oxlint, ESLint | all workspaces |
| Unit (white box) | Pure security functions, guards, services with fakes | Vitest 5 | `apps/api/src/**/*.spec.ts` |
| API integration / e2e (black + white box) | Real HTTP calls through all guards to a real PostgreSQL test database; transactions, rollback, concurrency | Vitest + Supertest | `apps/api/test/*.e2e-spec.ts` |
| Browser e2e (black box) | User flows, confirmations, keyboard use, phone layout | Playwright 1.66, desktop Chrome + Pixel 7 | `apps/web/e2e/*.spec.ts` |
| Coverage | Statement, branch, function, line | `@vitest/coverage-v8` | `npm run test:cov:all` |

## 3. Techniques used

- **Equivalence partitioning / boundary values**: plan limits (exactly at the limit, one over), lock after 5 failed
  logins (5th vs 6th attempt), trial reminder (3 days vs 4 days), token expiry, reset mail rate (3 per hour).
- **Negative testing**: invalid input with field messages, missing CSRF token, wrong role, other tenant's id,
  malformed id, expired/used links.
- **Role/tenant matrix**: the same request done as Owner, Admin, Viewer, Sales Manager, Super Admin and as
  another tenant.
- **Concurrency**: 10 parallel creates against a limit of 2; two Owners demoting each other; two approvers deciding
  the same request at once.
- **Transaction / rollback**: a failed create rolls back but its FAILURE audit row is kept.
- **Path and exception testing**: every branch of the guards, `scopeArgs`, the lifecycle function and the audit service.

## 4. Environments and data

- `stocklayer_test` database only. API e2e resets it before the run (a helper refuses any database not ending
  in `_test`); Playwright resets it once and seeds the demo data.
- Demo data: Dhaka Traders Ltd (Growth, paid), Chattogram Wholesale (Growth trial ending in 2 days), Rajshahi Mini Mart (Starter, all 3 seats used),
  plus the Super Admin.
- Browser tests run on their own ports (API 4100, web 3100), so they never touch a running dev server.

## 5. Entry and exit criteria

- Entry: typecheck and lint pass; the migration applies to the test database.
- Exit (per phase and for release): all tests pass, no open Critical/High defect, coverage at or above
  80% statements, 70% branches, 90% security logic.

## 6. Regression

The full suite (typecheck, lint, unit, API e2e, browser) was run at the end of every phase (Phases 1 to 7).
Every bug fix in [bug-board.md](bug-board.md) has a test that failed before the fix and passes after it, and that test
stays in the suite.

## 7. Out of scope for Member 1

Black-box cases BB-05, 06, 07, 08, 10, 11, 12 and the white-box targets FIFO, WAC, reorder, reservation, receiving,
fulfillment, expiry and financial engine belong to Members 2 and 3. Web UI components are tested through the
browser tests only (no React unit tests).
