# Black-box test cases (Member 1)

Result source: real runs on 2026-12-25 (API e2e 92/92 passed, browser 28/28 passed; see `evidence/`).
"API" = `apps/api/test/…e2e-spec.ts`, "Browser" = `apps/web/e2e/…spec.ts`.

## Brief cases owned by Member 1

| ID | Scenario | Steps (summary) | Expected | Automated test(s) | Result |
|---|---|---|---|---|---|
| BB-01 | Register an organization with valid information | Open /register, fill organization, owner and plan steps, submit | Organization, Owner account, settings (BDT, Asia/Dhaka, DD/MM/YYYY), 8 roles and a 14-day Growth trial are created; owner is logged in | API `auth.e2e-spec.ts` "BB-01: creates organization, owner, settings, 8 roles and a 14-day Growth trial"; Browser `auth.spec.ts` "BB-01: register a new organization through the 3-step wizard" | **Pass** |
| BB-02 | Register using a duplicate organization email | Register again with `info@dhakatraders.test` (also tried with different letter case) | 409 `ORG_EMAIL_TAKEN`: "An organization with this email is already registered. Log in instead, or use a different organization email." plus a field message; nothing created | API "BB-02: rejects a duplicate organization email with a helpful message", "treats the organization email case-insensitively"; Browser "BB-02: a duplicate organization email is rejected…" | **Pass** |
| BB-03 | Login with invalid credentials | Wrong password for a real email; unknown email | Same 401 answer "Incorrect email or password." for both, no session cookie; no hint which part was wrong; 6th attempt within 15 min is blocked | API "BB-03: wrong password and unknown email give the same answer", "blocks the 6th attempt after 5 failures in 15 minutes…"; Browser "BB-03: invalid credentials are refused without revealing which part was wrong" | **Pass** |
| BB-04 | Attempt an action without required permission | Log in as Viewer/Auditor, `POST /users`; Sales Manager opens /users | 403 `FORBIDDEN` "You do not have permission to do this."; menu item hidden; page shows a permission message | API `users.e2e-spec.ts` "BB-04: Viewer/Auditor can list users but cannot add one (403)"; Browser `users.spec.ts` "Sales Manager does not see Users in the menu and the page shows a permission error" | **Pass** |
| BB-09 | Exceed a subscription plan limit | Rajshahi Mini Mart (Starter, 3/3 users): invite a 4th user | 403 `PLAN_LIMIT_REACHED`: "Your Starter plan allows 3 users and you have 3. Upgrade your plan to add more users."; attempt audited | API `limits-audit.e2e-spec.ts` "BB-09: adding a 4th user on the Starter plan…"; Browser `limits-audit.spec.ts` "BB-09: the Starter plan blocks a 4th user with a clear message" | **Pass** |
| BB-13 | Tenant A requests Tenant B's resource | Logged in to Dhaka, call `GET/PATCH/DELETE /users/:id` with a Chattogram user id; use a Chattogram role id | 404 "not found", same as a missing id; no data returned; Tenant B unchanged | API `tenancy.e2e-spec.ts` "BB-13 READ: GET /users/:id of a Tenant B user is 404…" plus LIST, UPDATE, CREATE, DELETE, SETTINGS and malformed-id cases (13 tests in the file) | **Pass** |
| BB-14 | Open key workflows on a mobile viewport | Pixel 7 profile: dashboard, users, approvals, subscription, admin | No sideways scrolling (`scrollWidth ≤ clientWidth`), tables turn into cards, menu opens | Browser `@mobile` tests in `dashboard-ui.spec.ts`, `users.spec.ts`, `phase6.spec.ts` "@mobile BB-14: approvals, subscription and admin pages fit a phone screen" | **Pass** |
| BB-15 | Initiate a critical deletion or suspension | Super Admin clicks Suspend on an organization; Admin deactivates a user | A dialog asks for confirmation (suspension also needs a written reason); Cancel changes nothing; after confirming, the organization's users are blocked | Browser `phase6.spec.ts` "BB-15: suspending an organization needs a reason and a confirmation; it blocks its users"; `users.spec.ts` "Admin searches, invites and deactivates users with a confirmation dialog" | **Pass** |

## Extra platform cases (Member 1)

| ID | Scenario | Expected | Test | Result |
|---|---|---|---|---|
| PL-01 | Write request without CSRF token | 403 `CSRF_INVALID` | API `auth.e2e-spec.ts` "refuses a write request without the CSRF token"; Browser "a direct API call … without the CSRF token is refused" | Pass |
| PL-02 | Session cookie readable by JavaScript? | No: cookie is httpOnly | Browser "the session cookie is httpOnly" | Pass |
| PL-03 | Deactivated user with an open session | Next request is refused | API "a deactivated user is blocked immediately, even with an open session" | Pass |
| PL-04 | Organization suspended | All its users blocked with a clear message; reactivation restores access | API "a suspended organization blocks all its users…", "suspending blocks every user…; reactivating restores access" | Pass |
| PL-05 | Trial ended without payment | Read-only; Owner can still pay (demo) | API "an ended trial becomes read-only; the Owner can still pay…" | Pass |
| PL-06 | Upgrade / downgrade | Upgrade immediate; downgrade at period end; can be cancelled | API "upgrade is immediate; downgrade waits…", "a scheduled downgrade is applied when the period ends" | Pass |
| PL-07 | Self-approval | Refused | API "a request cannot be approved by the person who made it"; Browser "approvals: the requester cannot approve…" | Pass |
| PL-08 | Forgot password with unknown email | Same answer as for a known email | API reset tests; Browser "forgot password gives the same answer for any email" | Pass |
| PL-09 | Last Owner protection | An organization always keeps at least one Owner, also with parallel requests | API `users.e2e-spec.ts` role tests | Pass |
| PL-10 | Keyboard only | Sort a table, open and close a dialog without a mouse | Browser "keyboard: sort a table and open/close a dialog without a mouse" | Pass |

## Not executed (other members)

BB-05, BB-06, BB-07, BB-08 (Member 2: receiving/stock), BB-10 (Member 3: FIFO/WAC), BB-11, BB-12 (Member 2:
products/adjustments). These are **not executed** in this report; their owners add the results.
