# Pull request text

Base: `main` · Compare: `finish/remaining-work`. Copy the title and everything below the line.

**Title:** StockLayer: complete application with tests and submission documents

---

## What this brings

`main` has only the project setup. This pull request adds the whole application of the three members, joined and tested.

- **Platform:** registration, login, roles, tenant isolation, approvals, audit log, plans, admin console
- **Inventory and sales:** products and units, warehouses, stock ledger, orders with reservation and backorder, transfers, returns, counts
- **Purchasing and finance:** suppliers, purchase orders, partial receipts, FIFO and average cost, profit, reorder, payments, purchase returns
- **New:** period filter on the dashboard, tax on sales and purchase orders, slides, bug table, three fixes (BUG-016 to BUG-018)
- **Documents:** folders `01` to `10`

## Look at this first

1. **Tenant isolation:** `apps/api/src/core/tenancy/`. The organization comes only from the login session.
2. **Stock and cost in one transaction:** row locks against selling the last unit twice.
3. **Tax rules:** `packages/shared/src/tax.ts` and decision D95. Costs and profit stay without tax. Supplier debts now include it.

## Database

Five migrations, all additive. Existing orders get zero tax. After the merge:

```bash
npm install
npm run db:deploy
npm run db:seed
```

## Tests (27 December 2026, on a local computer)

| Check | Result |
|---|---|
| Types, lint, production build | no errors |
| Unit | 307 of 307 |
| API end-to-end | 184 of 184 |
| Browser | 47 of 47 |
| Coverage of the API | 93.37% statements, 79.33% branches |
| Install from a fresh copy, following the README | works |

There is no CI, so these runs are not repeated on GitHub.

## Known limits

- Not deployed; the Docker images were not built. The plan payment is a demo.
- Tested in Chromium only. No load test and no test with real users.
- Large parts were written with an AI assistant (`09_AI_Usage/`). Each member should review their own area before the merge.
- Planned, not built: `docs/OPTIONAL_FEATURES_PLAN.md`

## Before the merge

- [ ] Member 1 looked at the platform
- [ ] Member 2 looked at inventory and sales
- [ ] Member 3 looked at purchasing and finance
- [ ] `docs/TEAM_ANSWERS.md` is answered

🤖 Generated with [Claude Code](https://claude.com/claude-code)
