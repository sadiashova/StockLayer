import type { TenantTx } from '../../../core/tenancy/tenant-prisma.service.js';

/** First three Latin letters or digits in capitals; `fallback` when there are none (e.g. a Bangla name). */
export function skuPart(text: string | null | undefined, fallback: string): string {
  const clean = (text ?? '').normalize('NFKD').toUpperCase().replace(/[^A-Z0-9]/g, '');
  return clean.slice(0, 3) || fallback;
}

/** "GRO-MIN-": category + product name. */
export function skuPrefix(name: string, categoryName?: string | null): string {
  return `${skuPart(categoryName, 'GEN')}-${skuPart(name, 'ITM')}-`;
}

/** The number after the highest one in use; SKUs typed by hand with other endings are ignored. */
export function nextSku(prefix: string, existing: readonly string[]): string {
  let highest = 0;
  for (const sku of existing) {
    const tail = sku.startsWith(prefix) ? sku.slice(prefix.length) : '';
    if (/^\d{1,9}$/.test(tail)) highest = Math.max(highest, Number(tail));
  }
  return `${prefix}${String(highest + 1).padStart(4, '0')}`;
}

/**
 * Next free SKU like "GRO-MIN-0001" (decision D86). Call it only inside
 * limits.createWithinLimit(): that transaction holds the organization row lock, so a
 * second create waits and then sees this SKU. The unique index is the last safety net.
 */
export async function generateSku(tx: TenantTx, name: string, categoryName?: string | null): Promise<string> {
  const prefix = skuPrefix(name, categoryName);
  const used = await tx.product.findMany({ where: { sku: { startsWith: prefix } }, select: { sku: true } });
  return nextSku(prefix, used.map((p) => p.sku));
}
