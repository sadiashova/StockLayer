# StockLayer platform guide for Member 2 and Member 3

This guide is for **Member 2** (products, warehouses, stock, transfers, sales orders, returns) and
**Member 3** (suppliers, purchase orders, GRN, FIFO/WAC, reorder, profit reports).
Member 1 has already built login, organizations, tenant isolation, permissions, the audit log, plan limits and
the shared UI. Every example below can be copied. File paths are from the repository root.

> The golden rules: get the organization **only** from the session, never from the request; read and write tenant
> data **only** through `TenantPrismaService`; put a permission decorator on **every** endpoint.

---

## 1. Where your code goes

| What | Member 2 | Member 3 |
|---|---|---|
| Prisma models | `apps/api/prisma/schema/inventory.prisma` | `apps/api/prisma/schema/procurement.prisma` |
| NestJS module | `apps/api/src/modules/inventory/` | `apps/api/src/modules/procurement/` |
| Register the module | add it to `imports` in `apps/api/src/app.module.ts` | same |
| Shared input schemas / types | `packages/shared/src/inventory.ts` (export it from `index.ts`) | `packages/shared/src/procurement.ts` |
| Web pages | `apps/web/src/app/(app)/inventory/...` | `apps/web/src/app/(app)/procurement/...` |
| Dashboard widget | `apps/web/src/components/dashboard/widgets.tsx` (slot `inventory`) | same file (slot `procurement`) |
| API tests | `apps/api/test/inventory.e2e-spec.ts` | `apps/api/test/procurement.e2e-spec.ts` |

The menu items **Inventory** and **Procurement & finance** already exist in `apps/web/src/components/app-shell.tsx`.

After changing `.prisma` files:

```bash
npm run db:migrate -- --name add_products      # creates and applies a migration on the dev database
npm run build:shared                            # after changing packages/shared
npm run typecheck && npm run lint && npm test && npm run test:e2e
```

---

## 2. A tenant-owned table

Every table that belongs to an organization **must** have `organizationId`, and the model must be registered.

```prisma
// apps/api/prisma/schema/inventory.prisma
model Product {
  id             String   @id @default(uuid())
  organizationId String
  sku            String
  name           String
  createdAt      DateTime @default(now())

  organization Organization @relation(fields: [organizationId], references: [id], onDelete: Cascade)

  @@unique([organizationId, sku])   // unique per organization, not globally
  @@index([organizationId])
}
```

Add the back-relation in `platform.prisma` → `model Organization { ... products Product[] }`.

Then register the model in `apps/api/src/core/tenancy/tenant-models.ts`:

```ts
export const TENANT_MODELS: ReadonlySet<string> = new Set([
  // ...
  // Member 2: add inventory models here
  'Product',
  'Warehouse',
]);
```

If you forget, the unit test `tenant-models.spec.ts` fails, and any query on the model throws
`Product is not registered as a tenant model`.

---

## 3. A scoped query (read and write tenant data)

```ts
import { Injectable } from '@nestjs/common';
import { Errors } from '../../core/errors/app-error.js';
import { TenantPrismaService } from '../../core/tenancy/tenant-prisma.service.js';

@Injectable()
export class ProductsService {
  constructor(private readonly tenant: TenantPrismaService) {}

  list() {
    // organizationId = <logged-in organization> is added automatically
    return this.tenant.db.product.findMany({ orderBy: { name: 'asc' } });
  }

  async get(id: string) {
    const product = await this.tenant.db.product.findUnique({ where: { id } });
    if (!product) throw Errors.notFound('Product');   // another tenant's id is also "not found" (404)
    return product;
  }

  rename(id: string, name: string) {
    // a foreign id throws Prisma P2025, which the error filter turns into 404
    return this.tenant.db.product.update({ where: { id }, data: { name } });
  }
}
```

What the tenant client does for you:

