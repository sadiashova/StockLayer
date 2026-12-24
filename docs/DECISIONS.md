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
| D25 | Tenant isolation is done in **one Prisma client extension** (`TenantPrismaService`) driven by an explicit registry (`tenant-models.ts`), not by PostgreSQL Row-Level Security. | One place to read and test (pure `scopeArgs` function, 100% branch tests). A unit test parses the `.prisma` files and fails if a model with `organizationId` is not registered. RLS is noted as a future second layer. |
| D26 | The tenant client **refuses** unregistered models, platform tables (Session, UserToken, LoginAttempt, RolePermission) and any call without a logged-in organization. | Fail closed: a forgotten registration or a Super Admin call through tenant code is an error, never a silent cross-tenant query. |
| D27 | If a caller passes its own `organizationId` filter, it is **kept with AND** instead of being overwritten. | Overwriting would silently switch to the session's tenant; keeping it makes a wrong id match nothing. |
| D28 | Related ids sent by a client (e.g. `roleId`) are always **loaded through the tenant client first**; nested `connect` is not used for tenant data. | Prisma query extensions see only the top-level query, so a nested `connect` to another tenant's id would not be scoped. |
| D29 | Raw SQL (`$queryRaw`) is used only for row locks (`SELECT ... FOR UPDATE`) and always with the session's `organizationId`. | Raw queries bypass the extension; keeping them rare and reviewed limits the risk. |
| D30 | Malformed ids in URLs return **404**, not 400. | Same answer as "missing" and "other tenant's" (rule 3). |
| D31 | Role rule: a role may be given only if its **rank ≤ the actor's rank AND all its permissions are the actor's permissions**. Equal rank is allowed (an Admin can make another Admin). | Rule 10, with the permission check as a second guard in case custom roles are added later. |
| D32 | Nobody can change their **own** role or status; only users with rank ≤ yours can be managed. | Prevents self-promotion and locking yourself out. |
| D33 | Role and status changes **lock the organization row** (`FOR UPDATE`) before counting Owners. | Two Owners demoting each other at the same time cannot leave zero Owners (tested with parallel requests). |
| D34 | Active users are **never deleted**, only deactivated; only pending invitations can be deleted. | Keeps audit history and approvals linked to real users. |
| D35 | Invitations: 7-day one-time link; accepting it sets the password, activates the user and marks the email verified. Password reset links last 1 hour, verification links 24 hours. | Common, simple defaults. |
| D36 | Emails are **not sent**; `DevMailerService` prints them to the API console and keeps the last 50 in memory for tests. | Project rule: no real emails. A real provider can replace the class later. |
| D37 | Deactivating a user revokes **all** their sessions immediately. | Rule 8; tested end to end. |
| D38 | Email stays globally unique, so "Add user" says when an email already has an account (409). | Needed to explain the failure; the email is not linked to any organization in the message. |
| D39 | Plan limits are enforced by locking the **organization row** (`SELECT ... FOR UPDATE`) and counting inside the same transaction as the insert. | Simple and correct under concurrency without counters that can drift; tested with 10 parallel requests. |
| D40 | Seats: **active and invited** users count toward the user limit; deactivated users do not. Reactivation must fit in the plan. | An invitation reserves a seat; deactivating is how an organization frees one. |
| D41 | Plan-limit refusal is **403 `PLAN_LIMIT_REACHED`** with a message that names the plan, the limit and the next step. | BB-09 asks for a clear message; 403 = "not allowed with your plan". |
| D42 | Audit rows are **never written inside a business transaction**; `audit.track()` wraps the transaction. | Keeps the row when the transaction rolls back, and avoids pool exhaustion (a transaction holding a lock waiting for a second connection). Found by the parallel test. |
| D43 | Counters for warehouses/products are **registered by Member 2's module**; until then the usage shows "not counted yet". A test-only table stands in for them in `stocklayer_test`. | Products and warehouses belong to Member 2 (team decision); the limit logic can still be tested now. |
| D44 | Third demo organization **Rajshahi Mini Mart** on the Starter plan with all 3 seats used. | Lets the plan-limit refusal (BB-09) be shown live in the demo. |
| D45 | Audit log dates are filtered as whole days in **Asia/Dhaka**; sorting newest first by default. | The default organization timezone (team decision). |
| D46 | The audit log is **read-only**: there is no update or delete endpoint. | An audit trail must not be editable. |
| D47 | Dashboard widgets come from one **registry** (`components/dashboard/widgets.tsx`) filtered by permission; sample widgets have a dashed border, a "Sample data" badge and a "not real" note. | Members 2 and 3 plug in without touching the dashboard page; nobody mistakes sample numbers for real ones. |
| D48 | Charts: one-series bar chart with theme colours, 24px max bar, 4px rounded end, hover tooltip and a "View as table" toggle; no categorical palette needed yet. | Accessible (numbers never chart-only), works in light and dark mode. A multi-series palette must be validated when one is needed. |
| D49 | Tables become **cards on phones** (below 768px) with a sort dropdown; the permission matrix scrolls inside its own box. | No sideways page scrolling on phones (checked by a Playwright test on a Pixel 7 profile). |
| D50 | Dialogs use the native `<dialog>` element; the start field is chosen after `showModal()` (`data-autofocus`), and focus returns to the opening button. | Keyboard users land in the right field and do not lose their place; a Playwright test found that React `autoFocus` runs too early. |
| D51 | The subscription lifecycle (trial ending, period renewal, scheduled downgrade) is applied **lazily on the next request** of that organization (`SessionService.resolve`), with an optimistic `updatedAt` check, not by a background job. | No scheduler to deploy; the state is correct whenever anyone looks; two parallel requests cannot apply it twice. |
| D52 | **Demo payment**: a clearly labelled demo action ("Demo only: no real payment is taken"; the confirm dialog says "DEMO PAYMENT: no money is charged") turns a trial or expired subscription into ACTIVE for 30 days. No card data is ever asked for. | Brief allows a simulated payment; project rule: no real payment accounts. |
| D53 | Upgrade and downgrade between paid plans need `subscription.manage` (Owner). Upgrade applies at once; a downgrade is stored as `pendingPlanId` and applied at `currentPeriodEnd`; it can be cancelled before that. | Team decision; no refunds or proration logic needed. |
| D54 | **Approvals** use an executor registry: each module registers a type with a Zod schema, a decide permission and an `execute` function. The requester can never decide their own request (`canDecide`). | One reviewed workflow for every module; rule "no self-approval" lives in one pure, tested function. |
| D55 | Deciding is a **claim** (`updateMany ... where status = PENDING`); only one approver can win. If `execute` fails, the request returns to PENDING with the error message. | Race-safe without locks; a failed action is never shown as approved. |
| D56 | The approved action runs with the **approver's** permissions and role rules (e.g. `UsersService.changeRole` as the approver). | The requester cannot gain power through an approval. |
| D57 | Users who cannot list users get the choices for a request form from `GET /approvals/types/:type/options` (name + id only, filtered by the executor). | Lets an Inventory Manager request a role change without `users.read`. |
| D58 | Password reset request always answers **204** (no hint whether the email exists), max 3 links per email per hour; reset revokes all sessions and clears the login lock. | Rule 7 (no account enumeration) and standard reset hygiene. |
| D59 | Email verification is **not required to log in**; unverified users see a banner with "Send link again" (max 5 per hour). | Simple onboarding; verification is shown and auditable without blocking the demo. |
| D60 | Super Admin suspends an organization only with a **written reason** and a confirmation dialog; suspension revokes all its sessions; both actions are audited with the target organization's id. | Rules 8 and 9; BB-15 (critical action needs confirmation). |
| D61 | Failed-login monitoring: an organization admin sees only its own users' failed logins and locks (`users.manage`); the Super Admin sees all on `/admin`. | Tenant isolation for security data. |
| D62 | Optional items (branding, custom roles, widget customisation, CSV/PDF export) are **planned only** (`docs/OPTIONAL_FEATURES_PLAN.md`). | Core and security work first (user decision: security before nice design). |
