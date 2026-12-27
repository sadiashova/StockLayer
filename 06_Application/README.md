# StockLayer: application setup guide

StockLayer is a multi-tenant SaaS inventory platform (the brief calls it "StockPilot 360").
Source code is in the repository root: `apps/api` (NestJS API), `apps/web` (Next.js web app),
`packages/shared` (shared permissions, plans, schemas and types).

**Deployment link**: `[TEAM TO FILL IN: URL]`. Not deployed yet; follow [DEPLOYMENT.md](DEPLOYMENT.md).

## 1. What is built (all three members, branch `finish/remaining-work`)

| Area | Status |
|---|---|
| Organization registration (3-step wizard), login/logout, sessions, CSRF, login limits | Built |
| Tenant isolation layer, users, roles (8 templates) and permission matrix, organization settings | Built |
| Audit log, plan limits (users, warehouses and products counted) | Built |
| Subscription: 14-day trial, reminder, read-only after trial, labelled demo payment, upgrade, scheduled downgrade | Built (payment is a demo) |
| Super Admin console: organizations, suspend/reactivate, failed logins | Built |
| Password reset, email verification, change password, account activity | Built (emails sent by SMTP when set, else printed to the API console) |
| Approvals workflow (no self-approval), user activity and subscription usage reports | Built |
| Dashboard with a period filter and live inventory, sales, procurement and finance widgets; tax on orders; shared UI kit, light/dark theme, phone layout | Built |
| Request limits on public endpoints, approval of large stock changes, CSV export of every report | Built |
| Branding, custom roles, widget customisation, PDF export | Only planned (`docs/OPTIONAL_FEATURES_PLAN.md`) |
| Products, warehouses, stock ledger, adjustments, sales orders (reserve, backorder, fulfil), transfers, returns, stock counts (Member 2) | Built |
| Automatic SKU, units (carton, box), goods in transit, inventory, sales and expiry reports (Member 2) | Built |
| Suppliers, purchase orders, goods receipt (partial, batch/expiry), WAC and FIFO costing, valuation, profit, reorder suggestions (Member 3) | Built |
| Limits per warehouse, supplier payments, purchase returns, stock analysis, purchasing and finance reports (Member 3) | Built |
| Supplier score, requisition and RFQ, bins, picking/packing, serial numbers, barcode/QR, images, variants, CSV import, demand forecast | Only planned (`docs/OPTIONAL_FEATURES_PLAN.md`) |

## 2. Requirements

- Node.js 26 (the project accepts ^22.22.3 or ≥ 24.15) and npm
- PostgreSQL (local install), with two databases: `stocklayer` and `stocklayer_test`

## 3. First-time setup (local)

```bash
# 0. Get the code
git clone <repository address> && cd StockLayer

# 1. Install dependencies (also generates the Prisma client)
npm install

# 2. Create your .env from the example and fill in your PostgreSQL password and a random SESSION_SECRET
cp .env.example .env          # Windows PowerShell: Copy-Item .env.example .env
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"   # use the output as SESSION_SECRET

# 3. Check the database connection (creates stocklayer and stocklayer_test if missing)
npm run db:check

# 4. Apply migrations to the main database and load demo data (safe to run again: it never deletes)
npm run db:deploy
npm run db:seed

# 5. Start API (http://localhost:4000) and web (http://localhost:3000)
npm run dev
```

For the production version run `npm run build`, then `npm run start:prod -w @stocklayer/api` and
`npm run start -w @stocklayer/web` in two terminals.

The installation can warn about "install scripts not covered by allowScripts". It can be ignored: the clean install test had the
warning and everything worked. To use other ports, change `API_PORT`, `API_URL` and `WEB_ORIGIN` together in `.env`.

Open http://localhost:3000. API docs (Swagger): http://localhost:4000/api/docs.
Emails (invites, password reset, verification) are printed in the API console while `SMTP_HOST` is empty. With SMTP set (section 6.1) they are really sent.

## 4. Demo accounts

Password for every demo account: **`Demo@StockLayer1`** (public demo password, `.test` emails only).

| Organization (plan) | Account | Role |
|---|---|---|
| Platform | `superadmin@stocklayer.test` | Super Admin (`/admin`) |
| Dhaka Traders Ltd (Growth, paid) | `owner@dhakatraders.test` | Organization Owner |
| | `admin@dhakatraders.test` | Organization Admin |
| | `inventory@dhakatraders.test` | Inventory Manager |
| | `warehouse@dhakatraders.test` | Warehouse Manager |
| | `procurement@dhakatraders.test` | Procurement Officer |
| | `sales@dhakatraders.test` | Sales Manager |
| | `finance@dhakatraders.test` | Finance Officer |
| | `auditor@dhakatraders.test` | Viewer / Auditor |
| Chattogram Wholesale (Growth trial, ends in 2 days at seed time) | `owner@ctgwholesale.test`, `admin@ctgwholesale.test`, `viewer@ctgwholesale.test` | Owner, Admin, Viewer |
| Rajshahi Mini Mart (Starter, 3 of 3 users) | `owner@rajshahimart.test`, `admin@rajshahimart.test`, `sales@rajshahimart.test` | Owner, Admin, Sales Manager |

