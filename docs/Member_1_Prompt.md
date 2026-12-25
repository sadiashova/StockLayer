# StockLayer: Member 1 build prompt

> Saved from the original chat prompt so later sessions can read it. The project was renamed
> from "StockPilot 360" (the brief's name) to **StockLayer** (the team's product name).
> The "stop and wait" rules below were later replaced by the one-run instructions
> (Phases 1 to 8 without waiting); every other rule still applies.

I am **Member 1: SaaS platform, security and shared UI** of a three-member university group project.

## Read these files first

1. `docs/Group_Project_Assessment.pdf`: the official brief. If anything conflicts, this file wins.
2. `docs/Task_Distribution.pdf`: who builds what.

## How to work with me

- Explain in very easy words, in Bangla and English mixed. Keep technical terms in English. Write code, comments and documents in English.
- Work in phases. After each phase: run it, run the tests, show the real output, and explain how to check it in the browser.
- After each phase, give 5 viva questions with short answers.
- If something is unclear or missing from the brief, ask. Do not invent requirements.
- Never claim something works unless you ran it. Never write fake test results, screenshots or coverage numbers.
- Suggest a clear Git commit message after each phase. Never commit `.env`, passwords or keys.

## Scope

Build only Member 1's work. Do not build these, because teammates own them:

- **Member 2:** products, warehouses, stock, transfers, sales orders, returns.
- **Member 3:** suppliers, purchase orders, GRN, FIFO/WAC, reorder, profit reports.

Create a clean place for their modules and the shared functions they need.

## Tech stack

- One Git repository with `apps/web` (frontend) and `apps/api` (backend)
- TypeScript everywhere
- Frontend: Next.js, Tailwind CSS, Recharts
- Backend: NestJS, with Swagger for API documentation
- Database: PostgreSQL with Prisma
- Tests: Jest for backend unit and integration tests (Vitest used instead, see DECISIONS.md), Playwright for browser tests

## Security rules that must never be broken

1. Take the organization ID only from the verified login session. Never trust one sent in a URL, body or header.
2. Every tenant-owned table has `organizationId`, and every query on it is filtered by that ID in one shared data-access layer, not by memory in each endpoint.
3. If Tenant A requests Tenant B's record, deny it and do not reveal that the record exists.
4. Check permissions in the backend on every protected endpoint. Hiding a button in the frontend is not security.
5. Deny by default: an endpoint with no permission rule must not be open by accident.
6. Hash passwords with Argon2 or bcrypt. Keep the session in an httpOnly cookie, with CSRF protection.
7. A failed login shows the same general message whether the email or the password was wrong. Limit repeated attempts.
8. Check user status and organization status on every request, so suspension works immediately.
9. Only a Super Admin can work across organizations, only through separate admin endpoints, and those actions are audited.
10. Nobody can give a role with more power than their own, and an organization must always keep at least one Owner.

## Phases

### Phase 0: Plan and setup
Summary, questions, folder structure, tables, endpoints; repository, database connection, `.env.example`, lint and test commands.

### Phase 1: Database and seed data
- Tables for organizations, organization settings, users, roles, permissions, plans, subscriptions, sessions, audit logs and approval requests.
- Seed: two demo organizations, the nine roles suggested in the brief, demo users and plans.

### Phase 2: Onboarding and login
- Onboarding wizard: organization name, owner, business type, currency, timezone, date format, tax settings, default units.
- Register, login, logout, session handling.
- A duplicate organization email is rejected with a helpful message.

### Phase 3: Tenant isolation and RBAC
- Tenant context, scoped data access, permission guard and role-permission matrix.
- User management: invite or create a user, change role, activate or deactivate.
- Tests where Tenant A tries to read, list, update and delete Tenant B's data. All must fail.

### Phase 4: Audit log and plan limits
- One shared audit function that records who, what, when, which organization, and success or failure. A failed action must still be logged when its transaction rolls back.
- Plan comparison page, and limits on users, warehouses and products. Two requests at the same time must not pass the limit together.
- When a limit is reached, block the action and explain how to upgrade.

### Phase 5: Shared UI and dashboard
- Design tokens, light and dark themes with a saved preference, and navigation that matches the user's role.
- Reusable button, form field, confirmation dialog, toast, and data table with search, filter, sorting and pagination.
- Loading skeleton, empty state, error state and confirmation state.
- Responsive on mobile, tablet and desktop, and usable by keyboard.
- Dashboard shell with places for Member 2 and Member 3 widgets. Clearly label any sample data.

**The MVP for Member 1 is complete here.**

### Phase 6: Remaining features
- Approval service: request, approve or deny, with history. A user cannot approve their own request.
- Subscription: trial, expiry reminder, paid, upgrade and downgrade with effective dates. No real payment.
- Organization suspend and reactivate.
- Password reset and email verification. In development, print the link in the console instead of sending email.
- Account status, failed-login monitoring and user activity history.
- Super Admin dashboard, user activity report and subscription usage report.
- Branding, custom roles, widget customization and CSV/PDF export: implementation plan only unless there is time.

### Phase 7: Testing
- White box tests: tenant middleware, RBAC middleware, subscription service, audit service.
- Black box tests: BB-01, BB-02, BB-03, BB-04, BB-09, BB-13, BB-14, BB-15 from the brief.
- Coverage targets: 80% statements, 70% branches, 90% for security logic. State the exact command.
- Save real results in `07_Testing_QA`. List any bugs found with ID, steps, severity and status.

### Phase 8: Documents and deployment
- `03_UI_UX`: design system, sitemap and wireframes.
- `04_Architecture`: system diagram, ER diagram, API docs, authentication flow, permission matrix, tenant isolation strategy, and error-handling, logging, backup and recovery approach.
- `06_Application`: README with setup steps, environment variables, demo accounts, known limitations, and what is built versus only planned.
- `09_AI_Usage`: tool used, main prompts and what was generated. "Human verification" column left empty.
- Deployment guide; the user creates accounts and enters secrets.

## For my teammates

`docs/FOR_TEAMMATES.md`, with a copy-paste example for each: protect an endpoint with login and a permission; run an organization-scoped query; write an audit log; check a plan limit; use the shared table, form, dialog and states; where to add their module, tables and dashboard widget; the approval service.
