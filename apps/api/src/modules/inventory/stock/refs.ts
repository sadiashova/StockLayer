import { Errors } from '../../../core/errors/app-error.js';
import type { TenantClient, TenantTx } from '../../../core/tenancy/tenant-prisma.service.js';

type Db = TenantClient | TenantTx;

/**
 * Checks ids that came from a request body through the TENANT client, so an id
 * of another organization is simply "not found" (no data is revealed).
 * Child rows are then written with createMany, never a nested create.
 */
export async function requireWarehouse(db: Db, id: string, label = 'Warehouse') {
  const warehouse = await db.warehouse.findUnique({ where: { id } });
  if (!warehouse || !warehouse.isActive) throw Errors.notFound(label);
  return warehouse;
}

/** All products must exist in this organization; returns them by id. */
export async function requireProducts(db: Db, ids: readonly string[], opts: { activeOnly?: boolean } = {}) {
  const unique = [...new Set(ids)];
  const products = await db.product.findMany({ where: { id: { in: unique } } });
  if (products.length !== unique.length) throw Errors.notFound('Product');
  if (opts.activeOnly) {
    const inactive = products.find((p) => p.status !== 'ACTIVE');
    if (inactive) throw Errors.conflict('PRODUCT_INACTIVE', `${inactive.name} (${inactive.sku}) is not active.`);
  }
  return new Map(products.map((p) => [p.id, p]));
}

/** Refuses a list that names the same product twice (one line per product). */
export function assertNoDuplicates(ids: readonly string[], field: string) {
  if (new Set(ids).size !== ids.length) {
    throw Errors.validation({ [field]: 'The same product is listed more than once.' });
  }
}
