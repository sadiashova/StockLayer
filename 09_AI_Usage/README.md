# 09_AI_Usage

This file records how AI was used for the platform part, the integration and the remaining work of all three areas, honestly and completely, so markers can see what was
generated and what a person checked. **The "Human verification" column is left empty on purpose: the student
fills it in after reviewing each item.**

## 1. Tools

| Tool | Version / model | Used for |
|---|---|---|
| Claude Code (VS Code extension, agent mode) | Claude Opus 5.5 | Planning, writing code, tests and documents, running commands (typecheck, lint, tests, builds), local Git commits |
| The project's own test tools | Vitest, Supertest, Playwright | Checking the AI-written code (results in `07_Testing_QA/`) |

The AI worked only inside the project folder, used only the `stocklayer` and `stocklayer_test` databases
(only `stocklayer_test` was wiped), never read or printed `.env` values, did not push, deploy or send emails.

## 2. Main prompts

| # | Prompt (summary) | Full text |
|---|---|---|
| P1 | Member 1 build prompt: role, scope, security rules, tech stack, phases 0–8, "explain in easy Bangla/English", tests every phase | `docs/Member_1_Prompt.md` |
| P2 | "Next phase e jau" (continue to the next phase) | chat |
| P3 | Use the name StockLayer; explain task 2 | chat |
| P4 | Make e2e tests use `DATABASE_URL_TEST` so tests never touch the main database | chat |
| P5 | "Build Phases 1 to 8 in one run": loop per phase (plan → build + tests → run checks → browser/endpoint check → PROGRESS → VIVA_NOTES → local commit), failure rules, safety limits, decisions on plans/trial/suspension, final report | chat (rules summarised in `docs/PROGRESS.md` and `docs/DECISIONS.md`) |
| P6 | "StockLayer: finish authentication, join all three members' work, and list what is left": read the brief and task split, optional SMTP, new branch `integration/full-project`, `--no-ff` merges, fix integration problems, tests, documents, `docs/REMAINING_WORK.md`, team messages; safety limits (no push, no history rewrite, only `stocklayer_test` may be wiped, no test weakened) | chat (summarised in `docs/INTEGRATION_CHANGES.md` and `docs/PROGRESS.md`) |

| P7 | "Read docs/Remaining_Work_Prompt.md and follow it. Start with Part A.": finish the open work of all three areas, tests, documents and submission folders; never open `.env`, no real emails, no push | `docs/Remaining_Work_Prompt.md` |
| P8 | "Read docs/Final_Finish_Prompt.md and follow it. Start with Part 1.": dashboard period, tax on orders, slides, bug table, clean install test, questions for the team | `docs/Final_Finish_Prompt.md` |

Prompts of Members 2 and 3 for their own branches: `[TEAM TO FILL IN: tools and prompts, or "no AI used"]`

## 3. Generated outputs and verification

