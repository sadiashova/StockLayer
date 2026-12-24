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
