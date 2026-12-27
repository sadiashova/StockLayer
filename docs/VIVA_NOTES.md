# Viva notes (Member 1)

সহজ ভাষায় প্রতিটা phase-এ কী বানানো হলো, কীভাবে কাজ করে, কোন file গুরুত্বপূর্ণ, আর viva-র প্রশ্ন-উত্তর।

---

## Phase 1: Database and seed data

### কী বানানো হলো
- PostgreSQL-এ **13টা table** (Prisma model): Organization, OrganizationSettings, User, Role, Permission,
  RolePermission, Plan, Subscription, Session, UserToken, LoginAttempt, AuditLog, ApprovalRequest।
- **Seed script**: 3টা demo plan, সব permission, 1 জন Super Admin, আর 2টা demo organization
  (Dhaka Traders Ltd: 8 জন user, প্রতিটা role-এর একজন; Chattogram Wholesale: 3 জন user)।

### কীভাবে কাজ করে (step by step)
1. `platform.prisma`-তে table-গুলোর নকশা লেখা আছে। `prisma migrate dev` সেটা থেকে SQL বানিয়ে database-এ চালায়।
2. Permission আর role-এর নাম রাখা আছে `packages/shared`-এ। ফলে backend আর frontend একই নাম ব্যবহার করে।
3. নতুন organization তৈরি হয় `provisionOrganization()` দিয়ে, **একটা transaction-এর ভেতরে**।
   এটা একসাথে তৈরি করে organization, settings, 8টা role (তাদের permission সহ), Owner user, আর 14 দিনের trial।
   মাঝপথে কিছু fail করলে পুরোটা বাতিল (rollback) হয়ে যায়, অর্ধেক তৈরি কোনো organization থেকে যায় না।
4. Password কখনো সরাসরি save হয় না। Save হয় শুধু **Argon2id hash**।
5. Seed **idempotent**: যতবার খুশি চালানো যায়। কোনো data মোছে না, যা আগে থেকে আছে সেটা বাদ দিয়ে যায়।

### গুরুত্বপূর্ণ file
- `apps/api/prisma/schema/platform.prisma`: সব table
- `packages/shared/src/roles.ts`, `permissions.ts`, `plans.ts`: role-permission matrix আর demo plan
- `apps/api/src/modules/platform/onboarding/provision.ts`: নতুন tenant তৈরি
- `apps/api/src/modules/platform/onboarding/seed-demo.ts`, `apps/api/prisma/seed.ts`: demo data
- Tests: `catalog.spec.ts` (unit), `test/seed.e2e-spec.ts` (test database-এ)

### Test-এ পাওয়া bug
Viewer/Auditor role-এ `audit.read` permission **দুইবার** ঢুকে গিয়েছিল। Unit test আর database-এর primary key দুটোই সেটা ধরে ফেলেছে, তারপর ঠিক করা হয়েছে।

### Viva questions
1. **Role-কে প্রতিটা organization-এর আলাদা table row হিসেবে রাখলাম কেন?**
   তাহলে Role table-ও অন্য সব tenant table-এর মতো `organizationId` দিয়ে আলাদা থাকে। পরে custom role যোগ করতে বিশেষ কোনো নিয়ম লাগবে না।
2. **Super Admin কেন কোনো organization-এর role না?**
   Super Admin পুরো platform চালায়, কোনো tenant-এর সদস্য না। তাই তার `organizationId` null, আর একটা `isSuperAdmin` flag থাকে।
3. **Password hash কেন, encrypt কেন না?**
   Hash একমুখী, ফেরত আনা যায় না। Encrypt করা data key দিয়ে খুলে ফেলা যায়। Argon2id ইচ্ছা করে ধীর আর বেশি memory খরচ করে, তাই brute-force কঠিন হয়।
4. **Organization তৈরি কেন একটা transaction-এ?**
   ধরা যাক Owner user তৈরি fail করল। Transaction না থাকলে owner ছাড়া একটা organization থেকে যেত। Transaction থাকলে হয় সব তৈরি হয়, নয়তো কিছুই না।
5. **Seed "idempotent" মানে কী, আর কেন দরকার?**
   বারবার চালালেও ফলাফল একই থাকে, duplicate হয় না, data মোছে না। Main database কখনো reset করা যাবে না, তাই এটা জরুরি।

---

## Phase 2: Onboarding and login

### কী বানানো হলো
- **Onboarding wizard** (3 ধাপ): Organization → Owner account → Settings (currency, timezone, date format, tax, default unit)।
- **Login / Logout / "Who am I" (`/auth/me`)**, session cookie, CSRF protection।
- **Security guard-এর ভিত**, যেটা সব member-এর সব endpoint-এ চলে:
  CSRF guard → Auth guard → Access guard (deny by default) → Read-only guard।
- Web-এ design tokens (light/dark theme), form components, login page, app shell (role অনুযায়ী menu)।

### কীভাবে কাজ করে (step by step)
1. Browser প্রথমে `GET /auth/csrf` থেকে একটা **CSRF token** নেয় (cookie-তেও থাকে)। প্রতিটা POST/PATCH/DELETE request-এ
   সেটা `X-CSRF-Token` header-এ পাঠাতে হয়। অন্য website আমাদের cookie দিয়ে request পাঠাতে পারে, কিন্তু header বসাতে পারে না।
   তাই এভাবে CSRF attack আটকায়।
2. Login সফল হলে server একটা random token বানায়। Browser পায় **httpOnly cookie** (JavaScript পড়তে পারে না),
   আর database-এ থাকে শুধু তার **SHA-256 hash**।
3. প্রতিটা request-এ **AuthGuard** cookie থেকে session খোঁজে, তারপর দেখে user ACTIVE কিনা আর organization SUSPENDED কিনা।
   ফলে suspend করলে পরের request-ই আটকে যায় (rule 8)।
4. **AccessGuard**: প্রতিটা endpoint-এ `@Public`, `@Authenticated`, `@RequirePermissions(...)` বা `@SuperAdminOnly` থাকতেই হবে।
   কিছু না থাকলে **403**, অর্থাৎ ভুল করেও কোনো endpoint খোলা থাকে না (rule 5)।
5. Login ভুল হলে email ভুল হোক বা password, message একই: "Incorrect email or password."।
   যে email নেই তার জন্যও একটা dummy hash verify করা হয়, যাতে সময়ের পার্থক্য দেখে কিছু বোঝা না যায়।
   15 মিনিটে এক email-এ 5 বার ভুল হলে, বা এক IP থেকে 20 বার ভুল হলে, **429 Too many attempts**।
6. সব error একই আকারে আসে: `{ error: { code, message, fields } }`। ফলে form-এ ঠিক field-এর নিচে message দেখানো যায়।
7. Input validation-এর নিয়ম (Zod) রাখা আছে `packages/shared`-এ। Web form আর API **একই নিয়ম** ব্যবহার করে।
   Zod অচেনা field ফেলে দেয়, তাই কেউ `isSuperAdmin: true` পাঠালেও কাজ হয় না।

