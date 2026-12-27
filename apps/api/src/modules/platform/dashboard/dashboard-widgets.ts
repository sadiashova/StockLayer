import { roundMoney, type DashboardPeriod, type DashboardWidgets } from '@stocklayer/shared';
import type { TenantClient } from '../../../core/tenancy/tenant-prisma.service.js';
import { isLow, loadReorderLevels } from '../../procurement/reorder.js';
import { chartBuckets, dayIn } from './dashboard-period.js';

type TimeRange = { gte: Date; lt: Date };

/**
 * Live dashboard widgets from Members 2 and 3's tables (integration step 4).
 * Each block is computed only when the user may read that area; all queries
 * go through the tenant client. Sales and finance follow the date filter;
 * inventory and procurement are the position now (decision D96).
 */
export async function loadDashboardWidgets(
  db: TenantClient,
  can: (permission: string) => boolean,
  period: DashboardPeriod,
  createdAt: TimeRange,
): Promise<DashboardWidgets> {
  const [inventory, procurement, sales, finance] = await Promise.all([
    can('inventory.read') ? inventoryWidget(db) : null,
    can('procurement.read') ? procurementWidget(db) : null,
    can('sales.read') ? salesWidget(db, createdAt) : null,
    can('finance.read') ? financeWidget(db, period, createdAt) : null,
  ]);
  return { inventory, procurement, sales, finance };
}

async function inventoryWidget(db: TenantClient): Promise<NonNullable<DashboardWidgets['inventory']>> {
  const [levels, layers, warehouses, openTransfers] = await Promise.all([
    loadReorderLevels(db),
    db.costLayer.findMany({ where: { remainingQty: { gt: 0 } }, select: { warehouseId: true, remainingQty: true, unitCost: true } }),
    db.warehouse.findMany({ where: { isActive: true }, select: { id: true, name: true }, orderBy: { name: 'asc' } }),
    db.stockTransfer.count({ where: { status: { in: ['PENDING_APPROVAL', 'APPROVED', 'DISPATCHED', 'PARTIALLY_RECEIVED'] } } }),
  ]);
  const low = levels
    .filter(isLow)
    .map((l) => ({
      productId: l.productId, sku: l.sku, unitLabel: l.unitLabel, available: l.available, minStockLevel: l.minStock,
      name: l.warehouseId ? `${l.name} (${l.warehouseName})` : l.name,
    }))
    .sort((a, b) => a.available / a.minStockLevel - b.available / b.minStockLevel);
  const value = new Map<string, number>();
  for (const l of layers) value.set(l.warehouseId, (value.get(l.warehouseId) ?? 0) + Number(l.remainingQty) * Number(l.unitCost));
  return {
    lowStockCount: low.length,
    lowStock: low.slice(0, 5),
    stockValueByWarehouse: warehouses.map((w) => ({ warehouseId: w.id, label: w.name, value: roundMoney(value.get(w.id) ?? 0) })),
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
    openValue: roundMoney(openValue),
  };
}

/** Orders created in the period; cancelled orders are left out. */
async function salesWidget(db: TenantClient, createdAt: TimeRange): Promise<NonNullable<DashboardWidgets['sales']>> {
  const orders = await db.salesOrder.findMany({
    where: { createdAt, status: { not: 'CANCELLED' } },
    select: { items: { select: { quantityOrdered: true, unitPrice: true } } },
  });
  const value = orders.reduce((s, o) => s + o.items.reduce((t, i) => t + Number(i.quantityOrdered) * Number(i.unitPrice), 0), 0);
  return { orders: orders.length, value: roundMoney(value) };
}

async function financeWidget(db: TenantClient, period: DashboardPeriod, createdAt: TimeRange): Promise<NonNullable<DashboardWidgets['finance']>> {
  const entries = await db.cogsEntry.findMany({ where: { createdAt }, select: { createdAt: true, revenue: true, fifoCost: true } });
  const { bucket, bars, keyOf } = chartBuckets(period);
  const byKey = new Map(bars.map((b) => [b.key, b]));
  let revenue = 0;
  let grossProfit = 0;
  for (const e of entries) {
    const profit = Number(e.revenue) - Number(e.fifoCost);
    revenue += Number(e.revenue);
    grossProfit += profit;
    byKey.get(keyOf(dayIn(e.createdAt, period.timezone)))!.value += profit;
  }
  return {
    revenue: roundMoney(revenue),
    grossProfit: roundMoney(grossProfit),
    bucket,
    profit: bars.map((b) => ({ label: b.label, value: roundMoney(b.value) })),
  };
}
