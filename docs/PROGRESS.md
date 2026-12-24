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
