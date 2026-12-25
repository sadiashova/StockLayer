# API reference (platform endpoints, Member 1)

- Base URL: `/api/v1` (through the web origin in the browser, e.g. `https://<domain>/api/v1`).
- Interactive docs (Swagger/OpenAPI): `http://localhost:4000/api/docs` when the API runs.
- Format: JSON. Ids are UUIDs; a malformed id returns 404.
- Auth: `sl_session` httpOnly cookie, set by login/register/accept-invite.
- CSRF: every POST/PUT/PATCH/DELETE needs header `x-csrf-token` equal to the `sl_csrf` cookie
  (get it from `GET /auth/csrf`).
- Every response has an `x-request-id` header.

## Access legend

`Public` = no login · `Auth` = any logged-in user (also the Super Admin) · `perm` = organization user with that permission (Super Admins are refused, security rule 9) ·
`SA` = Super Admin only · `RO✓` = still allowed when the subscription is read-only (trial ended).
Any route without one of these is denied (deny by default).

## Endpoints

| Method | Path | Access | Purpose |
|---|---|---|---|
| GET | `/health` | Public | Liveness + database check |
| GET | `/auth/csrf` | Public | Issue the CSRF cookie/token |
| POST | `/auth/register` | Public | Create organization, owner, settings, roles, 14-day trial (BB-01/02) |
| POST | `/auth/login` | Public | Log in; same error for wrong email or password; rate-limited (BB-03) |
| POST | `/auth/logout` | Public, RO✓ | Revoke the session |
| GET | `/auth/me` | Auth | Current user, organization, role, permissions, subscription summary |
| POST | `/auth/accept-invite` | Public | Set password from an invite link |
| POST | `/auth/password-reset/request` | Public | Always 204; max 3 links per account per hour |
| POST | `/auth/password-reset/confirm` | Public | Set a new password with a one-time link; revokes all sessions |
| POST | `/auth/verify-email/confirm` | Public, RO✓ | Verify email with a one-time link |
| POST | `/account/verify-email` | Auth, RO✓ | Send a new verification link (max 5 per hour) |
| POST | `/account/password` | Auth, RO✓ | Change password (needs the current one); revokes other sessions |
| GET | `/account/activity` | Auth | Own login history and own audit actions |
| GET | `/organization` | `org.settings.read` | Organization profile and settings |
| PATCH | `/organization` | `org.settings.update` | Update profile and settings |
| GET | `/users` | `users.read` | Paginated list; search, status, role, sort |
| GET | `/users/:id` | `users.read` | One user (404 for another tenant's id) |
| POST | `/users` | `users.manage` | Invite a user (plan limit checked, BB-09) |
| PATCH | `/users/:id` | `users.manage` | Change name |
| PATCH | `/users/:id/role` | `users.manage` | Change role (rank/permission rules, last Owner kept) |
| PATCH | `/users/:id/status` | `users.manage` | Activate/deactivate (deactivation revokes sessions) |
| POST | `/users/:id/unlock` | `users.manage` | Clear a login lock |
| POST | `/users/:id/resend-invite` | `users.manage` | New invite link |
| DELETE | `/users/:id` | `users.manage` | Delete a pending invitation only |
| GET | `/security/failed-logins` | `users.manage` | Failed logins and locks of the own organization's users |
| GET | `/roles` | `roles.read` | Roles with permissions and which ones the caller may assign |
| GET | `/subscription` | `subscription.read` | Plan, status, usage vs. limits, plans to compare |
| POST | `/subscription/demo-payment` | `subscription.manage`, RO✓ | Labelled demo payment (TRIALING/EXPIRED → ACTIVE for 30 days) |
| POST | `/subscription/change-plan` | `subscription.manage` | Upgrade now or schedule a downgrade at period end |
| DELETE | `/subscription/pending-change` | `subscription.manage` | Cancel a scheduled downgrade |
| GET | `/audit-logs` | `audit.read` | Filter by action, outcome, actor, entity, date range (Asia/Dhaka days) |
| GET | `/dashboard` | `dashboard.read` | Tiles; `recentActivity` only with `audit.read` |
| GET | `/approvals/types` | `approvals.request` | Registered approval types |
| GET | `/approvals/types/:type/options` | `approvals.request` | Choices for a request form (names and ids only) |
| GET | `/approvals` | `approvals.request` | Approvers see all; others see their own |
| POST | `/approvals` | `approvals.request` | Create a request `{ type, payload, reason }` |
| POST | `/approvals/:id/decision` | `approvals.decide` (+ type permission) | Approve/deny; never your own request; race-safe |
| POST | `/approvals/:id/cancel` | `approvals.request` | Requester cancels a pending request |
| GET | `/reports/user-activity?from&to` | `reports.read` | Logins, failures and actions per user |
| GET | `/reports/subscription-usage` | `reports.read` | Usage vs. limits and plan history |
| GET | `/admin/overview` | SA | Platform tiles |
| GET | `/admin/organizations` | SA | All organizations with plan, status, users |
| POST | `/admin/organizations/:id/suspend` | SA | Suspend with `{ reason }`; revokes its sessions; audited |
| POST | `/admin/organizations/:id/reactivate` | SA | Reactivate; audited |
| GET | `/admin/failed-logins` | SA | Failed logins across the platform |

## Error format

```json
{ "error": { "code": "PLAN_LIMIT_REACHED", "message": "Your Starter plan allows 3 users and you have 3. Upgrade your plan to add more users.", "fields": {} }, "requestId": "6f1c…" }
```

| HTTP | Typical codes |
|---|---|
| 400 | `VALIDATION_FAILED` (with `fields`), `BAD_REQUEST` |
| 401 | `AUTH_REQUIRED`, `INVALID_CREDENTIALS` |
| 403 | `FORBIDDEN`, `CSRF_INVALID`, `PLAN_LIMIT_REACHED`, `SUBSCRIPTION_READ_ONLY`, `ORG_SUSPENDED`, `ACCOUNT_DEACTIVATED`, `LAST_OWNER` |
| 404 | `NOT_FOUND` (also for other tenants' records and malformed ids) |
| 409 | `ORG_EMAIL_TAKEN`, `ALREADY_EXISTS`, `SAME_PLAN`, `ALREADY_ACTIVE` |
| 429 | `TOO_MANY_ATTEMPTS` |
| 500 | `INTERNAL_ERROR` (general message only; details in the server log with the request id) |