### গুরুত্বপূর্ণ file
- `apps/api/src/core/auth/guards.ts`: চারটা guard
- `apps/api/src/core/auth/session.service.ts`: session তৈরি, খোঁজা, বাতিল
- `apps/api/src/modules/platform/auth/auth.service.ts`: register, login, rate limit
- `apps/api/src/core/audit/audit.service.ts`: audit log
- `packages/shared/src/schemas.ts`: input-এর নিয়ম
- `apps/web/src/app/(auth)/register/page.tsx`: wizard; `apps/web/src/components/app-shell.tsx`: menu আর banner
- Tests: `guards.spec.ts`, `test/auth.e2e-spec.ts`, `apps/web/e2e/auth.spec.ts` (আসল browser)

### Viva questions
1. **httpOnly cookie কেন?**
   Page-এ কোনো খারাপ script (XSS) ঢুকলেও `document.cookie` থেকে session token চুরি করতে পারবে না।
2. **CSRF attack কী, আর আমরা কীভাবে আটকাই?**
   অন্য site আপনার browser দিয়ে আমাদের API-তে request পাঠায়, আর browser নিজে cookie লাগিয়ে দেয়।
   আমরা একটা token header-এ চাই, যেটা অন্য site পড়তে বা বসাতে পারে না।
3. **"Deny by default" কোথায় implement করা হয়েছে?**
   `AccessGuard`-এ: route-এ access decorator না থাকলে request 403 হয়, আর log-এ error লেখা হয়।
4. **Suspend করা organization-এর user সাথে সাথে কেন আটকে যায়?**
   প্রতিটা request-এ AuthGuard database থেকে organization-এর status পড়ে। JWT হলে token expire না হওয়া পর্যন্ত চলত।
5. **Login rate limit email-এর উপর কেন, user-এর উপর না?**
   Email ধরে গুনলে যে email নেই তার ক্ষেত্রেও একই 429 আসে। User ধরে গুনলে "এই account আছে" ধরা পড়ে যেত।

## Phase 3: Tenant isolation and RBAC

### কী বানানো হয়েছে
- **Tenant-scoped data access layer** (`TenantPrismaService`): feature code-এর সব database query এখান দিয়ে যায়।
  প্রতিটা query-তে নিজে থেকেই `organizationId = <login করা user-এর organization>` যোগ হয়।
- User management: list (search, filter, sort, pagination), invite, password দিয়ে user বানানো, নাম বদলানো,
  role বদলানো, activate/deactivate, invitation আবার পাঠানো বা বাতিল করা।
- Roles আর permission matrix (`GET /roles`), organization settings (`GET/PATCH /organization`)।
- Invite link (console-এ print হয়) → `/accept-invite` page-এ password set করলেই login।
- Web: Users page (DataTable, dialog, confirm dialog), Roles matrix page, Settings page, Accept-invite page।
- Shared UI: `DataTable`, `Dialog`, `ConfirmDialog`, `EmptyState`, `ErrorState`, `LoadingState`, `useApi` hook।

### কীভাবে কাজ করে (step by step)
1. Request আসে → AuthGuard session থেকে `organizationId` বের করে `RequestContext`-এ রাখে (rule 1)।
   URL, body বা header থেকে organization কখনো নেওয়া হয় না।
2. Service লেখে `this.tenant.db.user.findUnique({ where: { id } })`।
3. Prisma extension (`$allOperations`) query চলার আগে `scopeArgs()` call করে:
   - read/update/delete হলে `where`-এ `organizationId` যোগ করে;
   - create হলে `data.organizationId` বসিয়ে দেয় (client কিছু পাঠালেও সেটা overwrite হয়);
   - update-এ `organizationId` বদলানো যায় না (data থেকে মুছে দেয়)।
4. তাই Tenant A যদি Tenant B-এর user id দিয়ে request করে, query কিছুই খুঁজে পায় না, ফলে **404**।
   যে id-র কোনো record নেই, তার জন্যও একই 404 (rule 3: record আছে কিনা বলা হয় না)।
5. Login করা organization না থাকলে (যেমন Super Admin বা background job), বা model register করা না থাকলে,
   query চলেই না, error দেয় (**fail closed**)।
6. Unit test সব `.prisma` file পড়ে দেখে: `organizationId` আছে এমন প্রতিটা model `TENANT_MODELS`-এ আছে কিনা।
   Member 2 বা 3 নতুন table যোগ করে register করতে ভুলে গেলে test fail করবে।
7. Role-এর নিয়ম (`role-rules.ts`): নিজের rank-এর চেয়ে বেশি power-এর role দেওয়া যায় না, নিজের নেই এমন permission আছে
   এমন role-ও দেওয়া যায় না। উঁচু rank-এর user-কে বদলানো যায় না, নিজের role বা status বদলানো যায় না।
8. **শেষ Owner রক্ষা**: role বা status বদলানোর আগে `SELECT ... FOR UPDATE` দিয়ে organization row lock করা হয়,
   তারপর Owner গোনা হয়। দুইজন Owner একই মুহূর্তে একে অপরকে নামাতে চাইলে একজন সফল হবে, অন্যজন পাবে `LAST_OWNER`।

### গুরুত্বপূর্ণ file
- `apps/api/src/core/tenancy/scope-args.ts` (নিয়ম), `tenant-prisma.service.ts` (extension), `tenant-models.ts` (registry)
- `apps/api/src/modules/platform/users/users.service.ts`, `role-rules.ts`
- `apps/api/src/modules/platform/roles/roles.controller.ts`, `organization/organization.controller.ts`
- `apps/web/src/components/ui/data-table.tsx`, `dialog.tsx`, `states.tsx`; `apps/web/src/app/(app)/users/page.tsx`
- Tests: `scope-args.spec.ts`, `tenant-models.spec.ts`, `role-rules.spec.ts`, `test/tenancy.e2e-spec.ts`,
  `test/users.e2e-spec.ts`, `apps/web/e2e/users.spec.ts`

### Viva questions
1. **প্রতিটা query-তে tenant filter লাগানো কে নিশ্চিত করে? Developer ভুলে গেলে কী হবে?**
   Shared tenant client নিজেই filter যোগ করে, developer-কে লিখতে হয় না। নতুন model register না করলে query error দেয়,
   আর schema-scan test-ও fail করে।
2. **অন্য tenant-এর record-এ 403 না দিয়ে 404 কেন?**
   403 দিলে বোঝা যেত "এই id-র record আছে, শুধু আপনার access নেই"। 404 দিলে কিছুই ফাঁস হয় না।
3. **Client যদি body-তে `organizationId` পাঠায়?**
   Zod validation অচেনা field ফেলে দেয়। তারপরও extension create-এর সময় session-এর organizationId বসায়,
   আর update-এ ওই field মুছে দেয়। এটা test-এও দেখানো আছে।
