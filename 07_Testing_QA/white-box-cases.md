# White-box test cases (Member 1)

All results are from the real run on 2026-12-25: `npm run test:cov:all` → **24 files, 263 tests, all passed**.
Unit tests live next to the code (`apps/api/src/**/*.spec.ts`); integration tests in `apps/api/test/`.

## WB-1 Tenant middleware (brief: "missing, invalid or mismatched tenant context is rejected")

Code: `core/tenancy/scope-args.ts` (pure scoping rules), `core/tenancy/tenant-prisma.service.ts` (Prisma extension
that calls it for every query), `core/tenancy/tenant-models.ts` (registry).

| ID | Path / condition | Test | Result |
|---|---|---|---|
| WB-1.1 | Missing tenant context → `TenantScopeError`, query never runs | `tenant-prisma.service.spec.ts` "refuses any call without a logged-in organization (fail closed)"; e2e `tenancy` "refuses to run without a logged-in organization" | Pass |
| WB-1.2 | Mismatched tenant: caller's foreign `organizationId` is kept with AND → matches nothing | `tenant-prisma.service.spec.ts` "keeps a foreign organizationId … inside AND"; `scope-args.spec.ts` | Pass |
| WB-1.3 | Create: session organization forced over the body value | `tenant-prisma.service.spec.ts` "forces the session organization on create"; e2e "CREATE: a new user always lands in Tenant A" | Pass |
| WB-1.4 | Invalid model: platform-only (Session, UserToken, LoginAttempt, RolePermission) or unregistered → refused | `tenant-prisma.service.spec.ts` `it.each` (5 models); `scope-args.spec.ts` | Pass |
| WB-1.5 | Every operation type (find*, count, aggregate, update*, delete*, upsert, createMany) gets the filter | `scope-args.spec.ts` (22 test definitions, several with `it.each`) | Pass |
| WB-1.6 | Unique lookups by id of another tenant → null / P2025 | e2e `tenancy` "findUnique / update / delete with another tenant id find nothing" | Pass |
| WB-1.7 | Scoping inside an interactive transaction | e2e `tenancy` "scoping also applies inside an interactive transaction" | Pass |
| WB-1.8 | A new model with `organizationId` that is not registered fails the build | `tenant-models.spec.ts` (schema scan) | Pass |
| WB-1.9 | `currentOrganizationId()` with and without a session | `tenant-prisma.service.spec.ts` | Pass |

## WB-2 RBAC middleware (brief: "allowed and denied role/permission paths")

Code: `core/auth/guards.ts` (CsrfGuard, AuthGuard, AccessGuard, ReadOnlyGuard), `users/role-rules.ts`.

| ID | Path / condition | Test | Result |
|---|---|---|---|
| WB-2.1 | Route without any access rule → denied (deny by default) | `guards.spec.ts` "DENIES a route that has no access rule at all" | Pass |
| WB-2.2 | User has all required permissions → allowed; missing one → 403 and audited | `guards.spec.ts` "allows a user who has every required permission", "denies (and audits) a user missing one…" | Pass |
| WB-2.3 | Super Admin on an organization route → denied; organization user on a Super Admin route → denied | `guards.spec.ts` (2 cases); e2e `phase6` admin tests | Pass |
| WB-2.4 | No cookie / expired session / suspended org / deactivated user | `guards.spec.ts` AuthGuard (8 cases) | Pass |
| WB-2.5 | CSRF: no cookie, no header, mismatch → 403; safe methods pass | `guards.spec.ts` CsrfGuard (6 cases) | Pass |
| WB-2.6 | Read-only organization: reads pass, writes blocked, `@AllowWhenReadOnly` passes | `guards.spec.ts` ReadOnlyGuard (4 cases) | Pass |
| WB-2.7 | Role assignment: higher rank or extra permissions refused; self-change refused; last Owner kept | `role-rules.spec.ts` (10 cases); e2e `users` role tests incl. two Owners in parallel | Pass |
| WB-2.8 | Approvals: requester cannot decide; decider needs the type permission | `approval-registry.spec.ts`; e2e `phase6` approval tests | Pass |

## WB-3 Subscription service (brief: "plan limits and upgrade/downgrade transitions are enforced")

Code: `subscription/subscription-lifecycle.ts` (pure), `subscription.service.ts`, `core/limits/limit-check.ts`,
`core/limits/plan-limit.service.ts`.

