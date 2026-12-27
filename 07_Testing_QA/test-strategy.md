# Test strategy and test plan

## 1. Goals

1. Prove that one organization can never see or change another organization's data.
2. Prove that every protected action checks the user's permission on the server (deny by default).
3. Prove the SaaS rules: registration, login, plan limits, trial, read-only, upgrade/downgrade, suspension.
4. Prove that critical actions are audited, including failed ones.
5. Show that the shared UI works with a keyboard and on a phone.
6. Prove that stock, cost and debt stay correct, also when two people act at the same moment.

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
- **Concurrency**: 10 orders for the last unit; the same goods receipt twice; two payments at once; 10 parallel creates against a limit of 2; two Owners demoting each other; two approvers deciding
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

## 7. Not tested

Speed under load, other browsers than Chromium, screen readers, real email delivery, and the Docker setup. Web components
are tested through the browser tests only.

## 8. Data for parallel runs

API test files run at the same time, each worker in its own schema (`t1` to `t3`) of `stocklayer_test`. The browser tests
use the schema `browser` and a production build (decision D85).