4. **Admin কেন Owner role দিতে পারে না?**
   Owner-এর rank (100) Admin-এর (80) চেয়ে বেশি, আর তাতে `subscription.manage` আছে যেটা Admin-এর নেই।
   Backend `canAssignRole` এটা আটকায়, আর UI-তে option-টাই দেখায় না।
5. **শেষ Owner-এর race condition কীভাবে আটকানো হয়েছে?**
   একটা transaction-এর ভিতরে organization row-এ `FOR UPDATE` lock নেওয়া হয়, তাই দ্বিতীয় request প্রথমটা শেষ হওয়া পর্যন্ত
   অপেক্ষা করে, তারপর নতুন অবস্থা দেখে গোনে। Parallel request দিয়ে e2e test আছে।

## Phase 4: Audit log and plan limits

### কী বানানো হয়েছে
- **Plan limit** (`PlanLimitService`): user, warehouse আর product-এর সংখ্যা plan অনুযায়ী সীমিত।
  Concurrency-safe: একসাথে অনেক request এলেও limit পার হয় না।
- **Audit log page** (`/audit`): search, area, result (success/failed) আর date range দিয়ে filter, details dialog।
- **Subscription page** (`/subscription`): current plan, usage bar (যেমন "3 of 3"), তিনটা plan-এর তুলনা।
- Demo: Rajshahi Mini Mart (Starter plan, 3টা user seat-ই ভরা), তাই BB-09 live দেখানো যায়।
- `docs/FOR_TEAMMATES.md`: Member 2 আর 3-এর জন্য copy-paste guide।

### কীভাবে কাজ করে (step by step)
1. User তৈরি করতে চাইলে `createWithinLimit('users', ...)` একটা transaction খোলে।
2. প্রথমেই `SELECT ... FROM "Organization" ... FOR UPDATE` দিয়ে নিজের organization-এর row lock করে।
   একই organization-এর দ্বিতীয় request এখানে অপেক্ষা করে।
3. তারপর গোনে এখন কতজন আছে (active + invited), আর plan-এর limit পড়ে।
4. জায়গা থাকলে একই transaction-এ insert করে, তারপর commit হয় আর lock ছেড়ে দেয়।
   জায়গা না থাকলে **403 PLAN_LIMIT_REACHED**, সাথে পরিষ্কার message:
   "Your Starter plan allows 3 users and you have 3. Upgrade your plan to add more users."
5. Lock না থাকলে দুইটা request একসাথে "2 জন আছে" গুনে দুজনেই insert করত, আর limit পার হয়ে যেত।
   Test-এ 10টা parallel request পাঠানো হয়েছে, খালি জায়গা ছিল 2টা: ঠিক 2টা সফল হয়েছে।
6. **Audit যখন transaction rollback হয়**: `audit.track()` transaction-এর বাইরে থাকে। কাজ fail করলে transaction
   rollback হয়, তারপর audit row আলাদা connection দিয়ে লেখা হয়, তাই FAILURE row থেকে যায়।
   Test: insert-এর পরে error ছোড়া হয়েছে → item নেই, কিন্তু audit row আছে।
7. Downgrade-এর পর usage limit-এর বেশি হলে data রাখা থাকে, শুধু নতুন কিছু তৈরি করা যায় না।

### গুরুত্বপূর্ণ file
- `apps/api/src/core/limits/plan-limit.service.ts`, `limit-check.ts` (pure নিয়ম)
- `apps/api/src/modules/platform/audit/audit.controller.ts`, `subscription/subscription.controller.ts`
- `apps/web/src/app/(app)/audit/page.tsx`, `subscription/page.tsx`
- Tests: `limit-check.spec.ts`, `test/limits-audit.e2e-spec.ts`, `apps/web/e2e/limits-audit.spec.ts`

### Viva questions
1. **Plan limit check-এ race condition কী, আর কীভাবে আটকানো হয়েছে?**
   "গোনা" আর "insert"-এর মাঝখানে আরেকটা request ঢুকে যেতে পারে। Organization row lock করলে
   একই organization-এর request একটার পর একটা চলে।
2. **পুরো table lock না করে organization row lock কেন?**
   শুধু ওই organization অপেক্ষা করে, অন্য tenant-এর কাজ আটকায় না।
3. **Transaction rollback হলেও audit row কীভাবে থাকে?**
   Audit আলাদা connection দিয়ে transaction শেষ হওয়ার পরে লেখা হয়। Transaction-এর ভিতরে লিখলে rollback-এ সেটাও মুছে যেত।
4. **Parallel test-এ কোন bug ধরা পড়েছিল?**
   প্রথমে audit row transaction-এর ভিতর থেকে লেখা হচ্ছিল। Lock ধরে রাখা transaction নতুন connection-এর জন্য অপেক্ষা করছিল,
   অথচ সব connection অন্য অপেক্ষমাণ transaction-এর হাতে, তাই timeout হচ্ছিল। Audit transaction-এর বাইরে নিয়ে fix করা হয়েছে (D42)।
5. **Downgrade করলে বেশি data থাকলে কী হয়?**
   কিছু মোছা হয় না। শুধু নতুন তৈরি করা বন্ধ থাকে, যতক্ষণ না usage limit-এর নিচে নামে বা upgrade করা হয়।

## Phase 5: Shared UI and dashboard

### কী বানানো হয়েছে
- **Dashboard**: চারটা stat tile (team members, user seats, plan status, pending approvals), "Getting started" checklist,
  recent activity (শুধু যাদের `audit.read` আছে)।
- **Widget slots**: Member 2 (low stock, stock value chart) আর Member 3 (open POs, gross profit chart)-এর জন্য জায়গা।
  এখন sample data দেখায়, তবে dashed border আর "Sample data" badge দিয়ে পরিষ্কারভাবে চিহ্নিত করা।
- Shared components (Phase 3-এ শুরু): DataTable (search, filter, sort, pagination, phone-এ card view),
  Dialog, ConfirmDialog, Empty/Error/Loading states, `useApi` hook।
- Inventory আর Procurement menu-র placeholder page: কে module-টা বানাচ্ছে সেটা বলে দেয়।

### কীভাবে কাজ করে (step by step)
1. Dashboard `GET /dashboard` call করে। API tenant client দিয়ে user গোনে, plan usage পড়ে, pending approvals গোনে।
2. User-এর `audit.read` না থাকলে `recentActivity: null` আসে, তাই page সেই card দেখায় না (backend-ও data পাঠায় না)।
3. Widget registry থেকে শুধু সেই widget-গুলো দেখানো হয় যেগুলোর permission user-এর আছে (`can(w.permission)`)।
4. Chart-এর পাশে "View as table" button আছে, তাই screen reader user বা যারা রং আলাদা করতে পারেন না, তারাও সংখ্যা পড়তে পারেন।
5. Keyboard: table-এর sort header আসলে button (Enter চাপলে sort হয়, `aria-sort` বদলায়)। Dialog Escape চাপলে বন্ধ হয়,
   আর focus যে button দিয়ে খোলা হয়েছিল সেখানে ফিরে যায়।
