# Security design: authentication, permissions, tenant isolation, errors and logging

Security rules from the team brief are numbered R1–R10 below. Every rule has automated tests
(see `07_Testing_QA/white-box-cases.md` and `black-box-cases.md`).

## 1. Authentication flow

```mermaid
sequenceDiagram
  participant U as Browser
  participant W as Web (Next.js)
  participant A as API
  participant DB as PostgreSQL
  U->>W: GET /api/v1/auth/csrf
  W->>A: (rewrite)
  A-->>U: Set-Cookie sl_csrf (readable) + token
  U->>W: POST /api/v1/auth/login {email, password} + x-csrf-token
  W->>A: (rewrite, X-Forwarded-For)
  A->>DB: count failed attempts (email 15 min, IP 15 min)
  alt too many attempts
    A-->>U: 429 TOO_MANY_ATTEMPTS (audited)
  else
    A->>DB: find user by email
    A->>A: Argon2id verify (dummy hash if no user: same timing)
    alt wrong email or password
      A->>DB: LoginAttempt(failure), failedLoginCount+1, lock 15 min after 5 in a row
      A-->>U: 401 "Incorrect email or password." (same for both)
    else correct password but the account is locked
      A-->>U: 429 TOO_MANY_ATTEMPTS
    else correct password but user deactivated / org suspended
      A-->>U: 403 with a clear message (only after the right password, D20)
    else success
      A->>DB: Session(tokenHash = SHA-256(random 32 bytes), expires 12 h)
      A-->>U: Set-Cookie sl_session (httpOnly, SameSite=Lax, Secure in production)
    end
  end
  U->>A: later requests with the cookie
  A->>DB: session by tokenHash → user, org, role, permissions, subscription
  A->>A: status checks on EVERY request (R8), then permission check
```

| Item | Implementation |
|---|---|
| Passwords (R6) | Argon2id (`@node-rs/argon2`), policy in the shared Zod schema; never logged |
| Session (R6) | Random 32-byte token in an `httpOnly` cookie; only its SHA-256 hash is stored; 12-hour lifetime; revoked on logout, deactivation, suspension, password reset/change |
| CSRF (R6) | Double submit: `sl_csrf` cookie must equal the `x-csrf-token` header on every write (constant-time compare) |
| Login errors (R7) | Same message and status for unknown email and wrong password; dummy hash keeps timing similar |
| Request limits (D82) | Public endpoints, per IP address: 120 a minute; registration 10 an hour; reset request 10 and one-time links 30 per 15 minutes → 429 |
| Rate limits (R7) | 5 failures per email and 20 per IP in 15 minutes → 429; 15-minute lock after 5 failures in a row; reset links 3/hour, verification links 5/hour |
| One-time links | Invite 7 days, reset 1 hour, verification 24 hours; hash stored; used once; a new link cancels older ones |
| Status checks (R8) | Every request reloads the session with user status, organization status and subscription |

## 2. Authorization (RBAC)

- Every controller method has exactly one access rule: `@Public`, `@Authenticated`, `@RequirePermissions(...)`
  or `@SuperAdminOnly`. **No rule = 403** (deny by default, R5). Checked by `AccessGuard` on the server (R4).
- Permissions come from the user's role in the database, loaded with the session.
- Role rules (R10): you can give a role only if its rank is ≤ yours **and** all its permissions are yours; you
  cannot change your own role or status; you can manage only users of equal or lower rank; the last active Owner
  cannot be demoted or deactivated (organization row lock, safe with parallel requests).
- Super Admin (R9): a platform user with no organization. Refused on all organization endpoints; uses only
  `/admin/*`, which uses the unscoped client and audits every action with the target organization's id.
- Approvals: the requester can never decide their own request; the action runs with the approver's permissions.

### Permission matrix (generated from `packages/shared/src/roles.ts`)

| Permission | Organization Owner (100) | Organization Admin (80) | Inventory Manager (50) | Warehouse Manager (40) | Procurement Officer (40) | Sales Manager (40) | Finance Officer (40) | Viewer / Auditor (10) |
|---|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|
| `dashboard.read` View the dashboard | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |
| `org.settings.read` View organization settings | ✔ | ✔ |  |  |  |  |  | ✔ |
| `org.settings.update` Change organization settings | ✔ | ✔ |  |  |  |  |  |  |
| `users.read` View users | ✔ | ✔ |  |  |  |  |  | ✔ |
| `users.manage` Create, invite, change role, activate or deactivate users | ✔ | ✔ |  |  |  |  |  |  |
| `roles.read` View roles and the permission matrix | ✔ | ✔ |  |  |  |  |  | ✔ |
| `subscription.read` View plan, usage and limits | ✔ | ✔ |  |  |  |  | ✔ | ✔ |
| `subscription.manage` Choose, pay for (demo), upgrade or downgrade the plan | ✔ |  |  |  |  |  |  |  |
| `audit.read` View the audit log | ✔ | ✔ |  |  |  |  |  | ✔ |
| `approvals.request` Request approval for a restricted action | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |  |
| `approvals.decide` Approve or deny other users’ requests | ✔ | ✔ | ✔ |  |  |  |  |  |
| `reports.read` View user activity and subscription usage reports | ✔ | ✔ |  |  |  |  | ✔ | ✔ |
| `inventory.read` View products and stock | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |
| `inventory.manage` Create and edit products | ✔ | ✔ | ✔ | ✔ |  |  |  |  |
| `warehouses.manage` Create and edit warehouses | ✔ | ✔ | ✔ |  |  |  |  |  |
| `transfers.approve` Approve stock transfers | ✔ | ✔ | ✔ | ✔ |  |  |  |  |
| `stock.adjust` Adjust stock quantities | ✔ | ✔ | ✔ | ✔ |  |  |  |  |
| `sales.read` View sales orders | ✔ | ✔ | ✔ |  |  | ✔ | ✔ | ✔ |
| `sales.manage` Create and fulfil sales orders | ✔ | ✔ |  |  |  | ✔ |  |  |
| `procurement.read` View suppliers and purchase orders | ✔ | ✔ | ✔ |  | ✔ |  | ✔ | ✔ |
| `procurement.manage` Create purchase orders and receive goods | ✔ | ✔ |  |  | ✔ |  |  |  |
| `finance.read` View valuation, COGS and profit reports | ✔ | ✔ |  |  |  |  | ✔ | ✔ |
| `finance.manage` Record supplier payments and finance adjustments | ✔ | ✔ |  |  |  |  | ✔ |  |