- `where` always gets `organizationId = <session organization>`.
- `create` always sets `organizationId` (anything the client sent is overwritten).
- `update` can never change `organizationId`.
- Transactions are scoped too: `this.tenant.db.$transaction(async (tx) => { tx.product... })`.

Things to avoid:

- **Never inject `PrismaService`** in feature code. It is not scoped; only platform internals use it.
- **Never use a nested `connect`** with an id from the request (e.g. `warehouse: { connect: { id } }`).
  Load the related record through `this.tenant.db` first, then set the scalar `warehouseId`:
  ```ts
  const wh = await this.tenant.db.warehouse.findUnique({ where: { id: input.warehouseId } });
  if (!wh) throw Errors.validation({ warehouseId: 'Choose a warehouse from the list.' });
  await this.tenant.db.stockMovement.create({ data: { warehouseId: wh.id, productId: p.id, qty } });
  ```
- **Raw SQL** (`$queryRaw`) is not scoped. Use it only when necessary (e.g. `SELECT ... FOR UPDATE`) and always
  add `"organizationId" = ${RequestContext.auth()!.organizationId}` yourself.

---

## 4. Protecting an endpoint

Every route needs exactly one access decorator, or it is refused with 403 ("deny by default").

```ts
import { Body, Controller, Get, Param, Post } from '@nestjs/common';
import { createProductSchema, type CreateProductInput } from '@stocklayer/shared';
import { CurrentAuth, RequirePermissions } from '../../core/auth/access.decorators.js';
import type { AuthContext } from '../../core/context/request-context.js';
import { IdParam } from '../../core/validation/id-param.pipe.js';
import { ZodValidationPipe } from '../../core/validation/zod-validation.pipe.js';

@Controller('products')
export class ProductsController {
  constructor(private readonly products: ProductsService) {}

  @Get()
  @RequirePermissions('inventory.read')
  list() {
    return this.products.list();
  }

  @Get(':id')
  @RequirePermissions('inventory.read')
  get(@Param('id', IdParam()) id: string) {          // malformed id → 404
    return this.products.get(id);
  }

  @Post()
  @RequirePermissions('inventory.manage')
  create(@CurrentAuth() auth: AuthContext, @Body(new ZodValidationPipe(createProductSchema)) body: CreateProductInput) {
    return this.products.create(body);
  }
}
```

- Permission keys are in `packages/shared/src/permissions.ts` (`inventory.read`, `inventory.manage`,
  `warehouses.manage`, `transfers.approve`, `stock.adjust`, `sales.read`, `sales.manage`, `procurement.read`,
  `procurement.manage`, `finance.read`, `finance.manage`). Which role has which key: `packages/shared/src/roles.ts`.
  To add a key, add it there, run `npm run build:shared` and `npm run db:seed` (the seed syncs the catalogue).
- Other decorators: `@Public()` (no login), `@Authenticated()` (any logged-in user), `@SuperAdminOnly()`.
- Write requests are refused automatically when the trial has ended (read-only mode). Add `@AllowWhenReadOnly()`
  only for actions that must still work then (none of yours should need it).
- Input: always validate with a Zod schema from `packages/shared` via `ZodValidationPipe`. Unknown fields are dropped.
- Errors: throw `Errors.notFound('Product')`, `Errors.validation({ sku: 'Already used.' })`,
  `Errors.conflict('SKU_TAKEN', 'This SKU is already used.')`, `Errors.forbidden()` from
  `apps/api/src/core/errors/app-error.ts`. The response shape is always `{ error: { code, message, fields } }`.

---

## 5. Writing an audit log

Critical actions (stock adjustment, transfer approval, PO approval, price change, deletion) must be audited,
including failures.

```ts
import { AuditService } from '../../core/audit/audit.service.js';

constructor(private readonly audit: AuditService, private readonly tenant: TenantPrismaService) {}

adjustStock(id: string, qty: number, reason: string) {
  // Writes SUCCESS, or FAILURE with the error code, then re-throws the error.
  return this.audit.track(
    { action: 'stock.adjust', entityType: 'Product', entityId: id, metadata: { qty, reason } },
    () => this.tenant.db.$transaction(async (tx) => {
      // ... your writes ...
    }),
  );
}

// A single event without wrapping work:
await this.audit.log({ action: 'product.price.change', entityType: 'Product', entityId: id, metadata: { from, to } });
```