6. ছোট screen-এ table card হয়ে যায়, তাই পাশে scroll করতে হয় না (Pixel 7 test)।

### গুরুত্বপূর্ণ file
- `apps/api/src/modules/platform/dashboard/dashboard.controller.ts`
- `apps/web/src/app/(app)/dashboard/page.tsx`, `components/dashboard/widgets.tsx`, `widget-frame.tsx`, `sample-bar-chart.tsx`
- `apps/web/src/components/ui/data-table.tsx`, `dialog.tsx`, `states.tsx`
- Tests: `test/dashboard.e2e-spec.ts`, `apps/web/e2e/dashboard-ui.spec.ts`

### Viva questions
1. **Sample data কেন দেখানো হচ্ছে, আর কীভাবে বোঝা যায় যে এটা আসল না?**
   Products আর POs Member 2/3-এর কাজ। Layout আগে থেকেই ready রাখতে sample widget আছে। প্রতিটার dashed border,
   "Sample data" badge, আর লেখা "These numbers are not real"।
2. **Teammate কীভাবে নিজের widget যোগ করবে?**
   `widgets.tsx`-এ একটা entry: title, permission, render function। Dashboard page বদলাতে হয় না।
3. **Hidden widget কি security?**
   না। UI-তে লুকানো শুধু সুবিধার জন্য। আসল check হয় backend-এ, প্রতিটা API endpoint-এর permission দিয়ে।
4. **Accessibility-র জন্য কী কী করা হয়েছে?**
   Label-যুক্ত field, error-এর জন্য `aria-describedby`, sort-এর জন্য `aria-sort`, dialog-এ focus management,
   chart-এর table view, skip link, reduced motion, আর light/dark theme token।
5. **DataTable server-side pagination কেন?**
   হাজার হাজার row browser-এ না এনে API থেকে শুধু এক page আনা হয়। Search, filter আর sort-ও database-এ হয়।

## Phase 6: Subscription lifecycle, approvals, admin and account security

### কী বানানো হয়েছে
- **Subscription**: 14 দিনের trial (Growth limit), শেষের 3 দিন আগে reminder banner, "Demo payment" button (কোনো টাকা কাটে না),
  upgrade (সাথে সাথে), downgrade (period শেষে), pending downgrade cancel। Trial শেষ হলে organization read-only।
- **Approvals**: একজন request করে, অন্য একজন approve বা reject করে। নিজের request নিজে approve করা যায় না।
  Built-in example: "Change a user's role"। Member 2/3 নিজেদের type register করবে।
- **Super Admin** (`/admin`): সব organization-এর list, suspend (reason লাগবে + confirm dialog), reactivate, failed logins, admin actions।
- **Account**: password reset (link console-এ print হয়), email verification, password change, নিজের activity history।
- **Security monitoring**: users page-এ failed logins আর locked account unlock।
- **Reports**: user activity report (date range) আর subscription usage report।

### কীভাবে কাজ করে (step by step)
1. প্রতিটা request-এ `SessionService.resolve` subscription দেখে: trial শেষ? → EXPIRED। Paid period শেষ? → renew,
   আর downgrade থাকলে তখন apply। এটা pure function `dueLifecycleChanges()` ঠিক করে, তাই unit test করা সহজ।
2. EXPIRED হলে `ReadOnlyGuard` সব write request আটকায় (`SUBSCRIPTION_READ_ONLY`), শুধু plan বেছে নেওয়া আর demo payment চলে।
3. Approval: `POST /approvals` → payload Zod দিয়ে check, তারপর PENDING। Approver `POST /approvals/:id/decision` দিলে
   `canDecide()` দেখে requester নিজে কিনা। তারপর `updateMany where status=PENDING` দিয়ে claim করে (দুজন একসাথে চাপলে একজনই জেতে)।
   Approve হলে executor approver-এর permission দিয়ে কাজটা করে; fail হলে request আবার PENDING হয়।
4. Suspend: Super Admin reason লিখে confirm করে → organization SUSPENDED, তার সব session মুছে যায়, audit row লেখা হয়।
   ওই org-এর কেউ login করলে পরিষ্কার message পায়।
5. Password reset: email দিলে সবসময় 204 (email আছে কিনা বলে না)। Link-এর token hash হিসেবে DB-তে থাকে, 1 ঘণ্টা valid, একবারই চলে।
   নতুন password set হলে সব session বাতিল।

### গুরুত্বপূর্ণ file
- `apps/api/src/modules/platform/subscription/subscription-lifecycle.ts`, `subscription.service.ts`
- `apps/api/src/modules/platform/approvals/approval-registry.ts`, `approvals.service.ts`
- `apps/api/src/modules/platform/admin/admin.controller.ts`
- `apps/api/src/modules/platform/account/account.service.ts`
- `apps/api/src/modules/platform/reports/reports.controller.ts`
- Web: `(admin)/admin/page.tsx`, `(app)/approvals`, `(app)/reports`, `(app)/subscription`, `(auth)/forgot-password`, `reset-password`, `verify-email`
- Tests: `test/phase6.e2e-spec.ts`, `subscription-lifecycle.spec.ts`, `approval-registry.spec.ts`, `apps/web/e2e/phase6.spec.ts`

### Viva questions
1. **Trial শেষ হলে কে subscription EXPIRED করে? Cron job আছে?**
   না। পরের request-এ `SessionService` pure function দিয়ে দেখে কী বাকি আছে, তারপর `updatedAt` মিলিয়ে update করে।
   তাই দুটো request একসাথে এলেও একবারই apply হয়।
2. **কেউ নিজের request নিজে approve করতে পারে না, এটা কোথায় check হয়?**
   Backend-এ `canDecide()` function-এ (requesterId === deciderId হলে না)। UI button লুকানো শুধু সুবিধা; test API call দিয়ে check করে।
3. **দুজন approver একসাথে approve চাপলে কী হয়?**
   `updateMany where status = PENDING` একটাই row বদলাতে পারে। যে আগে পায় সে জেতে, অন্যজন 409 পায়।
4. **Password reset-এ email না থাকলেও 204 কেন?**
   যাতে attacker জানতে না পারে কোন email-এর account আছে (account enumeration বন্ধ)।
5. **Super Admin কি সাধারণ API দিয়ে অন্য org-এর data পড়তে পারে?**
   না। Tenant client Super Admin-এর জন্য কাজ করে না। শুধু আলাদা `/admin` endpoint আছে, সব action audit হয়।

## Phase 7: Testing and QA

### কী করা হয়েছে
- তিন ধরনের test: **unit** (একটা function বা class আলাদা করে), **API e2e** (আসল HTTP request, আসল test database),
  **browser e2e** (Playwright দিয়ে আসল browser-এ click)।
