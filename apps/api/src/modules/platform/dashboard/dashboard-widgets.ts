import type { DashboardWidgets } from '@stocklayer/shared';
import type { TenantClient } from '../../../core/tenancy/tenant-prisma.service.js';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const r2 = (n: number) => Math.round(n * 100) / 100;

/**
 * Live dashboard widgets from Members 2 and 3's tables (integration step 4).
 * Each block is computed only when the user may read that area; all queries
 * go through the tenant client.
 */
export async function loadDashboardWidgets(db: TenantClient, can: (permission: string) => boolean): Promise<DashboardWidgets> {
  const [inventory, procurement, finance] = await Promise.all([
    can('inventory.read') ? inventoryWidget(db) : null,
    can('procurement.read') ? procurementWidget(db) : null,
    can('finance.read') ? financeWidget(db) : null,
  ]);
  return { inventory, procurement, finance };
}

async function inventoryWidget(db: TenantClient): Promise<NonNullable<DashboardWidgets['inventory']>> {
  const [products, layers, warehouses, openTransfers] = await Promise.all([
    db.product.findMany({
      where: { status: 'ACTIVE', minStockLevel: { gt: 0 } },
      select: { id: true, sku: true, name: true, unitLabel: true, minStockLevel: true, stockBalances: { where: { quality: 'AVAILABLE' }, select: { quantity: true } } },
    }),
    db.costLayer.findMany({ where: { remainingQty: { gt: 0 } }, select: { warehouseId: true, remainingQty: true, unitCost: true } }),
    db.warehouse.findMany({ where: { isActive: true }, select: { id: true, name: true }, orderBy: { name: 'asc' } }),
    db.stockTransfer.count({ where: { status: { in: ['PENDING_APPROVAL', 'APPROVED', 'DISPATCHED', 'PARTIALLY_RECEIVED'] } } }),
  ]);
  const low = products
    .map((p) => ({
      productId: p.id,
      sku: p.sku,
      name: p.name,
      unitLabel: p.unitLabel,
      available: p.stockBalances.reduce((s, b) => s + Number(b.quantity), 0),
      minStockLevel: Number(p.minStockLevel),
    }))
    .filter((p) => p.available <= p.minStockLevel)
    .sort((a, b) => a.available / a.minStockLevel - b.available / b.minStockLevel);
  const value = new Map<string, number>();
  for (const l of layers) value.set(l.warehouseId, (value.get(l.warehouseId) ?? 0) + Number(l.remainingQty) * Number(l.unitCost));
  return {
    lowStockCount: low.length,
    lowStock: low.slice(0, 5),
    stockValueByWarehouse: warehouses.map((w) => ({ warehouseId: w.id, label: w.name, value: r2(value.get(w.id) ?? 0) })),
    openTransfers,
  };
}

async function procurementWidget(db: TenantClient): Promise<NonNullable<DashboardWidgets['procurement']>> {
  const open = await db.purchaseOrder.findMany({
    where: { status: { in: ['DRAFT', 'ISSUED', 'PARTIAL'] } },
    select: { status: true, items: { select: { orderedQty: true, receivedQty: true, unitCost: true } } },
  });
  let openValue = 0;
  for (const po of open) for (const i of po.items) openValue += (Number(i.orderedQty) - Number(i.receivedQty)) * Number(i.unitCost);
  return {
    draft: open.filter((p) => p.status === 'DRAFT').length,
    waitingDelivery: open.filter((p) => p.status !== 'DRAFT').length,
    openValue: r2(openValue),
  };
}

async function financeWidget(db: TenantClient): Promise<NonNullable<DashboardWidgets['finance']>> {
  const now = new Date();
  const start = new Date(now.getFullYear(), now.getMonth() - 5, 1);
  const entries = await db.cogsEntry.findMany({
    where: { createdAt: { gte: start } },
    select: { createdAt: true, revenue: true, fifoCost: true },
  });
  const months = Array.from({ length: 6 }, (_, i) => {
    const d = new Date(start.getFullYear(), start.getMonth() + i, 1);
    return { key: `${d.getFullYear()}-${d.getMonth()}`, label: MONTHS[d.getMonth()]!, value: 0 };
  });
  const byKey = new Map(months.map((m) => [m.key, m]));
  const since30 = now.getTime() - 30 * 24 * 3600 * 1000;
  let revenue30Days = 0;
  let cost30Days = 0;
  for (const e of entries) {
    const m = byKey.get(`${e.createdAt.getFullYear()}-${e.createdAt.getMonth()}`);
    const profit = Number(e.revenue) - Number(e.fifoCost);
    if (m) m.value += profit;
    if (e.createdAt.getTime() >= since30) {
      revenue30Days += Number(e.revenue);
      cost30Days += Number(e.fifoCost);
    }
  }
  return {
    profitByMonth: months.map((m) => ({ label: m.label, value: r2(m.value) })),
    revenue30Days: r2(revenue30Days),
    grossProfit30Days: r2(revenue30Days - cost30Days),
  };
}