- Organization, user, IP and request id are filled in automatically from the session.
- Put `audit.track` **around** the transaction, never call `audit.log` **inside** a transaction: the audit row is
  written on its own connection, so it survives a rollback (that is how failed actions stay logged).
- Action names: `area.object.verb`, lower case (`transfer.approve`, `po.receive`).
- The audit page `/audit` shows your entries automatically; add your area to `ACTION_GROUPS` in
  `apps/web/src/app/(app)/audit/page.tsx` so users can filter by it.

---

## 6. Plan-limit check (warehouses and products)

The plans limit users, warehouses and products. Member 1 counts users; **Member 2 must register the counters**
for warehouses and products, and create them through the limit check.

```ts
import { Injectable, OnModuleInit } from '@nestjs/common';
import { PlanLimitService } from '../../core/limits/plan-limit.service.js';

@Injectable()
export class WarehousesService implements OnModuleInit {
  constructor(private readonly limits: PlanLimitService, private readonly audit: AuditService) {}

  onModuleInit() {
    // once at start-up: how to count the current usage (tx is tenant-scoped)
    this.limits.registerCounter('warehouses', (tx) => tx.warehouse.count({ where: { archivedAt: null } }));
  }

  create(input: CreateWarehouseInput) {
    return this.audit.track({ action: 'warehouse.create', entityType: 'Warehouse' }, () =>
      // locks the organization row, counts, refuses with 403 PLAN_LIMIT_REACHED when full,
      // otherwise runs your create in the same transaction (safe with parallel requests)
      this.limits.createWithinLimit('warehouses', (tx) => tx.warehouse.create({ data: input })),
    );
  }

  importProducts(rows: CreateProductInput[]) {
    // a batch: pass the amount
    return this.limits.createWithinLimit('products', (tx) => tx.product.createMany({ data: rows }), rows.length);
  }
}
```

- When you already run a tenant transaction, call `await this.limits.assertWithinLimit(tx, 'products')` inside it
  before the insert.
- After a downgrade below the usage, existing data is kept but new creates are refused with a clear message.
- Until you register the counters, the subscription page shows "Counted once the inventory module is installed".
- Test idea: `apps/api/test/limits-audit.e2e-spec.ts` shows a parallel test (10 requests, only the free places succeed).

---

## 7. Shared UI components

All in `apps/web/src/components/ui/`. Colours come from design tokens (`bg-surface`, `text-muted`,
`bg-primary`, `text-danger`, ...), so light and dark mode work automatically. Do not hard-code colours.

