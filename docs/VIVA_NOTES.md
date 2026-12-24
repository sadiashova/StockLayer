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