- নতুন white-box test: audit service-এর সব branch, tenant middleware (Prisma extension) সরাসরি, password আর token helper।
- Coverage মাপা হয়েছে unit + API e2e একসাথে: `npm run test:cov:all` (Vitest + v8)।
- `07_Testing_QA/` folder-এ strategy, black-box cases, white-box cases, execution report, bug board আর evidence।

### Real result
- Unit 171/171, API e2e 92/92, browser 28/28। Coverage: statements 94.88%, branches 80.53%।
  Security logic: statements 97.84%, branches 93.55% (target 90%)।
- Bug board-এ 10টা আসল bug (1 High, 3 Medium, 6 Low), সব Closed, প্রতিটার জন্য test আছে।

### কীভাবে কাজ করে (step by step)
1. `vitest.config.cov.ts` e2e config নেয় (তাই শুধু `stocklayer_test` database ব্যবহার হয়), আর `*.spec.ts` ও `*.e2e-spec.ts` দুটোই চালায়।
2. v8 coverage দেখে কোন line আর কোন branch (if/else-এর প্রতিটা দিক) চলেছে।
3. Security group-এর সংখ্যা `coverage-summary.json` থেকে security file-গুলো যোগ করে বের করা হয়েছে।
4. প্রতিটা bug-এর জন্য: কোন test ধরেছে, কী fix, কোন commit, retest result।

### গুরুত্বপূর্ণ file
- `apps/api/vitest.config.cov.ts`, `apps/api/src/core/audit/audit.service.spec.ts`,
  `apps/api/src/core/tenancy/tenant-prisma.service.spec.ts`, `apps/api/src/core/auth/password-tokens.spec.ts`
- `07_Testing_QA/*.md`, `07_Testing_QA/evidence/*`

### Viva questions
1. **Black box আর white box test-এর পার্থক্য কী?**
   Black box: ভিতরের code না দেখে শুধু input আর output দেখা (যেমন BB-03 ভুল password দিলে কী উত্তর আসে)।
   White box: code-এর প্রতিটা path জেনে test করা (যেমন tenant middleware-এ session না থাকলে error হয় কিনা)।
2. **Branch coverage 80% মানে কী?**
   Code-এ যত if/else, `??`, `?:` আছে, তাদের দুই দিকের 80% অন্তত একবার test-এ চলেছে।
3. **Coverage বেশি মানেই কি code ঠিক?**
   না। Coverage শুধু বলে code চলেছে। তাই প্রতিটা test-এ আসল assertion আছে (status code, message, database-এ কী বদলাল)।
4. **Tenant isolation কীভাবে test করলেন?**
   Unit level-এ `scopeArgs` আর Prisma extension, e2e level-এ Tenant A login করে Tenant B-এর id দিয়ে read/update/delete,
   সব 404 আর B-এর data অপরিবর্তিত। এটা BB-13।
5. **সবচেয়ে বড় bug কোনটা ছিল?**
   BUG-006: parallel request-এ timeout। Transaction lock ধরে রেখে audit-এর জন্য দ্বিতীয় connection চাইছিল, pool শেষ।
   Fix: audit transaction-এর বাইরে লেখা। 10টা parallel request-এর test দিয়ে ধরা পড়েছিল।

## Phase 8: Documents and deployment

### কী করা হয়েছে
- `03_UI_UX`: design system (রং, contrast মাপা হয়েছে, component, pattern), sitemap, wireframe।
- `04_Architecture`: architecture diagram, ERD, API reference, security design (auth flow, permission matrix,
  tenant isolation, error handling, logging), backup/recovery plan।
- `06_Application`: setup guide, demo account, deployment guide। `09_AI_Usage`: AI কোথায় কীভাবে ব্যবহার হয়েছে।
- Deployment file: `Dockerfile`, `deploy/docker-compose.yml` (PostgreSQL + API + web + Caddy HTTPS)।
- নতুন setting `TRUST_PROXY`: Docker-এর ভিতরে browser-এর আসল IP বোঝার জন্য।

### কীভাবে কাজ করে (deployment, step by step)
1. Caddy internet থেকে HTTPS request নেয় (certificate নিজেই আনে), web container-এ পাঠায়।
2. Web (Next.js) page দেখায়, আর `/api/*` request private network দিয়ে API container-এ পাঠায়।
3. API শুধু private network-এ, database-ও তাই। Internet থেকে সরাসরি যাওয়া যায় না।
4. Production-এ cookie `Secure`, তাই HTTPS ছাড়া login হবে না। এজন্য Caddy দরকার।
5. `TRUST_PROXY=loopback, uniquelocal` মানে শুধু Docker network-এর proxy-কে বিশ্বাস করা হয়। `true` দিলে যে কেউ
   fake IP পাঠিয়ে login limit এড়াতে পারত, তাই সেটা refuse করা হয়।

### গুরুত্বপূর্ণ file
- `Dockerfile`, `deploy/docker-compose.yml`, `deploy/Caddyfile`, `06_Application/DEPLOYMENT.md`
- `apps/api/src/core/config/env.validation.ts` (`TRUST_PROXY`), `apps/api/src/app.setup.ts`
- `04_Architecture/*.md`, `03_UI_UX/*.md`

### Viva questions
1. **Architecture-টা এক লাইনে বলুন।**
   Browser → (HTTPS) Caddy → Next.js web → (private) NestJS API → PostgreSQL। সব tenant একটা database শেয়ার করে,
   কিন্তু প্রতিটা row-তে `organizationId` আর একটা shared data layer সব query filter করে।
2. **Browser কেন সরাসরি API call করে না?**
   Same origin থাকলে httpOnly cookie সহজে কাজ করে, CORS লাগে না, আর API internet-এ খোলা থাকে না।
3. **Backup কীভাবে নেবেন আর restore কীভাবে?**
   `pg_dump -Fc` দিয়ে প্রতিদিন dump, একটা copy server-এর বাইরে। Restore আগে আলাদা database-এ practice করে,
   তারপর API বন্ধ করে `pg_restore`, তারপর health check আর login দিয়ে যাচাই।
4. **Permission matrix কোথা থেকে এসেছে? Document আর code মিলবে কীভাবে?**
   `packages/shared/src/roles.ts` থেকে script দিয়ে generate করা, তাই code-এর সাথে হুবহু এক।
5. **কী এখনো বাকি বা ঝুঁকি?**
   আসল email আর payment নেই (demo), Docker image এখনো build করে দেখা হয়নি, শুধু Super Admin বানানোর আলাদা command নেই,
   আর inventory/procurement Member 2/3-এর কাজ।

## Integration: তিনজনের কাজ এক branch-এ (`integration/full-project`)