| # | Output (commit) | What the AI produced | How the AI checked it | Human verification (student) |
|---|---|---|---|---|
| O1 | `1912e61` setup | Monorepo (NestJS API, Next.js web, shared package), env checks, `.env.example` | Typecheck, lint, health test | |
| O2 | `009a53b` Phase 1 | Prisma platform schema, role/permission matrix, plans, idempotent seed | Unit 17, e2e 8; seed run twice on main DB | |
| O3 | `a5adf7e` Phase 2 | Registration wizard, login/logout, sessions, CSRF, login limits, deny-by-default guards | Unit 68, API e2e 22, browser 7 | |
| O4 | `80d522d` Phase 3 | Tenant data layer, users/roles/settings, role rules, invites | Unit 120, API e2e 58, browser 13 | |
| O5 | `79ed2ea` Phase 4 | Plan limits with row locks, audit log, subscription view, Rajshahi demo org, teammate guide | Unit 125, API e2e 69, browser 16 | |
| O6 | `27bf0c1` Phase 5 | Dashboard, widget registry, chart with table view, dialog focus fix | Unit 125, API e2e 72, browser 21 | |
| O7 | `c09d8fd` Phase 6 | Subscription lifecycle, demo payment, upgrade/downgrade, admin console, password reset, email verification, approvals, reports | Unit 138, API e2e 92, browser 28 | |
| O8 | `e8776cd` Phase 7 | White-box tests, coverage config, `07_Testing_QA` report and bug board | Unit 171, API e2e 92; coverage 94.88% statements / 80.53% branches | |
| O9 | Phase 8 | `03_UI_UX`, `04_Architecture`, `06_Application`, this file, Dockerfile, Compose, Caddy, `TRUST_PROXY` setting | Unit tests for `TRUST_PROXY`; production builds; compose config check (Docker images not built) | |
| O10 | all phases | `docs/DECISIONS.md`, `docs/PROGRESS.md`, `docs/VIVA_NOTES.md`, `docs/FOR_TEAMMATES.md`, `docs/OPTIONAL_FEATURES_PLAN.md` | Cross-checked against code (several wrong statements were found and corrected while writing) | |
| O11 | `8b5572c` SMTP | Optional SMTP mailer with console fallback; `.env.example` placeholders | Mailer unit 7, mail e2e 4 (no real email sent) | |
| O12 | `6b53de4`, `69270af` merges | `--no-ff` merges of Member 2 and Member 3 branches into `integration/full-project` (their code unchanged in the merges) | `git log`; typecheck after merge showed the problems I-1 to I-15 | |
| O13 | `ce6b338` database | Joined inventory + procurement schema, organization relations, migration `20261226090000_inventory_procurement`, tenant model list | `prisma generate`, migration applied to `stocklayer_test` and (by `db:deploy`) `stocklayer` | |
| O14 | `c604d73` integration | Row locks, cost layers + FIFO consumptions, WAC on receipt, COGS entries, backorder, expiry rule, no self-approval, safe document numbers, procurement/finance services and controllers, live dashboard widgets, plan-limit counters | Unit 205, API e2e 116 (integration suite 18 incl. race tests), coverage 90.34% statements / 74.27% branches | |
| O15 | `d0079c9` web + seed | Transfers, procurement (orders, suppliers, reorder) and finance pages, live widgets, `errorText`, demo inventory seed | Browser 33/33; `npm run build`; seed run on main DB (FIFO 16,000 / WAC 16,500); 24-step walkthrough through the web proxy on the test DB | |
| O16 | `1e9bb8c` + docs | Allocate test; `docs/INTEGRATION_CHANGES.md`, D66–D80, API reference, ERD, `07_Testing_QA`, `06_Application` SMTP guide, `docs/REMAINING_WORK.md` | Checked against code and test files; test numbers copied from real runs | |

| O17 | `674c334` | Email check, request limits, approval of large changes, CSV export | Unit 242, API 139, browser 35 | |
| O18 | `aa62e8f` | SKU, units, goods in transit, inventory reports, unit tests | Unit 271, API 154, browser 35 + 4 | |
| O19 | `95c2ff5` | Limits per warehouse, payments, purchase returns, analysis, reports | Unit 288, API 173, browser 43 | |
| O20 | Commit after `95c2ff5` | Folders 01, 02, 05, 08, 10; root README; QA documents; more tests for the cost engine | Test names in `02_Requirements` checked by a script; sample reports exported from the application; market facts read on the linked pages; unit 292 | |
| O21 | `d972364` | Dashboard period filter; tax on sales and purchase orders | Unit 307, API 184, browser 47 | |
| O22 | `acc54c8` and the commit after it | Three fixes (BUG-016 to BUG-018); slides, bug table, demo script, pull request text, `docs/TEAM_ANSWERS.md` | Demo script done step by step in the application; slides looked at as images; clean install in a new folder; unit 307, API 184, browser 47 | |

`[TEAM TO FILL IN: the column "Human verification" above: who checked it, how, and when]`

O17 to O22 were made with Claude Opus 5.6.

## 4. Problems the AI made and fixed (examples)

- Audit rows written inside a locked transaction caused timeouts under parallel load (found by its own test).
- Test titles were labelled with wrong brief IDs (BB-13/14/15); corrected after reading the brief again.
- Documentation drafts contained wrong details (error messages, a status code, demo plan of an organization,
  the purpose of `SESSION_SECRET`); each was checked against the code and corrected before committing.

- During the integration the AI first wrote the demo seed to use Nest's dependency injection under `tsx`, which
  does not emit decorator metadata; the services came out empty. It was rebuilt to create the services by hand.
- Validation messages for single fields were not shown in the web pages (only "Validation failed"); `errorText()` was added.
- AI-written integration code first failed lint (a useless spread, a sort without a compare function, React
  state set inside an effect); each was fixed in the code, not by turning the rule off.

- In the last part, two new browser tests expected wrong numbers, because another test file had changed the same product.
  The application was right and the tests were corrected.
- Search summaries gave a price and features for local products that could not be found on the makers' pages. They were left out
  of the market research.

These show why every AI output must be reviewed by a person: please fill in the verification column.

## 5. What the student should check (suggested)

1. Read `docs/DECISIONS.md` and agree or change each decision.
2. Run the app and walk through the 10-step checklist in the final report.
3. Run `npm test`, `npm run test:e2e`, `npm run test:browser` yourself and compare with `07_Testing_QA`.
4. Review the security rules in `04_Architecture/security-design.md` against the code.
5. Be able to explain every file listed in `docs/VIVA_NOTES.md`.
