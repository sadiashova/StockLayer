# 07_Testing_QA: StockLayer

This folder covers the whole application. Newest results: 2026-12-27. Members 2 and 3 should review the cases of their areas.

| File | Contents |
|---|---|
| [test-strategy.md](test-strategy.md) | Test strategy and test plan: levels, tools, environments, entry/exit criteria |
| [black-box-cases.md](black-box-cases.md) | All brief black-box cases BB-01 to BB-15 plus extra platform cases, with real results |
| [white-box-cases.md](white-box-cases.md) | White-box cases for every target in the brief, from tenant middleware to the financial engine |
| [execution-report.md](execution-report.md) | Execution summary, defects by severity, coverage, regression, risks, QA recommendation and sign-off |
| [bug-board.md](bug-board.md) | Defect list with all required fields, and how to make the online board |
| [bug-board-import.csv](bug-board-import.csv) | The same 33 defects as a table |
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
