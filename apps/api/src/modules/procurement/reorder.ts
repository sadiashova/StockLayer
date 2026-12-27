import type { TenantClient } from '../../core/tenancy/tenant-prisma.service.js';
import { round4 } from '../inventory/stock/locks.js';

/** Stock of one product compared with one limit: a warehouse rule, or the product's own limits. */
export interface ReorderLevel {
  productId: string;
  sku: string;
  name: string;
  unitLabel: string;
  avgCostPerUnit: number;
  /** null = the product's own limits, for all warehouses without a rule. */
  warehouseId: string | null;
  warehouseName: string;
  source: 'WAREHOUSE_RULE' | 'PRODUCT_LIMIT';
  minStock: number;
  maxStock: number;
  /** Free to sell; reserved units are already left out (never subtract them again). */
  available: number;
  reserved: number;
  /** Sent from another warehouse and not received yet. */
  inTransit: number;
  /** Ordered from suppliers and not received yet. */
  pendingPoQty: number;
}

/**
 * Every active product with a minimum above 0 (decision D91):
 * - a warehouse with a ReorderRule is compared alone with that rule;
 * - the warehouses without a rule are taken together and compared with the product's own limits.
 *   When some warehouses have a rule, this second row appears only if one of the others ever held the product.
 */
export async function loadReorderLevels(db: TenantClient): Promise<ReorderLevel[]> {
  const [products, warehouses, openLines, transit] = await Promise.all([
    db.product.findMany({
      where: { status: 'ACTIVE' },
      select: {
        id: true, sku: true, name: true, unitLabel: true, avgCostPerUnit: true, minStockLevel: true, maxStockLevel: true,
        reorderRules: { select: { warehouseId: true, minStock: true, maxStock: true } },
        stockBalances: { where: { quality: { in: ['AVAILABLE', 'RESERVED'] } }, select: { warehouseId: true, quality: true, quantity: true } },
      },
      orderBy: { name: 'asc' },
    }),
    db.warehouse.findMany({ where: { isActive: true }, select: { id: true, name: true }, orderBy: { name: 'asc' } }),
    db.purchaseOrderItem.findMany({
      where: { purchaseOrder: { status: { in: ['DRAFT', 'ISSUED', 'PARTIAL'] } } },
      select: { productId: true, orderedQty: true, receivedQty: true, purchaseOrder: { select: { warehouseId: true } } },
    }),
    db.transferItem.findMany({
      where: { transfer: { status: { in: ['DISPATCHED', 'PARTIALLY_RECEIVED'] } } },
      select: { productId: true, quantityDispatched: true, quantityReceived: true, transfer: { select: { toWarehouseId: true } } },
    }),
  ]);
  const key = (productId: string, warehouseId: string) => `${productId}:${warehouseId}`;
  const add = (map: Map<string, number>, k: string, qty: number) => map.set(k, (map.get(k) ?? 0) + Math.max(0, qty));
  const pending = new Map<string, number>();
  for (const l of openLines) add(pending, key(l.productId, l.purchaseOrder.warehouseId), Number(l.orderedQty) - Number(l.receivedQty));
  const onTheWay = new Map<string, number>();
  for (const t of transit) add(onTheWay, key(t.productId, t.transfer.toWarehouseId), Number(t.quantityDispatched) - Number(t.quantityReceived));

  const levels: ReorderLevel[] = [];
  for (const p of products) {
    const rules = new Map(p.reorderRules.map((r) => [r.warehouseId, r]));
    const level = (
      where: { id: string }[],
      limit: Pick<ReorderLevel, 'warehouseId' | 'warehouseName' | 'source' | 'minStock' | 'maxStock'>,
    ): ReorderLevel => {
      const ids = new Set(where.map((w) => w.id));
      const balance = (quality: string) =>
        round4(p.stockBalances.filter((b) => b.quality === quality && ids.has(b.warehouseId)).reduce((s, b) => s + Number(b.quantity), 0));
      const sum = (map: Map<string, number>) => round4([...ids].reduce((s, id) => s + (map.get(key(p.id, id)) ?? 0), 0));
      return {
        productId: p.id, sku: p.sku, name: p.name, unitLabel: p.unitLabel, avgCostPerUnit: Number(p.avgCostPerUnit), ...limit,
        available: balance('AVAILABLE'), reserved: balance('RESERVED'), inTransit: sum(onTheWay), pendingPoQty: sum(pending),
      };
    };
    for (const w of warehouses) {
      const rule = rules.get(w.id);
      if (!rule || !(Number(rule.minStock) > 0)) continue;
      levels.push(level([w], { warehouseId: w.id, warehouseName: w.name, source: 'WAREHOUSE_RULE', minStock: Number(rule.minStock), maxStock: Number(rule.maxStock) }));
    }
    const others = warehouses.filter((w) => !rules.has(w.id));
    const hasRules = others.length < warehouses.length;
    const used = others.some((w) => p.stockBalances.some((b) => b.warehouseId === w.id));
    if (Number(p.minStockLevel) > 0 && (!hasRules || used)) {
      levels.push(
        level(others, {
          warehouseId: null,
          warehouseName: hasRules ? 'Other warehouses' : 'All warehouses',
          source: 'PRODUCT_LIMIT', minStock: Number(p.minStockLevel), maxStock: Number(p.maxStockLevel),
        }),
      );
    }
  }
  return levels;
}

/** At or below the minimum. */
export const isLow = (l: Pick<ReorderLevel, 'available' | 'minStock'>) => l.available <= l.minStock;