Super Admin: none of these; only `/admin/*` and own account. Permissions for inventory, sales, procurement and
finance are used by Members 2 and 3.

## 3. Tenant isolation strategy

1. **One source of truth for the tenant (R1)**: `organizationId` is read only from the verified session
   (`RequestContext.auth()`); request bodies, query strings and headers are never trusted for it.
2. **One data-access layer (R2)**: `TenantPrismaService.db` is a Prisma client extension. For every query on a
   registered tenant model it adds `organizationId` to `where` (reads, updates, deletes, upserts, counts,
   aggregates), forces it on `create`/`createMany`, and removes it from update data.
3. **Fail closed**: no session organization, an unregistered model, a platform-only model or an unknown operation
   → `TenantScopeError` (500, logged) instead of an unscoped query. A schema-scan test fails when a new model with
   `organizationId` is not registered.
4. **No tenant switching**: if a caller passes its own `organizationId`, it is kept with AND, so a foreign id
   matches nothing.
5. **Not found, not forbidden (R3)**: another tenant's record looks exactly like a missing one: 404 with the same
   message. Malformed ids are also 404.
6. **Related ids** from the client (e.g. `roleId`) are loaded through the tenant client first (no nested
   `connect`), and raw SQL is used only for row locks with the session's organization (D28, D29).
7. **Tests**: unit tests of `scopeArgs` and the extension; e2e tests where Tenant A reads, lists, updates,
   creates with, deletes and changes settings of Tenant B data (BB-13).

## 4. Error handling

- Expected errors are `AppError(status, code, message, fields?)`; messages are written for users and contain no
  internal details.
- One global `AllExceptionsFilter` returns `{ error: { code, message, fields? }, requestId }`:
  Prisma "not found" → 404, unique violation → 409 (no SQL details), unexpected errors → 500 with a general message.
  Only 5xx errors are logged with the stack trace and request id.
- Validation errors (Zod) return 400 `VALIDATION_FAILED` with a message per field; the web forms show them next
  to the fields.
- The web app shows `ErrorState` with "Try again" and the request id, so a user can report it.

## 5. Logging, audit and monitoring

| What | Where | Contents |
|---|---|---|
| Application log | stdout (Nest `Logger`) | Startup, 5xx errors with stack + request id, failed audit writes, dev-mailer links |
| Request id | `x-request-id` header (accepted from a proxy if well-formed, else generated) | Links a user's error message to the log line |
| Audit log | `AuditLog` table | Critical actions with actor, organization, entity, outcome SUCCESS/FAILURE, error code, IP, request id, metadata; written outside business transactions so failures survive rollbacks; read-only (no update/delete endpoint) |
| Login attempts | `LoginAttempt` table | Email, user, IP, success, reason; used for rate limits, the failed-logins views and the user activity report |
| Monitoring views | `/users` (organization admins), `/admin` (Super Admin) | Failed logins and locked accounts; organization admins can unlock on `/users` |

Audited actions (exact names): `organization.register`, `auth.login` (success, failure, rate limit, suspended),
`auth.logout`, `access.denied`, `user.create`, `user.update`, `user.role.change`, `user.activate`, `user.deactivate`,
`user.unlock`, `user.invite.resend`, `user.invite.cancel`, `user.invite.accept`, `organization.settings.update`,
`plan.limit.reached`, `subscription.demo_payment`, `subscription.change_plan`, `subscription.cancel_change`,
`subscription.trial.expired`, `subscription.period.renewed`, `subscription.downgrade.applied`, `approval.request`,
`approval.approve`, `approval.deny`, `approval.cancel`, `auth.password_reset.request`, `auth.password_reset.complete`,
`auth.verify_email.request`, `auth.verify_email.complete`, `account.password.change`, `admin.organization.suspend`,
`admin.organization.reactivate`.

Never logged: passwords, session tokens, one-time link tokens, the CSRF token, `.env` values.
(The dev mailer prints the one-time links themselves to the console on purpose, because no real email is sent.)

## 6. Other protections

- Security headers on web pages: `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`,
  `Referrer-Policy: strict-origin-when-cross-origin`; HSTS at the HTTPS proxy in production.
- `x-powered-by` disabled; `trust proxy` limited to configured proxies (`TRUST_PROXY`, never "all").
- Startup refuses placeholder or short secrets (`SESSION_SECRET` ≥ 32 characters) and a placeholder DB password.
- Secrets only in environment variables; `.env` is gitignored; `.env.example` has placeholders only.