### কী করা হয়েছে
- Optional SMTP: `.env`-এ `SMTP_HOST` দিলে আসল email যায়, খালি থাকলে আগের মতো API console-এ print হয়।
- Member 2 (inventory, sales) আর Member 3 (procurement, finance)-এর branch `--no-ff` merge করা হয়েছে।
- Merge-এর পর 15টা সমস্যা পাওয়া গেছে (I-1 থেকে I-15, `docs/INTEGRATION_CHANGES.md`), সব fix করা হয়েছে।
- সব stock movement এখন একটাই ledger দিয়ে যায়: GRN, sale, transfer, return, count, adjustment।
- নতুন web page: transfers, purchase orders, suppliers, reorder, finance। Dashboard widget এখন আসল data দেখায়।
- Demo seed-এ Dhaka Traders-এর জন্য warehouse, product, PO, sale, transfer, count তৈরি হয়।

### কীভাবে কাজ করে (একটা rice-এর গল্প, step by step)
1. Procurement officer PO বানায় আর issue করে। GRN দিলে stock বাড়ে, আর প্রতিটা receipt-এর জন্য একটা **cost layer** হয়
   (100 @ ৳100, তারপর 100 @ ৳120)। WAC নতুন করে হিসাব হয়: (100×100 + 100×120) / 200 = ৳110।
2. Sales manager 150-এর order দেয়। Stock AVAILABLE থেকে RESERVED-এ যায়। কম থাকলে 409, অথবা "allow backorder" দিলে
   যতটা আছে ততটা reserve, বাকিটা পরে `allocate`।
3. Dispatch-এ FIFO: আগে পুরনো layer খরচ হয়। 100×100 + 50×120 = ৳16,000 (FIFO COGS)। WAC হলে 150×110 = ৳16,500।
   দুটোই `CogsEntry`-তে লেখা থাকে, finance page পাশাপাশি দেখায় (BB-10)।
4. Transfer: যে request করেছে সে approve করতে পারে না (403)। Dispatch-এ layer গুলো আসল cost আর তারিখসহ অন্য warehouse-এ যায়।
5. Return: যা dispatch হয়েছে তার বেশি return করা যায় না। Restock হলে বিক্রির সময়ের cost-এই ফেরত আসে, আর revenue/COGS
   negative row দিয়ে উল্টে যায়।
6. সব সময় নিয়ম: সব cost layer-এর বাকি quantity = AVAILABLE + RESERVED। Test প্রতিটা product আর warehouse-এ এটা check করে।

### Race condition কীভাবে আটকানো হয়
- আগে document row (order/PO/transfer) lock (`FOR UPDATE`), তারপর product row গুলো id অনুযায়ী সাজিয়ে lock।
  সবসময় একই ক্রমে lock নিলে deadlock হয় না।
- Document number `pg_advisory_xact_lock` দিয়ে, তাই দুটো request একই নম্বর পায় না।
- Test: শেষ 1টা unit-এর জন্য 10টা order একসাথে → ঠিক 1টা সফল। একই GRN দুবার একসাথে → একবারই হিসাব হয়।

### গুরুত্বপূর্ণ file
- `apps/api/src/modules/inventory/stock/stock.service.ts`, `stock/locks.ts`, `stock/refs.ts`
- `apps/api/src/modules/inventory/sales/sales.service.ts`, `transfers/`, `returns/`, `reconciliation/`
- `apps/api/src/modules/procurement/procurement.service.ts`, `finance.service.ts`, `costing.service.ts`
- `apps/api/src/platform/dashboard/dashboard-widgets.ts`, `apps/api/src/modules/inventory/demo/seed-inventory-demo.ts`
- `apps/api/test/integration.e2e-spec.ts`, `apps/web/e2e/integration.spec.ts`

### Viva questions
1. **FIFO আর WAC-এর পার্থক্য উদাহরণ দিয়ে বলুন।**
   উপরের rice-এর হিসাব: FIFO ৳16,000, WAC ৳16,500। FIFO আসল layer ধরে খরচ নেয়, WAC গড় দাম নেয়।
2. **Expired batch কী হয়?**
   Expired layer reserve বা dispatch করা যায় না, 409 `EXPIRED_STOCK` (BB-08)। Stock count-এর shortage-এ শুধু ধরা যায়।
3. **কেউ নিজের transfer বা count approve করতে পারে?**
   না, 403। এটা segregation of duties: যে চায় আর যে অনুমতি দেয় আলাদা মানুষ।
4. **Merge-এর সময় সবচেয়ে বড় সমস্যা কী ছিল?**
   Member 3-এর controller-এ permission ছিল না আর `organizationId` body থেকে নিত (I-11), আর child row-এ
   `organizationId` ছিল না (I-3)। দুটোই tenant isolation ভাঙতে পারত। এখন session থেকে organization আসে আর সব row-এ থাকে।
5. **কী এখনো বাকি?**
   `docs/REMAINING_WORK.md` দেখুন: supplier payment, supplier comparison, RFQ, bin, serial number, CSV import
   (owner-রা পরে করবে), আর return/transfer এখনো WAC বদলায় না।

---

## Remaining work, Part A (Member 1): email check, request limit, বড় adjustment, CSV export

### কী বানানো হলো
- **Email দুই mode-এ প্রমাণ করা:** console mode আর SMTP mode। Test-এ fake transport থাকে, তাই real email যায় না।
- **`npm run mail:test -- নিজের@email`**: নিজের SMTP setting ঠিক আছে কি না দেখার command। Password কখনো দেখায় না।
- **Request limiter:** login ছাড়া যেসব endpoint চলে, সেখানে এক IP থেকে বেশি request এলে 429।
- **বড় stock adjustment:** 100 unit-এর বেশি বা 50,000 টাকার বেশি হলে অন্য একজনের approval লাগে।
- **CSV export:** file-এ সময়, filter আর organization-এর নাম থাকে।

### কীভাবে কাজ করে
1. Limiter সবার আগের guard। Public endpoint হলে IP ধরে গোনে, limit পার হলে "কত মিনিট পরে চেষ্টা করুন" বলে।
2. Adjustment এলে `isLargeAdjustment()` দেখে ছোট না বড়। ছোট হলে সাথে সাথে হয় (200)। বড় হলে একটা request তৈরি হয় (202), stock বদলায় না।
3. অন্য একজন approve করলে তখন product row lock করে stock আবার check হয়, তারপর বদলায়।
4. CSV-তে কোনো নাম `=` দিয়ে শুরু হলে আগে একটা `'` বসে, তাই Excel সেটাকে formula ভাবে না।

### গুরুত্বপূর্ণ file
- `apps/api/src/core/rate-limit/public-rate-limit.guard.ts`, `core/reports/csv.ts`, `core/mail/mail-test.ts`
- `apps/api/src/modules/inventory/adjustments/adjustments.service.ts`, `packages/shared/src/reports.ts`
- Test: `apps/api/test/platform-extra.e2e-spec.ts`

