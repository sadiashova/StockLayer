# Member 1 progress log

Branch: `member-1-platform`. Each phase ends with typecheck, lint, unit tests and e2e tests,
a manual check of the running app, and a local commit. Results below are copied from real runs.

## Status overview

| Phase | Status |
|---|---|
| 0 Setup | Done (commit on `main`) |
| 1 Database and seed | Done |
| 2 Onboarding and login | In progress |
| 3 Tenant isolation and RBAC | Not started |
| 4 Audit log and plan limits | Not started |
| 5 Shared UI and dashboard | Not started |
| 6 Remaining features | Not started |
| 7 Testing and QA report | Not started |
| 8 Documents and deployment guide | Not started |

## Phase 1: Database and seed data

**Plan**
- Prisma models in `apps/api/prisma/schema/platform.prisma`: Organization, OrganizationSettings,
  User, Role, Permission, RolePermission, Plan, Subscription, Session, AuditLog, ApprovalRequest,
  plus UserToken (invite / password reset / email verification) and LoginAttempt (failed-login monitoring).
- Roles are stored per organization (8 org roles copied from a template on onboarding), so custom
  roles can be added later without special cases. Super Admin is a flag on User, not an org role.
- Permission keys, role keys, the role-permission matrix and the demo plans live in
  `packages/shared` so the API and the web app use the same names.
- First migration applied to `stocklayer` with `prisma migrate dev` (no reset).
- Idempotent seed (`npm run db:seed`): 3 demo plans, permissions, Super Admin, two demo organizations
  with users for every role.
- Tests: seed matrix rules (unit), migration + seed against `stocklayer_test` (e2e).

**Result (Phase 1)**
- Built: 13 Prisma models, migration `platform_init` applied to `stocklayer` (no reset),
  shared role/permission/plan definitions, `provisionOrganization()`, idempotent demo seed
  (`npm run db:seed`), e2e test-database reset helper that refuses non-`_test` databases.
- Real results: typecheck exit 0, lint exit 0 (0 warnings), unit `17 passed (17)`, e2e `8 passed (8)`.
- Seed on `stocklayer`: first run created 2 organizations + Super Admin; second run created nothing.
- Bug found by tests and fixed: Viewer/Auditor had `audit.read` twice (duplicate RolePermission).
- No new endpoints or screens in this phase (nothing new to check in the browser).
- Known problems: none.

## Phase 2: Onboarding and login

**Plan**
- Core: request context (AsyncLocalStorage), one JSON error format + global filter, Zod validation pipe,
  shared Zod schemas in `packages/shared` (web forms and API use the same rules).
- Sessions: random token in an httpOnly `sl_session` cookie (SameSite=Lax, Secure in production),
  SHA-256 hash in `Session`, 12-hour lifetime. CSRF: double-submit `sl_csrf` cookie + `X-CSRF-Token` header
  on every POST/PUT/PATCH/DELETE.
- Global guards in order: CSRF → Auth (loads session, checks user and organization status on every
  request) → Access (deny by default: every route needs @Public, @Authenticated, @RequirePermissions or @SuperAdminOnly).
- Endpoints: GET /auth/csrf, POST /auth/register, POST /auth/login, POST /auth/logout, GET /auth/me.
- Login protection: same message for unknown email and wrong password, dummy hash for timing,
  max 5 failures per email and 20 per IP in 15 minutes, account lock for 15 minutes after 5 failures in a row.
- Audit service (basic) used for register/login/logout; extended in Phase 4.
- Web: design tokens + basic UI components, login page, 3-step onboarding wizard, protected dashboard placeholder.
- Tests: unit (schemas, guards, subscription state), e2e (register, duplicate org email, login, logout, CSRF, rate limit).

**Result (Phase 2)**
- Built (API): request context, error filter (one JSON error shape), Zod validation pipe, sessions
  (httpOnly cookie + SHA-256 in DB), CSRF double-submit guard, AuthGuard (user + org status on every request),
  AccessGuard (deny by default), ReadOnlyGuard (expired trial), AuditService (`log` + `track`),
  endpoints `GET /auth/csrf`, `POST /auth/register`, `POST /auth/login`, `POST /auth/logout`, `GET /auth/me`,
  login rate limit (5/email, 20/IP per 15 min) and 15-minute lock after 5 failures in a row, Swagger at `/api/docs`.
- Built (web): design tokens (light/dark), Button, TextField, SelectField, CheckboxField, Alert, Card,
  Badge, Toast, Skeleton, theme toggle with saved preference, API client with CSRF, session provider,
  login page, 3-step onboarding wizard, protected app shell with role-based menu, trial reminder banner.
- Browser tests (Playwright) run on their own stack (API :4100, web :3100) against `stocklayer_test` only.
- Real results: typecheck exit 0, lint exit 0, unit `68 passed (68)`, API e2e `22 passed (22)`,
  browser `7 passed`.
- Problems met and fixed: Playwright could not find "Password" by exact label because the required "*" is
  inside the label (tests now use the accessible name); ESLint was scanning the browser-test build folder (now ignored).
- Not done in this phase: forgot-password page (Phase 6; the link exists), full dashboard (Phase 5).
