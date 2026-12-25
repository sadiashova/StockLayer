# StockLayer: application setup guide

StockLayer is a multi-tenant SaaS inventory platform (the brief calls it "StockPilot 360").
Source code is in the repository root: `apps/api` (NestJS API), `apps/web` (Next.js web app),
`packages/shared` (shared permissions, plans, schemas and types).

**Deployment link**: not deployed yet. Follow [DEPLOYMENT.md](DEPLOYMENT.md), then put the URL here.

## 1. What is built (Member 1 part)

| Area | Status |
|---|---|
| Organization registration (3-step wizard), login/logout, sessions, CSRF, login limits | Built |
| Tenant isolation layer, users, roles (8 templates) and permission matrix, organization settings | Built |
| Audit log, plan limits (users counted; warehouses/products counters ready for Member 2) | Built |
| Subscription: 14-day trial, reminder, read-only after trial, labelled demo payment, upgrade, scheduled downgrade | Built (payment is a demo) |
| Super Admin console: organizations, suspend/reactivate, failed logins | Built |
| Password reset, email verification, change password, account activity | Built (emails printed to the API console) |
| Approvals workflow (no self-approval), user activity and subscription usage reports | Built |
| Dashboard with widget slots, shared UI kit, light/dark theme, phone layout | Built (inventory/finance widgets show labelled sample data) |
| Branding, custom roles, widget customisation, CSV/PDF export | Only planned (`docs/OPTIONAL_FEATURES_PLAN.md`) |
| Inventory, sales, procurement, finance | Members 2 and 3 (placeholder pages) |

## 2. Requirements

- Node.js 26 (the project accepts ^22.22.3 or ≥ 24.15) and npm
- PostgreSQL (local install), with two databases: `stocklayer` and `stocklayer_test`

## 3. First-time setup (local)

```bash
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

Open http://localhost:3000. API docs (Swagger): http://localhost:4000/api/docs.
Emails (invites, password reset, verification) are **not sent**: the link is printed in the API console.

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
| `API_URL` | web | Where Next.js forwards `/api/*` (set at build time for production) |

Real values live only in `.env` (gitignored). `.env.example` contains placeholders only.

## 7. More documentation

Architecture and security: `04_Architecture/`. UI/UX: `03_UI_UX/`. Testing: `07_Testing_QA/`.
Teammate guide: `docs/FOR_TEAMMATES.md`. Decisions: `docs/DECISIONS.md`. Progress: `docs/PROGRESS.md`.
