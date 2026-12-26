# 07_Testing_QA: StockLayer

Scope of this folder: the **SaaS platform, security and shared UI** part of StockLayer (Member 1).
After the integration (2026-12-26) the brief cases of Members 2 and 3 also run, on the joined code (see
`black-box-cases.md`). Members 2 and 3 should review them and add their own white-box cases.

| File | Contents |
|---|---|
| [test-strategy.md](test-strategy.md) | Test strategy and test plan: levels, tools, environments, entry/exit criteria |
| [black-box-cases.md](black-box-cases.md) | All brief black-box cases BB-01 to BB-15 plus extra platform cases, with real results |
| [white-box-cases.md](white-box-cases.md) | White-box cases: tenant middleware, RBAC middleware, subscription service, audit service, transactions |
| [execution-report.md](execution-report.md) | Execution summary, defects by severity, coverage, regression, risks, QA recommendation |
| [bug-board.md](bug-board.md) | Defect list with all required fields (also ready to copy to GitHub Projects) |
| [evidence/](evidence/) | Raw outputs copied from the real runs (coverage table, test runner summaries, browser run) |

## How to run every test (from the repository root)

```bash
npm run typecheck        # TypeScript, all workspaces
npm run lint             # oxlint (api) + eslint (web)
npm test                 # API unit tests (Vitest)
npm run test:e2e         # API end-to-end tests against stocklayer_test (Vitest + Supertest)
npm run test:browser     # Browser tests (Playwright: desktop Chrome + Pixel 7)
npm run test:cov:all     # Coverage of unit + API e2e together (Vitest, v8 provider)
```

The e2e and browser tests use only `DATABASE_URL_TEST`; the config refuses to start if that database
name does not end in `_test` or equals the main database.