### Viva questions
1. **CSV formula injection কী?** Product-এর নাম `=HYPERLINK(...)` হলে Excel file খোলার সময় সেটা চালাতে পারে। আমরা নামের আগে `'` দিই, তাই সেটা শুধু text।
2. **Negative number-এর আগে `'` দেন না কেন?** Number type আলাদা করে জানা আছে, number-এ formula থাকতে পারে না। `'` দিলে Excel যোগ করতে পারত না।
3. **নিজের request নিজে approve করা যায় না কেন?** Separation of duties: একজন একা stock সরিয়ে নিজেই সেটা বৈধ করতে পারবে না।
4. **দুইজন একসাথে approve করলে?** Update-টা শুধু status PENDING থাকলে চলে। একজন জেতে, অন্যজন 409 পায়। Test-এ stock একবারই বদলেছে।
5. **Limiter-এর দুর্বলতা কী?** Counter memory-তে, তাই API restart হলে শূন্য হয়, আর একাধিক server হলে Redis লাগবে।
6. **Limit ভেঙে দুবারে 90 করে দিলে?** এটা আটকায় না। প্রতিটা change audit log-এ থাকে, আর এটা `DECISIONS.md`-তে known limit হিসেবে লেখা।

---

## Remaining work, Part B (Member 2): SKU, unit, in transit, report, unit test

### কী বানানো হলো
- **Auto SKU:** SKU ঘর খালি রাখলে `GRO-MIN-0001`-এর মতো SKU নিজে তৈরি হয়। চাইলে নিজে লেখা যায়।
- **Unit:** carton, box, piece। যেমন 1 carton = 24 pcs। Database-এ সব সময় ছোট unit (base unit) থাকে।
- **In transit:** এক warehouse থেকে বের হয়েছে কিন্তু অন্যটায় পৌঁছায়নি, এমন মাল আলাদা করে দেখা যায়।
- **Report:** inventory summary, sales, expiry। Date আর warehouse filter আছে, CSV নামানো যায়।
- **Product খোঁজা:** form-এ নাম বা SKU লিখে product খোঁজা যায়।

### কীভাবে কাজ করে
1. SKU = category-র 3 অক্ষর + নামের 3 অক্ষর + পরের নম্বর। Transaction আগে organization row lock করে, তাই দুজন একসাথে product বানালেও নম্বর আলাদা হয়।
2. কেউ "2 carton" লিখলে server 2 × 24 = 48 করে, তারপর order বা stock-এ 48 pcs save করে। দাম সব সময় প্রতি pcs।
3. In transit = পাঠানো − পৌঁছানো। এটা আলাদা করে save করি না, transfer line থেকে হিসাব করি।
4. Expiry report পুরোনো batch আগে দেখায়। 30 দিনের মধ্যে শেষ হলে "Near expiry"।

### গুরুত্বপূর্ণ file
- `apps/api/src/modules/inventory/products/sku.ts`, `products/units.ts`, `stock/expiry.ts`, `reports/inventory-reports.service.ts`
- `packages/shared/src/units.ts`, `apps/web/src/components/product-select.tsx`, `components/report-view.tsx`
- Test: `sales/sales.service.spec.ts`, `warehouses/warehouses.service.spec.ts`, `apps/api/test/inventory-extra.e2e-spec.ts`

### Viva questions
1. **একই সময়ে 8টা product বানালে SKU এক হয়ে যাবে না?** না। Organization row lock থাকায় একটার পর একটা চলে। Test-এ 8টা আলাদা SKU এসেছে।
2. **Stock কেন base unit-এ রাখেন?** কেউ carton-এ কেনে, কেউ pcs-এ বেচে। এক unit-এ রাখলে যোগ-বিয়োগে ভুল হয় না।
3. **Carton-এর size 24 থেকে 30 করলে পুরোনো order বদলাবে?** না, পুরোনো order আগেই pcs-এ save হয়েছে।
4. **Base unit পরে বদলানো যায় না কেন?** Stock-এ 10 pcs থাকলে নাম বদলে "10 carton" হয়ে যেত। তাই প্রথম movement-এর পর 409 আসে।
5. **Reserve আর dispatch-এর পার্থক্য কী?** Reserve করলে AVAILABLE থেকে RESERVED-এ যায়, cost layer বদলায় না। Dispatch করলে stock বের হয় আর পুরোনো layer থেকে cost কাটে (FIFO)।
6. **Transaction rollback কীভাবে test করেছেন?** দুই line-এর order, দ্বিতীয় line-এ stock কম। পুরো order বাতিল হয়, প্রথম line-এর reservation-ও থাকে না। Unit test-এ আর আসল PostgreSQL-এ দুইভাবেই দেখা হয়েছে।
7. **In-transit মাল কার stock?** কোনো warehouse-এর on hand-এ ধরা হয় না, আলাদা দেখানো হয়।

## Remaining work, Part C (Member 3): payment, purchase return, reorder, stock analysis, report

### কী বানানো হলো
- **Warehouse-এর নিজের limit:** একই product-এর জন্য এক warehouse-এ minimum 5, অন্যটায় 60 রাখা যায়।
- **Supplier payment:** কোন supplier কত টাকা পাবে, কত দেওয়া হয়েছে, সব history।
- **Purchase return:** খারাপ মাল supplier-কে ফেরত। Stock, cost layer আর পাওনা টাকা একসাথে কমে।
- **Stock analysis:** fast/slow, dead stock, aging, overstock, stockout risk।
- **Report:** purchase, supplier, low stock, analysis, aging, dead stock, financial, profitability। সবগুলোর CSV আছে।
- **GRN planner-এর unit test:** partial, complete, over-receipt, zero, অচেনা product।

### কীভাবে কাজ করে
1. Suggested order = maximum − (available + আসার পথে + open PO)। Available-এ reserved আগেই বাদ, তাই আবার বাদ দিই না।
2. Warehouse-এর নিজের rule থাকলে সেটা একা হিসাব হয়। বাকি warehouse-গুলো একসাথে product-এর limit-এর সাথে মেলে।
3. পাওনা = মাল পেয়েছি − ফেরত দিয়েছি − টাকা দিয়েছি। এই সংখ্যা save করি না, প্রতিবার হিসাব করি।
4. Payment-এর সময় supplier row lock হয়, তারপর পাওনা হিসাব হয়, তারপর save। বেশি দিলে 409।
5. Return-এ যে GRN-এ মাল এসেছিল, ঠিক সেই cost layer থেকে কমে। WAC উল্টো দিকে হিসাব হয়।

### গুরুত্বপূর্ণ file
- `apps/api/src/modules/procurement/`: `reorder.ts`, `reorder-rules.service.ts`, `payables.service.ts`, `analysis.ts`, `procurement-reports.service.ts`, `costing.service.ts`
- `apps/web/src/app/(app)/procurement/`: `payments`, `returns`, `reorder`, `reports`
- Test: `grn-planner.spec.ts`, `analysis.spec.ts`, `apps/api/test/procurement-extra.e2e-spec.ts`, `apps/web/e2e/procurement-extra.spec.ts`