| ID | Path / condition | Test | Result |
|---|---|---|---|
| WB-3.1 | Trial ended → EXPIRED; paid period ended → renewed; pending downgrade → applied at period end; nothing due → no change | `subscription-lifecycle.spec.ts` | Pass |
| WB-3.2 | Plan change kind: upgrade / downgrade / same plan | `subscription-lifecycle.spec.ts` | Pass |
| WB-3.3 | Limit check: below, at, above limit; message names plan, limit and next step | `limit-check.spec.ts` | Pass |
| WB-3.4 | 10 parallel creates with 2 free places → exactly 2 succeed (row lock) | e2e `limits-audit` | Pass |
| WB-3.5 | Downgrade below usage keeps data, blocks new creates | e2e `limits-audit` | Pass |
| WB-3.6 | Unregistered counter → programming error, not a silent pass | e2e `limits-audit` | Pass |
| WB-3.7 | Upgrade immediate; downgrade scheduled and cancellable; demo payment only from TRIALING/EXPIRED | e2e `phase6` subscription tests | Pass |

## WB-4 Audit service (brief: "successful and failed critical actions are logged as designed")

Code: `core/audit/audit.service.ts`.

| ID | Path / condition | Test | Result |
|---|---|---|---|
| WB-4.1 | Organization, actor, IP and request id taken from the verified request | `audit.service.spec.ts` | Pass |
| WB-4.2 | Explicit organization/actor (incl. null) override the defaults | `audit.service.spec.ts` | Pass |
| WB-4.3 | No request context (seed) → nulls | `audit.service.spec.ts` | Pass |
| WB-4.4 | Error message cut to 500 characters | `audit.service.spec.ts` | Pass |
| WB-4.5 | Database write fails → logged, never thrown to the user | `audit.service.spec.ts` | Pass |
| WB-4.6 | `track()`: SUCCESS row; FAILURE row with code for AppError, Prisma error (code only, no SQL), plain Error, non-Error; error re-thrown | `audit.service.spec.ts` (5 cases) | Pass |
| WB-4.7 | FAILURE row kept when the business transaction rolls back | e2e `limits-audit` "a failed action is still logged when its transaction rolls back" | Pass |

## WB-5 Other security code

| ID | Path / condition | Test | Result |
|---|---|---|---|
| WB-5.1 | Argon2id hash; right/wrong password; missing or corrupt hash → false (no throw); dummy hash for unknown emails | `password-tokens.spec.ts` | Pass |
| WB-5.2 | Random tokens, SHA-256, HMAC, constant-time compare (equal, different, different length) | `password-tokens.spec.ts` | Pass |
| WB-5.3 | One-time links: used once, expired refused, older links invalidated | e2e `phase6` reset tests, `users` invite tests | Pass |
| WB-5.4 | Environment validation refuses a missing DATABASE_URL, the placeholder password, a short or placeholder SESSION_SECRET, an invalid port, and an unsafe `TRUST_PROXY` (`true`, `*`, bad IP/CIDR; added in Phase 8) | `env.validation.spec.ts` | Pass |
| WB-5.5 | Error filter hides internal details (Prisma not-found → 404, unique → 409 without DB details; unexpected errors → general message) | `all-exceptions.filter.spec.ts` | Pass |

## Coverage (tool: Vitest 5.1.2 + @vitest/coverage-v8; command `npm run test:cov:all`)

| Measure | Target | All API code | Security logic group* |
|---|---|---|---|
| Statements | 80% | **94.88%** (1132/1193) | **97.84%** (363/371) |
| Branches | 70% | **80.53%** (695/863) | **93.55%** (261/279) |
| Functions | – | 98.98% (293/296) | 98.65% (73/74) |
| Lines | – | 97.62% (1028/1053) | 99.68% (316/317) |

\* Security logic group = guards, session service, password, tokens, cookies, access decorators, user-token
service, scope-args, tenant-prisma service, tenant models, role rules, limit check, plan-limit service,
subscription lifecycle, approval registry, audit service. Per-file numbers: `evidence/api-coverage-2026-12-25.txt`.

Not in the numbers: the Next.js web app (tested only by 28 browser tests, no coverage measured), generated
Prisma code, `main.ts` and `*.module.ts` wiring files.
