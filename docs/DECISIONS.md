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
| D36 | Emails are **not sent**; `MailerService` prints them to the API console and keeps the last 50 in memory for tests. | Project rule: no real emails. A real provider can replace the class later. |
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
| D63 | `TRUST_PROXY` (optional, default `loopback`) sets which proxies may report the browser IP; only named ranges or IP/CIDR values are accepted, never `true`/`*`. Docker Compose uses `loopback, uniquelocal`. | In containers the web server is not on loopback; without this every user would share one IP and the per-IP login limit could lock everyone out. Trusting all proxies would let clients fake their IP. |
| D64 | `SESSION_SECRET` stays required and validated but is **not used for signing** today (sessions = random token with hashed storage, CSRF = random double-submit token). | Nothing needs a signature yet; keeping the variable avoids a config change when signed tokens are added. Documented so nobody assumes rotating it logs users out. |
| D65 | Deployment: one server with Docker Compose (PostgreSQL, API, web, Caddy for automatic HTTPS). The API and database are not published to the internet. | Secure cookies need HTTPS; one private network keeps the same-origin cookie design; simplest to operate for a student team. |

## Integration (2026-12-26, branch `integration/full-project`)

| # | Decision | Why |
|---|---|---|
| D66 | Email: **optional SMTP** (`SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASSWORD`, `MAIL_FROM`). Without `SMTP_HOST` the console mode of D36 stays. Sending is fire-and-forget: a failed email is logged (address masked, no link) and never changes the HTTP answer. | Real emails when configured; registration and "forgot password" must not fail or reveal accounts because of a mail server. |
| D67 | Stock writes lock rows in one fixed order: **document row first, then Product rows sorted by id** (`SELECT ... FOR UPDATE`, raw SQL only here, always with the session organization). | Prevents overselling and double dispatch/receipt, and avoids deadlocks. |
| D68 | **FIFO cost layers follow the stock**: for every product and warehouse, sum of `CostLayer.remainingQty` = AVAILABLE + RESERVED. Every stock change goes through `StockService`. | One source of truth for quantity and cost; tested as an invariant. |
| D69 | Each issue records `CostLayerConsumption` rows (which layer, how many, at what cost). Transfers and returns give units back from these rows, so the new layer keeps the **original cost and receipt date**. | FIFO order and cost survive transfers and returns. |
| D70 | WAC = one weighted average per **product across all warehouses**, updated on goods receipt only (Member 3's `calculateWacAfterReceipt`). Count surpluses and manual increases are valued at that average. | Simple and standard; transfers do not change the company's average cost. |
| D71 | Every dispatch writes a `CogsEntry` with revenue, FIFO cost and WAC cost; a customer return writes a negative entry. Damaged/quarantined returns reverse revenue only. | Profit reports can show both methods side by side (BB-10). |
| D72 | Short stock on a sales order: **409 with a clear message** by default; with `allowBackorder` the available part is reserved and the rest is stored as `quantityBackordered`; "Allocate" reserves it later. | BB-06 documented backorder rule. |
| D73 | **Expired layers** cannot be reserved or dispatched (409 `EXPIRED_STOCK`); write-offs (count shortage, manual decrease) may use them. | BB-08. |
| D74 | **No self-approval** for transfers and stock counts (403), like the approvals module (D54). | Separation of duties. |
| D75 | A transfer that arrives short is closed with **CLOSED_SHORT** and a required note; the missing units stay consumed (a loss) and are shown as discrepancy per line. | Brief workflow 3: discrepancy handling. |
| D76 | Returns must name the sold order lines; quantity ≤ dispatched − already returned (sales order row locked). | Prevents fake or double returns. |
| D77 | Document numbers (`SO-`, `RET-`, `PO-`, `GRN-`) use a **transaction advisory lock** per organization and prefix. A GRN/PO number typed by the user that already exists → 409. | `count()+1` gave duplicates under parallel requests. |
| D78 | Reorder suggestion = max level − (available + open PO quantity); reserved units are not subtracted again because AVAILABLE already excludes them. | Avoids double counting between Member 2 and Member 3's formulas. |
| D79 | Plan-limit counters: products that are not DISCONTINUED, warehouses that are active. Replaces the test stand-in of D43. | Real usage on the subscription page and BB-09 for warehouses/products. |
| D80 | The demo inventory seed runs **through the real services** (built by hand, no HTTP server) for Dhaka Traders only, and is skipped when it already exists. | Same rules as the API; the brief example (FIFO ৳16,000, WAC ৳110) is visible after `npm run db:seed`. |
