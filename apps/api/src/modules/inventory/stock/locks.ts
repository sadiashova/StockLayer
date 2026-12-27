import { Prisma } from '../../../generated/prisma/client.js';
import { Errors } from '../../../core/errors/app-error.js';
import { currentOrganizationId, type TenantTx } from '../../../core/tenancy/tenant-prisma.service.js';

/**
 * ROW LOCKS FOR STOCK WORK (integration rule, see docs/INTEGRATION_CHANGES.md).
 *
 * Every write that changes stock runs in ONE transaction and locks rows in
 * the same order, so two requests can never deadlock or both use the same unit:
 *
 *   1. the document row (sales order, transfer, return, count, purchase order,
 *      or the supplier for payments and purchase returns),
 *   2. the Product rows, sorted by id.
 *
 * Raw SQL is used only here, only for `FOR UPDATE`, and always with the
 * logged-in organization's id (never an id from the request alone).
 */
const LOCKABLE_TABLES = {
  Product: '"Product"',
  SalesOrder: '"SalesOrder"',
  StockTransfer: '"StockTransfer"',
  ProductReturn: '"ProductReturn"',
  StockReconciliation: '"StockReconciliation"',
  PurchaseOrder: '"PurchaseOrder"',
  Supplier: '"Supplier"',
} as const;

export type LockableTable = keyof typeof LOCKABLE_TABLES;

/** Locks the given rows of the logged-in organization (sorted by id). Returns how many were found. */
export async function lockRows(tx: TenantTx, table: LockableTable, ids: readonly string[]): Promise<number> {
  const organizationId = currentOrganizationId();
  const unique = [...new Set(ids)].sort();
  if (unique.length === 0) return 0;
  const rows = await tx.$queryRaw<{ id: string }[]>(
    Prisma.sql`SELECT id FROM ${Prisma.raw(LOCKABLE_TABLES[table])}
               WHERE "organizationId" = ${organizationId} AND id IN (${Prisma.join(unique)})
               ORDER BY id FOR UPDATE`,
  );
  return rows.length;
}

/** Locks one document row; 404 when it does not exist in this organization. */
export async function lockDocument(tx: TenantTx, table: LockableTable, id: string, label: string): Promise<void> {
  const found = await lockRows(tx, table, [id]);
  if (found !== 1) throw Errors.notFound(label);
}

/** Locks the product rows (always after the document row). */
export async function lockProducts(tx: TenantTx, productIds: readonly string[]): Promise<void> {
  await lockRows(tx, 'Product', productIds);
}

/**
 * Next document number like "SO-2026-00042", safe when two requests run at once:
 * a transaction-level advisory lock per organization and prefix makes the
 * second request wait until the first one has committed its number.
 */
export async function nextDocumentNumber(
  tx: TenantTx,
  prefix: string,
  latest: (startsWith: string) => Promise<string | null | undefined>,
): Promise<string> {
  const organizationId = currentOrganizationId();
  await tx.$queryRaw(Prisma.sql`SELECT pg_advisory_xact_lock(hashtext(${`${organizationId}:${prefix}`}))::text AS locked`);
  const start = `${prefix}-${new Date().getFullYear()}-`;
  const last = await latest(start);
  const lastSeq = last ? Number.parseInt(last.slice(start.length), 10) : 0;
  const next = Number.isFinite(lastSeq) ? lastSeq + 1 : 1;
  return `${start}${String(next).padStart(5, '0')}`;
}

/** Rounds a quantity or amount to the 4 decimals the database keeps. */
export function round4(n: number): number {
  return Math.round(n * 10_000) / 10_000;
}