```tsx
"use client";
import { useState } from "react";
import type { Paginated } from "@stocklayer/shared";
import { Button } from "@/components/ui/button";
import { Badge, Card, PageHeader } from "@/components/ui/card";
import { DataTable, SearchBox, type Column } from "@/components/ui/data-table";
import { ConfirmDialog } from "@/components/ui/dialog";
import { useToast } from "@/components/ui/toast";
import { api, ApiError } from "@/lib/api";
import { useSession } from "@/lib/session";
import { useApi, useDebounced } from "@/lib/use-api";

interface ProductRow { id: string; sku: string; name: string; onHand: number }

export default function ProductsPage() {
  const { can } = useSession();                       // UI only; the API checks again
  const toast = useToast();
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const [sort, setSort] = useState("name");
  const [dir, setDir] = useState<"asc" | "desc">("asc");
  const search = useDebounced(q);
  const list = useApi<Paginated<ProductRow>>("/products", { q: search, page, pageSize: 20, sort, dir });
  const [toDelete, setToDelete] = useState<ProductRow | null>(null);

  const columns: Column<ProductRow>[] = [
    { key: "sku", header: "SKU", sortable: true, render: (p) => p.sku },
    { key: "name", header: "Name", sortable: true, render: (p) => p.name },
    { key: "onHand", header: "On hand", render: (p) => <Badge tone={p.onHand > 0 ? "success" : "danger"}>{p.onHand}</Badge> },
  ];

  return (
    <>
      <PageHeader title="Products" actions={can("inventory.manage") && <Button>Add product</Button>} />
      <Card>
        <DataTable
          caption="Products" columns={columns} rows={list.data?.items} rowKey={(p) => p.id}
          total={list.data?.total} page={page} pageSize={20} onPageChange={setPage}
          sort={sort} dir={dir} onSortChange={(s, d) => { setSort(s); setDir(d); setPage(1); }}
          loading={list.loading} error={list.error} onRetry={list.reload}
          emptyTitle="No products yet" emptyMessage="Add your first product to start tracking stock."
          toolbar={<SearchBox value={q} onChange={(v) => { setQ(v); setPage(1); }} label="Search products" />}
        />
      </Card>
      <ConfirmDialog
        open={toDelete !== null} title={`Delete ${toDelete?.name}?`} message="This cannot be undone."
        confirmLabel="Delete product" onCancel={() => setToDelete(null)}
        onConfirm={async () => {
          try { await api(`/products/${toDelete!.id}`, { method: "DELETE" }); toast("Product deleted."); list.reload(); }
          catch (e) { toast(e instanceof ApiError ? e.message : "Could not delete.", "danger"); }
          setToDelete(null);
        }}
      />
    </>
  );
}
```

Other components:

| Component | File | Use |
|---|---|---|
| `TextField`, `SelectField`, `CheckboxField` | `form.tsx` | label + hint + error message linked for screen readers |
| `Dialog` | `dialog.tsx` | forms in a modal (Escape closes, focus stays inside) |
| `ConfirmDialog` | `dialog.tsx` | risky actions; the button says the action ("Delete product") |
| `EmptyState`, `ErrorState`, `LoadingState` | `states.tsx` | built into DataTable; use them on other pages too |
| `Alert` | `alert.tsx` | info / success / warning / danger messages |
| `Card`, `CardHeader`, `PageHeader`, `Badge` | `card.tsx` | layout |
| `useToast()` | `toast.tsx` | short success/error messages |
| `api()` | `lib/api.ts` | calls the API with cookies and CSRF; throws `ApiError` with `message` and `fields` |
| `useApi()`, `useDebounced()` | `lib/use-api.ts` | load data with cancel + reload |
| `formatDateTime`, `formatDate`, `formatBdt` | `lib/format.ts` | consistent dates and ৳ amounts |

Forms: show `err.fields[...]` under each field and `err.message` in an `Alert` (see
`apps/web/src/app/(app)/users/page.tsx`, `AddUserDialog`).

List endpoints: accept `q, page, pageSize, sort, dir` with `listQuerySchema([...sortable fields])` from
`packages/shared/src/management.ts` and return `Paginated<T>` (`{ items, total, page, pageSize }`).

---

## 8. Dashboard widget slots

The dashboard (`apps/web/src/app/(app)/dashboard/page.tsx`) shows platform tiles (team, seats, plan, approvals),
a getting-started list and recent activity, then **every widget from the registry the user has permission for**.
The registry is `apps/web/src/components/dashboard/widgets.tsx`. It now holds SAMPLE widgets (dashed border and a
"Sample data" badge). Replace yours with real data and set `sample: false`:

