# Black-box test cases (all members, after integration)

Result source: real runs on 2026-12-25 and 26, all repeated on **2026-12-27** (API e2e 184/184, browser 47/47; see `evidence/`).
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

## Brief cases from Members 2 and 3 (run after the integration, 2026-12-26)

These run on the joined code (`integration/full-project`). API tests are in `apps/api/test/integration.e2e-spec.ts`,
browser tests in `apps/web/e2e/integration.spec.ts`. The owners should review them and add their own cases.

| ID | Scenario | Steps (short) | Expected | Evidence | Result |
|---|---|---|---|---|---|
| BB-05 | Partial goods receipt | Issue a PO for 100; receive 60; try to receive 50 more; reuse a GRN number | Stock +60 only; PO `PARTIAL`; over-receipt 409; duplicate GRN 409 | API "BB-05: partial goods receipt adds only the received quantity…"; Browser "purchase -> stock: receive the rest of a partly received purchase order" | **Pass** |
| BB-06 | Order above available stock | Order more than available, then again with "allow backorder" | Refused with a clear 409 message; with backorder, the available part is reserved and the rest shown as backorder; `allocate` reserves it later | API "BB-06: an order above available stock is refused, or reserved in part…"; Browser "BB-06: an order above stock is refused…" | **Pass** |
| BB-07 | Low stock | Sell rice to 50 (minimum 60, maximum 300) | Listed in low stock; reorder suggestion 250; dashboard low-stock count ≥ 1; Sales Manager gets no finance widget | API "BB-07: stock at or below the minimum gives a low-stock signal and a reorder suggestion" | **Pass** |
| BB-08 | Expired batch | Receive milk without batch/expiry; receive it with a batch; reserve 5; the batch expires; dispatch | Receipt without batch refused (400); dispatch refused, 409 `EXPIRED_STOCK`, reservation kept; a new order cannot reserve expired units (409) | API "BB-08: an expired batch cannot be dispatched" | **Pass** |
| BB-10 | FIFO vs WAC | Buy 100 @ 100 and 100 @ 120; sell 150 | FIFO COGS ৳16,000; WAC COGS ৳16,500; valuation shows both side by side | API "sale of 150…" and "BB-10: valuation shows FIFO and WAC side by side…"; Browser "BB-10 + sale -> profit…"; unit `costing.service.spec.ts` | **Pass** |
| BB-11 | Search for a product that does not exist | Search products for a random word | Empty list, no error | API "BB-11: searching for a product that does not exist returns an empty list" | **Pass** |
| BB-12 | Invalid stock adjustment | Quantity 0; product id not a UUID; remove 1000 when far less is in stock | 400 with the field named; 400; 409 `INSUFFICIENT_STOCK`; a valid +2 still works | API "BB-12: invalid stock adjustments are refused with a clear reason" | **Pass** |

Also covered by the integration suite: BB-04 for inventory and procurement routes, BB-13 for inventory data,
race tests (10 parallel orders for the last unit → exactly 1 succeeds; the same goods receipt sent twice → booked
once), no self-approval for transfers and counts, returns limited to what was dispatched, and the stock invariant
(cost layers = AVAILABLE + RESERVED for every product and warehouse).

## Extra cases of the remaining work (2026-12-27)

| ID | Scenario | Expected | Test | Result |
|---|---|---|---|---|
| PL-11 | Too many registrations from one address | 429 with the waiting time; other addresses still work | API `platform-extra` "registration: refused above the limit" | Pass |
| PL-12 | Stock change exactly at 100 units / above it | At once / becomes a request, stock does not change | API `platform-extra` "exactly on the limit is applied at once", "above the unit limit" | Pass |
| PL-13 | CSV cell that starts with `=` | Stored as text, not as a formula | Unit `csv.spec.ts`; API "has the time, the filters and safe cells" | Pass |
| IN-01 | Product without a SKU; 8 with the same name at once | Readable SKU; 8 different ones | API `inventory-extra`; browser "product without a SKU" | Pass |
| IN-02 | Buy in cartons, receive and sell in boxes | Everything stored in pieces | API `inventory-extra` "purchase in cartons" | Pass |
| IN-03 | Goods sent to another warehouse | Shown as in transit until they arrive | API and browser | Pass |
| IN-04 | Expired and near-expiry list | The most urgent batch first | API `inventory-extra` "expiry" | Pass |
| PR-01 | Limit for one warehouse | This warehouse is compared alone; without a rule the product limits count | API `procurement-extra`; browser "a limit for one warehouse" | Pass |
| PR-02 | Payment above what is owed | Refused, 409 | API; browser "a payment cannot be more than what is owed" | Pass |
| PR-03 | Two payments at the same time | Together never above what is owed | API "two payments at the same time" | Pass |
| PR-04 | Send back more than is left, or reserved units | Refused, nothing changes | API "is refused above what is left", "reserved units" | Pass |
| PR-05 | Send goods back | Stock, cost layer, average cost and debt change together | API "lowers stock, the cost layer"; browser "goods go back" | Pass |
| PR-06 | Reports without permission, or of another organization | Refused; no foreign data | API "every report downloads as CSV" | Pass |
