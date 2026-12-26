import { toBaseQuantity } from '@stocklayer/shared';
import { z } from 'zod';
import { Errors } from '../../../core/errors/app-error.js';
import type { TenantClient, TenantTx } from '../../../core/tenancy/tenant-prisma.service.js';

/** Optional unit of a typed quantity; empty = the product's base unit. */
export const unitName = z.string().trim().min(1).max(20).optional();

const MAX_QUANTITY = 10_000_000;

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/**
 * Converts typed quantities ("2 carton") to base units ("48 pcs"), in the same order.
 * Everything after this call works in base units only; prices and costs are always per base unit.
 */
export async function toBaseQuantities(
  db: TenantClient | TenantTx,
  lines: readonly { productId: string; quantity: number; unit?: string }[],
  field: string,
): Promise<number[]> {
  const ids = [...new Set(lines.filter((l) => l.unit).map((l) => l.productId))];
  const products = ids.length
    ? await db.product.findMany({ where: { id: { in: ids } }, select: { id: true, name: true, unitLabel: true, units: { select: { name: true, factor: true } } } })
    : [];
  const byId = new Map(products.map((p) => [p.id, p]));
  return lines.map((line) => {
    let factor = 1;
    if (line.unit) {
      const unit = line.unit;
      const product = byId.get(line.productId);
      if (!product) throw Errors.notFound('Product');
      if (!same(unit, product.unitLabel)) {
        const rule = product.units.find((u) => same(u.name, unit));
        if (!rule) throw Errors.validation({ [field]: `${product.name} has no unit "${unit}".` });
        factor = Number(rule.factor);
      }
    }
    const base = toBaseQuantity(line.quantity, factor);
    if (Math.abs(base) > MAX_QUANTITY) throw Errors.validation({ [field]: `Quantity is too large (at most ${MAX_QUANTITY.toLocaleString('en-US')}).` });
    if (line.quantity !== 0 && base === 0) throw Errors.validation({ [field]: 'Quantity is too small (at most 4 decimals).' });
    return base;
  });
}