```tsx
// apps/web/src/components/dashboard/widgets.tsx
{
  id: "low-stock",
  title: "Low stock items",
  slot: "inventory",
  owner: "Member 2",
  permission: "inventory.read",      // hidden from users without it
  sample: false,                       // real data now
  render: () => <LowStockWidget />,    // your component
},

// your component (e.g. apps/web/src/components/dashboard/low-stock-widget.tsx)
function LowStockWidget() {
  const { data, error, reload } = useApi<LowStockItem[]>("/inventory/low-stock");
  if (error) return <ErrorState message={error} onRetry={reload} />;
  if (!data) return <LoadingState rows={3} />;
  if (data.length === 0) return <EmptyState title="No low stock" message="All products are above their reorder level." />;
  return <ul>{data.map((p) => <li key={p.id}>{p.name}: {p.onHand}</li>)}</ul>;
}
```

- Charts: use `SimpleBarChart` from `components/dashboard/sample-bar-chart.tsx` (one series, theme colours, tooltip,
  "View as table" toggle). For several series, add a legend and keep colours in a fixed order; never two y-axes.
- The "Getting started" steps for warehouse and product turn green automatically once you register the
  `warehouses` and `products` counters (section 6).
- Your menu pages `/inventory` and `/procurement` are placeholders (`components/module-placeholder.tsx`): replace
  the `page.tsx` with your own.

---

## 9. Approvals (a second person must approve)

Use the shared approval workflow for actions that need a second person (large stock adjustment, transfer
approval, PO approval). The requester can **never** approve their own request; deciding is race-safe; the
action runs with the **approver's** permissions. Requests and decisions are audited automatically, and they
appear on the Approvals page and in the dashboard's "Pending approvals" tile.

```ts
// apps/api/src/modules/inventory/transfers.service.ts
import { Injectable, OnModuleInit } from '@nestjs/common';
import { z } from 'zod';
import { ApprovalsService } from '../platform/approvals/approvals.service.js';
import { Errors } from '../../core/errors/app-error.js';

@Injectable()
export class TransfersService implements OnModuleInit {
  constructor(private readonly approvals: ApprovalsService, private readonly tenant: TenantPrismaService) {}

  onModuleInit() {
    this.approvals.registerExecutor({
      type: 'transfer.approve',
      label: 'Approve a stock transfer',
      decidePermission: 'transfers.approve',            // besides approvals.decide
      schema: z.object({ transferId: z.uuid() }),
      validate: async (p) => {                           // at request time, tenant-scoped
        const t = await this.tenant.db.transfer.findUnique({ where: { id: p.transferId } });
        if (!t) throw Errors.validation({ 'payload.transferId': 'Choose a transfer from the list.' });
      },
      describe: async (p) => {
        const t = await this.tenant.db.transfer.findUnique({ where: { id: p.transferId } });
        return t ? `Transfer ${t.reference} (${t.quantity} units)` : 'A removed transfer';
      },
      execute: async (p, approver) => {                  // runs only after another person approved
        await this.completeTransfer(p.transferId, approver);
      },
    });
  }
}
```

Import `PlatformModule` in your module to inject `ApprovalsService` (it is exported).
To create a request from your own screen, call `POST /api/v1/approvals` with
`{ type: 'transfer.approve', payload: { transferId }, reason }`, or send users to `/approvals`.
If `execute` throws (e.g. stock changed meanwhile), the request goes back to PENDING with the reason shown.

## 10. Testing your module

- API e2e tests run against `stocklayer_test` only (`npm run test:e2e`). Use the helpers in `apps/api/test/support/`:
  `createTestApp()`, `TestClient` (keeps cookies and sends CSRF), `resetDatabase()`, and `seedDemo()`.
- **Always add a cross-tenant test** like `apps/api/test/tenancy.e2e-spec.ts`: log in as Dhaka Traders and try to
  read, list, update and delete a Chattogram record; every call must return 404 and change nothing.
- Demo accounts (password `Demo@StockLayer1`): `owner@`, `admin@`, `inventory@`, `warehouse@`, `procurement@`,
  `sales@`, `finance@`, `auditor@dhakatraders.test`; `owner@ctgwholesale.test` (trial ending);
  `owner@rajshahimart.test` (Starter plan, full); `superadmin@stocklayer.test`.
