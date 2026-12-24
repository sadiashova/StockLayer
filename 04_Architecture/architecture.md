# System architecture

## 1. Overview

StockLayer is a multi-tenant SaaS: many organizations share one application and one PostgreSQL database
(shared schema). Every tenant row carries `organizationId`, and one shared data-access layer adds the filter to
every query.

```mermaid
flowchart LR
  B["Browser<br/>(React, Next.js pages)"] -- "HTTPS, same origin<br/>/ and /api/*" --> P["Reverse proxy<br/>(Caddy, production)"]
  P --> W["Web: Next.js 16<br/>pages + /api/* rewrite"]
  W -- "/api/v1/* (private network)" --> A["API: NestJS 12<br/>guards, services"]
  A -- "Prisma 7 + pg adapter" --> D[("PostgreSQL<br/>stocklayer")]
  A -. "console (dev mailer)" .-> M["Email links<br/>printed to API log"]
```

- The browser only talks to the web origin. Next.js forwards `/api/*` to the API, so the session cookie is a
  same-origin, `httpOnly`, `SameSite=Lax` cookie (no CORS needed).
- The API is the only component that touches the database.
- In development: web on `localhost:3000`, API on `localhost:4000`, PostgreSQL local.

## 2. Repository layout (npm workspaces monorepo)

| Path | What | Owner |
|---|---|---|
| `apps/api` | NestJS API, Prisma schema and migrations, unit + e2e tests | all; platform core = Member 1 |
| `apps/api/src/core` | Cross-cutting: auth/session, guards, tenancy, audit, limits, errors, config, mail | Member 1 |
| `apps/api/src/modules/platform` | Auth, organization, users, roles, subscription, audit, dashboard, admin, account, approvals, reports | Member 1 |
| `apps/api/src/modules/inventory`, `…/procurement` | Business modules | Members 2 and 3 |
| `apps/web` | Next.js app: `(auth)`, `(app)`, `(admin)` route groups, shared UI components, Playwright tests | all; shell + UI kit = Member 1 |
| `packages/shared` | Permission keys, role templates, plans, Zod schemas and API types used by both apps | all |

## 3. API layers and request lifecycle

```mermaid
sequenceDiagram
  participant C as Client
  participant MW as RequestContext middleware
  participant G as Guards (Csrf → Auth → Access → ReadOnly)
  participant H as Controller + Zod validation
  participant S as Service
  participant T as Tenant data layer (Prisma extension)
  participant DB as PostgreSQL
  C->>MW: HTTP request (cookie, x-csrf-token)
  MW->>MW: request id, IP, user agent → AsyncLocalStorage
  MW->>G: next()
  G->>G: CSRF check for writes; load session (hash lookup);<br/>check user + organization status; subscription lifecycle;<br/>permission check (deny by default); read-only check
  G->>H: allowed
  H->>S: validated input
  S->>T: tenant.db.model.findMany(...)
  T->>DB: query + organizationId from the session
  DB-->>S: rows of this tenant only
  S-->>C: JSON (or { error, requestId })
```

- **RequestContext** (`core/context`): AsyncLocalStorage store with request id, IP and, after AuthGuard, the
  verified `AuthContext` (user, organization, role, permissions, subscription). Services read the tenant from here,
  never from the request body or URL.
- **Guards** (`core/auth/guards.ts`), registered globally in this order:
  `CsrfGuard` → `AuthGuard` → `AccessGuard` → `ReadOnlyGuard`.
- **Validation**: Zod schemas from `packages/shared` through `ZodValidationPipe` (body and query), field-level messages; ids through `IdParam()` (a malformed id is 404).
- **Services** use `TenantPrismaService.db` for tenant data. `PrismaService` (unscoped) is used only by
  platform internals: sessions, login, Super Admin `/admin` endpoints and the audit writer.
- **Errors**: one global filter turns everything into `{ error: { code, message, fields? }, requestId }`.

## 4. Key design decisions

| Decision | Reason | Ref |
|---|---|---|
| Shared database, shared schema, `organizationId` on every tenant row | Simple to run and migrate for a student project; isolation enforced in one tested layer | D7, D25–D29 |
| Server-side sessions (random token, SHA-256 hash stored) in an httpOnly cookie | Can be revoked at once (logout, deactivation, suspension, password reset) | D12, D17 |
| Double-submit CSRF token | Cookie auth needs CSRF protection for writes | D18 |
| Deny-by-default access decorators on every route | A forgotten decorator fails closed | security rule 5 (`AccessGuard`) |
| Row lock on the organization for plan limits and owner checks | Correct under concurrency without counters | D33, D39 |
| Audit writes outside business transactions | Failures are kept after rollback; no pool exhaustion | D42 |
| Subscription lifecycle applied lazily per request | No scheduler to deploy | D51 |
| Approval executor registry | One reviewed, race-safe workflow for every module | D54–D56 |

All decisions: `docs/DECISIONS.md`.

## 5. Technology

Node.js 26 (package engines: ^22.22.3 or ≥ 24.15), TypeScript, NestJS 12, Prisma 7 with `@prisma/adapter-pg`, PostgreSQL,
Zod 4, Argon2id (`@node-rs/argon2`), Next.js 16 / React 19 / Tailwind CSS v4, Recharts, Vitest 5, Supertest,
Playwright 1.66, Swagger (`/api/docs`).
