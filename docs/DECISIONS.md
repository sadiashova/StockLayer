# Decisions log (Member 1)

Small technical decisions taken without asking, with the reason. "Team decision" rows
were given by the user; "Demo assumption" rows are values not in the brief.

| # | Decision | Reason |
|---|---|---|
| D1 | Product name **StockLayer** (brief calls it StockPilot 360). | Team decision. |
| D2 | **Vitest** instead of Jest for API tests. | NestJS 12 is ESM-only and scaffolds Vitest; Jest needs heavy ESM setup. The brief allows "Jest/Vitest". Same `describe/it/expect` style. |
| D3 | **Prisma 7.10** instead of Prisma 8. | Prisma 8 is a new cloud-platform CLI and `@prisma/client` 8 does not exist yet; 7.10 is stable and documented. |
| D4 | Node.js **26 LTS** required (`^22.22.3 || >=24.15`). | NestJS 12 tooling and Prisma 7 refuse older Node 22 versions. |
| D5 | One `.env` in the repo root; e2e tests use `DATABASE_URL_TEST` with three guards (set, different from main, name ends `_test`). | Tests wipe their database; the main database must never be touched. |
| D6 | **Demo assumption:** plans Starter / Growth / Business with the limits and BDT prices in `packages/shared/src/plans.ts`. | Team decision table; values are not in the brief. |
| D7 | Roles are stored **per organization** (8 rows copied from `ROLE_TEMPLATES` at onboarding). | Makes the Role table tenant-owned like everything else and lets custom roles be added later without special cases. |
| D8 | **Super Admin** is a flag on `User` (`isSuperAdmin`, `organizationId = null`), not an organization role. | A platform operator does not belong to any tenant; this keeps all org roles inside their org. |
| D9 | Email addresses are **unique across the platform**; one user belongs to one organization and has one role. | Login needs only email + password (no "choose organization" step); simple and safe. |
| D10 | Permission keys for Member 2 and Member 3 (inventory/sales/procurement/finance) are a **proposal** in `packages/shared/src/permissions.ts`. | Needed to seed the 8 roles now; teammates may rename or add keys. |
| D11 | Passwords: **Argon2id** via `@node-rs/argon2` (prebuilt, no native build step). | Rule 6; no compiler needed on Windows. |
| D12 | Session tokens, invite/reset/verify tokens: only the **SHA-256 hash** is stored. | A database leak does not give working tokens. |
| D13 | Demo accounts use `.test` email domains and one public demo password `Demo@StockLayer1`. | The brief asks for demo credentials in the README; `.test` is a reserved domain, so no real person receives mail. |
| D14 | The seed is **idempotent** and never deletes; existing demo organizations are skipped. | The main database must only change through normal migrations and additive seeds. |
| D15 | Repo-local Git author name "StockLayer Member 1". | `user.name` was not set and the student's real name must not be guessed. Change it with `git config user.name "Your Name"`. |
| D16 | Next.js **Cache Components** turned off; pages load data in the browser via `/api`. | The API is the source of truth and pages are user-specific; this keeps the frontend simple to explain. |
| D17 | Sessions in the database (not JWT), 12-hour lifetime, `SameSite=Lax`, `Secure` in production. | Rule 8: suspension/deactivation must work on the next request; a JWT would stay valid until it expires. |
| D18 | CSRF: double-submit token (`sl_csrf` cookie + `X-CSRF-Token` header) on every write, including login/register. | Rule 6; SameSite=Lax is a second layer. |
| D19 | Login limits: 5 failures per email and 20 per IP in 15 minutes (HTTP 429, same message for unknown emails), and a 15-minute lock after 5 failures in a row. | Rule 7. Trade-off: someone could lock a known email for 15 minutes; acceptable for the MVP and documented. |
| D20 | A deactivated user or suspended organization gets a specific message **only after the correct password**. | With a wrong password the answer is always the general one, so accounts cannot be discovered. |
| D21 | Registration tells the user when the **owner email** already has an account. | Needed for a usable form (BB-02 asks for meaningful errors); a small enumeration risk, limited by the login rate limits. |
| D22 | Emails are stored lower-case and trimmed. | `Info@X.test` and `info@x.test` are the same organization (prevents duplicates). |
| D23 | Browser tests start their own API (:4100) and web (:3100) servers on `stocklayer_test`, with a separate Next build folder. | Tests must never change the main database or the developer's running app. |
| D24 | Playwright browsers are installed inside `node_modules` (`PLAYWRIGHT_BROWSERS_PATH=0`). | Nothing is installed outside the project folder. |