### Viva questions
1. **দুজন একসাথে payment দিলে বেশি টাকা চলে যাবে?** না। Supplier row lock থাকে। দ্বিতীয় payment অপেক্ষা করে, তারপর নতুন পাওনা দেখে। বেশি হলে 409।
2. **ভুল payment কীভাবে ঠিক করেন?** Edit বা delete করি না। কারণ লিখে void করি, তাই history থাকে।
3. **টাকা কি সত্যি পাঠানো হয়?** না, শুধু record রাখা হয়।
4. **সব টাকা দেওয়ার পর মাল ফেরত দিলে?** পাওনা negative হয়, মানে supplier-এর কাছে আমাদের credit আছে।
5. **Purchase return-এ WAC বদলায়, customer return-এ বদলায় না কেন?** Purchase return মানে কেনাটাই বাতিল। Customer return-এ মাল আগের cost নিয়েই ফেরে, নতুন কেনা হয় না।
6. **Dead stock আর slow-এর পার্থক্য?** Dead = পুরো 90 দিন stock-এ ছিল, একটাও বিক্রি হয়নি। Slow = বিক্রি হয়েছে, কিন্তু 20%-এর কম।
7. **50%, 20%, 90 দিন কোথা থেকে?** এগুলো আমাদের assumption, D92-তে লেখা। কোনো standard বলে দাবি করি না।
8. **Holding cost কীভাবে?** FIFO stock value-র 20% প্রতি বছর, এটাও assumption।
9. **PO-র বেশি মাল এলে?** GRN planner error দেয়, পুরো receipt বাতিল হয়।
10. **Reserved stock দুইবার বাদ যায় না কীভাবে নিশ্চিত?** AVAILABLE আর RESERVED আলাদা balance। Formula শুধু AVAILABLE নেয়।

## Remaining work, Part D: submission folder (সবাই পড়বে)

### কী বানানো হলো
- 01 (market research, BRD, PRD, persona, roadmap), 02 (SRS, FRS, user story, use case), 05 (plan, Gantt, risk, change log), 08 (আসল CSV report), 10 (slide outline, demo script)। 03, 04, 06, 07, 09-এর ফাঁকগুলোও ভরা হয়েছে।
- যা শুধু আমরা জানি, সেখানে `[TEAM TO FILL IN]` লেখা আছে।

### কে কোনটা বলবে
- **Member 1:** 03, 04, 06, 09। **Member 2:** 02, 07। **Member 3:** 01, 05, 08, 10।

### Viva questions
1. **Requirement থেকে test কীভাবে খুঁজে পান?** `02_Requirements/FRS.md`-তে প্রতিটা ID-র পাশে page আর test-এর নাম আছে।
2. **BRD, PRD, SRS, FRS-এর পার্থক্য?** BRD = business কেন চায়। PRD = product-এ কী থাকবে, কোনটা আগে। SRS = পুরো system আর quality। FRS = প্রতিটা function আলাদা করে।
3. **Persona কি আসল মানুষ?** না, assumption। আমরা interview করিনি, সেটা document-এ লেখা আছে।
4. **Market-এর সংখ্যা কোথা থেকে?** Economic Census 2024, UNB আর Financial Express-এর খবর থেকে। 40.19% শুধু পাইকারি আর খুচরা, 41.82%-এ গাড়ি মেরামতও আছে।
5. **Coverage 93% মানে কি bug নেই?** না। Code চলেছে, এটুকুই বোঝায়। তাই race test, rollback test আর browser test-ও আছে।
6. **সবচেয়ে বড় bug কোনটা ছিল?** I-11: procurement organization id নিত request body থেকে, মানে access rule ঠিক করলেই অন্যের data-তে ঢোকার পথ খুলে যেত। এখন শুধু login session থেকে নেয়।
7. **AI কী করেছে, আপনারা কী করেছেন?** `09_AI_Usage`-এ AI-এর কাজ লেখা আছে। নিজের অংশ নিজে লিখবেন, সত্যি যা করেছেন তাই।

## Final part: dashboard date filter আর order-এর tax

### কী বানানো হলো
- **Dashboard-এ Period filter:** Today, Last 7 days, Last 30 days, This month, Custom।
- **Order-এ tax:** Sales order আর purchase order-এ subtotal, tax, total আলাদা দেখায়।
- **Supplier-এর পাওনা এখন tax সহ।** Cost, profit, FIFO, average সব tax ছাড়া।
- **তিনটা bug ঠিক হয়েছে** (BUG-016, 017, 018), আর slide বানানো হয়েছে।

### কীভাবে কাজ করে
1. Period বদলালে browser `GET /dashboard?range=7d` পাঠায়। API organization-এর timezone ধরে শুরু আর শেষের দিন বের করে।
2. শুধু sales, profit আর activity ওই দিনগুলো থেকে গোনা হয়। Stock-এর widget-এ "As of now" লেখা, কারণ stock সব সময় এখনকার।
3. Order save করার সময় server setting থেকে tax rate নেয়। Tax = subtotal × rate, একবার round হয় 2 decimal-এ।
4. Rate আর amount order-এর সাথে save হয়। পরে setting বদলালেও পুরোনো order বদলায় না।
5. Purchase-এ যতটুকু মাল এসেছে, শুধু ততটুকুর দাম আর tax পাওনায় যোগ হয়।

উদাহরণ: 4 pack × ৳150 = ৳600। Tax 15% = ৳90। Total ৳690।

### গুরুত্বপূর্ণ file
- `packages/shared/src/tax.ts`, `packages/shared/src/dashboard-period.ts`: হিসাবের নিয়ম, web আর API দুটোই এটা ব্যবহার করে
- `apps/api/src/core/tax/order-tax.ts`, `apps/api/src/modules/procurement/supplier-account.ts`
- Test: `apps/api/test/tax.e2e-spec.ts`, `apps/web/e2e/tax-dashboard.spec.ts`

### Viva questions
1. **Tax কেন profit-এ নেই?** Customer-এর কাছ থেকে নেওয়া tax আমাদের আয় না, tax office-এর টাকা। তাই ৳16,000 আর ৳16,500 একই থাকে।
2. **Tax rate বদলালে পুরোনো order?** বদলায় না। Rate order-এর ভেতরে save করা আছে।
3. **Browser থেকে কেউ ভুল tax পাঠালে?** Server সেটা নেয় না, নিজে হিসাব করে।
4. **Period বদলালে stock বদলায় না কেন?** Stock মানে এখন কত আছে। পুরোনো দিনের stock দেখাতে আলাদা history table লাগত।
5. **"Last 7 days"-এ আজ আছে?** হ্যাঁ, আজ সহ 7 দিন।
6. **পুরোনো order-এ tax শূন্য কেন?** Tax চালু হওয়ার আগে বানানো। পরে tax বসালে পুরোনো হিসাব বদলে যেত।
7. **এটা কি আসল VAT system?** না। একটা rate, tax-free product নেই, tax return নেই। এটা আমাদের assumption (D95)।
8. **Clean install test কী?** নতুন folder-এ project copy করে শুধু README দেখে চালিয়েছি। তাতে দুইটা bug ধরা পড়েছে, যা নিজের computer-এ আগে বোঝা যায়নি।