Dhaka Traders also has demo stock (from `seedInventoryDemo`): warehouses **TEJ** (Tejgaon) and **MIR** (Mirpur);
products RICE-25KG, OIL-5L (1 carton = 4 bottles), SUGAR-1KG, MILK-1L (batch + expiry), VERM-200G (old, never sold); two
suppliers; five purchase orders (the milk order is partly received); a limit for oil in Mirpur; a payment of 20,000; rice bought 100 @ 100 and 100 @ 120 then 150 sold @ 200 (FIFO COGS 16,000, WAC COGS
16,500); one received and one pending transfer; one pending stock count. Running the seed again never adds anything twice.

Good demo paths: plan limit (BB-09) → log in as `admin@rajshahimart.test` and add a user; trial reminder →
`owner@ctgwholesale.test`; tenant isolation and suspension → `superadmin@stocklayer.test`.

## 5. Commands

| Command (repository root) | What it does |
|---|---|
| `npm run dev` | API + web in watch mode |
| `npm run build` | Production build of shared, API and web |
| `npm run typecheck` / `npm run lint` | Static checks |
| `npm test` | API unit tests |
| `npm run test:e2e` | API end-to-end tests on `stocklayer_test` (wipes only that database) |
| `npm run test:browser` | Playwright browser tests (own servers on ports 4100/3100, `stocklayer_test`) |
| `npm run test:cov:all` | Coverage of unit + API e2e tests (report in `apps/api/coverage/`) |
| `npm run mail:test -- you@example.com` | Sends **one real test email** with your SMTP settings |
| `npm run db:migrate` | Create/apply a migration in development (`prisma migrate dev`) |
| `npm run db:deploy` | Apply existing migrations (production style) |
| `npm run db:seed` | Add demo data if missing |

First browser-test run only: install Chromium inside the project with
`cd apps/web && PLAYWRIGHT_BROWSERS_PATH=0 npx playwright install chromium`.

## 6. Environment variables

| Variable | Used by | Notes |
|---|---|---|
| `DATABASE_URL` | API, Prisma | Main database `stocklayer` |
| `DATABASE_URL_TEST` | tests | Must end in `_test` and differ from `DATABASE_URL` (tests refuse otherwise) |
| `API_PORT` | API | Default 4000 |
| `WEB_ORIGIN` | API | Public web address, used in email links |
| `SESSION_SECRET` | API | Required, 32+ random characters (validated at startup) |
| `TRUST_PROXY` | API | Optional; default `loopback`; `loopback, uniquelocal` in Docker; never `true` |
| `API_URL` | web | Where Next.js forwards `/api/*` . Read from `.env` or the environment **when the web application is built or started with `npm run dev`** |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASSWORD`, `MAIL_FROM` | API | Optional. Empty `SMTP_HOST` = emails are printed in the API console |

Real values live only in `.env` (gitignored).

### 6.1 Sending real emails (optional SMTP setup)

Without SMTP the app still works: reset and verification links appear in the API console. To send real emails,
for example with a Gmail account made for the project:

1. Sign in to the Gmail account. Open **Google Account → Security**.
2. Turn on **2-Step Verification** (Google requires it for app passwords).
3. Open **App passwords** (search "App passwords" in the account settings). Create one named `StockLayer`.
4. Google shows a 16-letter password once. Copy it (do not use your normal Gmail password).
5. Open `.env` in the repository root and fill in:
   `SMTP_HOST=smtp.gmail.com`, `SMTP_PORT=587`, `SMTP_SECURE=` (empty), `SMTP_USER=` the Gmail address,
   `SMTP_PASSWORD=` the app password, `MAIL_FROM="StockLayer <the Gmail address>"`.
6. Restart the API. Use "Forgot password" with a real address you own to check it.

To check the settings, run `npm run mail:test -- you@example.com`. It sends one test email and says what is wrong if it fails;
it never prints the password. The automated tests never send real emails, also when `.env` has SMTP values.

Never commit `.env`. Other providers (Outlook, Brevo, Mailtrap for testing) work the same way with their own host and port
(`SMTP_SECURE=true` for port 465). If sending fails, the API logs the error and the request still answers the same way, so
attackers cannot learn which emails exist. `.env.example` contains placeholders only.

## 7. More documentation

Architecture and security: `04_Architecture/`. UI/UX: `03_UI_UX/`. Testing: `07_Testing_QA/`.
Teammate guide: `docs/FOR_TEAMMATES.md`. Decisions: `docs/DECISIONS.md`. Progress: `docs/PROGRESS.md`.
