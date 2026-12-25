# 09_AI_Usage: Member 1 (platform, security, shared UI)

This file records how AI was used for Member 1's part, honestly and completely, so markers can see what was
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

## 4. Problems the AI made and fixed (examples)

- Audit rows written inside a locked transaction caused timeouts under parallel load (found by its own test).
- Test titles were labelled with wrong brief IDs (BB-13/14/15); corrected after reading the brief again.
- Documentation drafts contained wrong details (error messages, a status code, demo plan of an organization,
  the purpose of `SESSION_SECRET`); each was checked against the code and corrected before committing.

These show why every AI output must be reviewed by a person: please fill in the verification column.

## 5. What the student should check (suggested)

1. Read `docs/DECISIONS.md` and agree or change each decision.
2. Run the app and walk through the 10-step checklist in the final report.
3. Run `npm test`, `npm run test:e2e`, `npm run test:browser` yourself and compare with `07_Testing_QA`.
4. Review the security rules in `04_Architecture/security-design.md` against the code.
5. Be able to explain every file listed in `docs/VIVA_NOTES.md`.
