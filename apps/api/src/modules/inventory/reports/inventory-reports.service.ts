import { Injectable } from '@nestjs/common';
import type { ExpiryReportFilter, ReportFilter, ReportRow, SalesReportFilter } from '@stocklayer/shared';
import { dhakaDateTime } from '../../../core/reports/csv.js';
import { dhakaRange, type ReportInput } from '../../../core/reports/report.service.js';
import { TenantPrismaService } from '../../../core/tenancy/tenant-prisma.service.js';
import { daysLeft, expiryStatus } from '../stock/expiry.js';
import { round4 } from '../stock/locks.js';
import { requireWarehouse } from '../stock/refs.js';
import { StockService } from '../stock/stock.service.js';

const STATUS_LABEL = { EXPIRED: 'Expired', NEAR_EXPIRY: 'Near expiry', OK: 'OK' } as const;

/** Inventory summary, sales and expiry reports. Read-only, tenant-scoped, quantities in base units. */
@Injectable()
export class InventoryReportsService {
  constructor(
    private readonly tenant: TenantPrismaService,
    private readonly stock: StockService,
  ) {}

  /** What is where now, what is on the way, and what came in and went out in the period. */
  async summary(q: ReportFilter): Promise<ReportInput> {
    const db = this.tenant.db;
    const warehouse = q.warehouseId ? { warehouseId: q.warehouseId } : {};
    const createdAt = dhakaRange(q.from, q.to);
    const period = { ...warehouse, ...(createdAt ? { createdAt } : {}), quality: { in: ['AVAILABLE' as const, 'RESERVED' as const] } };
    const [filters, balances, incoming, outgoing, transit, products, warehouses] = await Promise.all([
      this.filters(q),
      db.stockBalance.findMany({ where: warehouse }),
      db.stockMovement.groupBy({ by: ['productId', 'warehouseId'], where: { ...period, quantityChange: { gt: 0 } }, _sum: { quantityChange: true } }),
      db.stockMovement.groupBy({ by: ['productId', 'warehouseId'], where: { ...period, quantityChange: { lt: 0 } }, _sum: { quantityChange: true } }),
      this.stock.inTransit(q.warehouseId ? { warehouseId: q.warehouseId } : {}),
      db.product.findMany({ select: { id: true, sku: true, name: true, unitLabel: true, category: { select: { name: true } } } }),
      db.warehouse.findMany({ select: { id: true, name: true } }),
    ]);

    const cells = new Map<string, { productId: string; warehouseId: string; in: number; out: number; available: number; reserved: number; blocked: number; transit: number }>();
    const cell = (productId: string, warehouseId: string) => {
      const key = `${productId}:${warehouseId}`;
      let c = cells.get(key);
      if (!c) cells.set(key, (c = { productId, warehouseId, in: 0, out: 0, available: 0, reserved: 0, blocked: 0, transit: 0 }));
      return c;
    };
    for (const b of balances) {
      if (Number(b.quantity) === 0) continue;
      const c = cell(b.productId, b.warehouseId);
      if (b.quality === 'AVAILABLE') c.available += Number(b.quantity);
      else if (b.quality === 'RESERVED') c.reserved += Number(b.quantity);
      else c.blocked += Number(b.quantity);
    }
    for (const m of incoming) cell(m.productId, m.warehouseId).in += Number(m._sum.quantityChange ?? 0);
    for (const m of outgoing) cell(m.productId, m.warehouseId).out -= Number(m._sum.quantityChange ?? 0);
    // Shown at the destination, so one unit is never counted in two rows.
    for (const t of transit) {
      if (!q.warehouseId || t.toWarehouse.id === q.warehouseId) cell(t.product.id, t.toWarehouse.id).transit += t.inTransit;
    }

    const productById = new Map(products.map((p) => [p.id, p]));
    const warehouseName = new Map(warehouses.map((w) => [w.id, w.name]));
    const rows = [...cells.values()]
      .map((c): ReportRow => {
        const p = productById.get(c.productId)!;
        return {
          sku: p.sku, product: p.name, category: p.category?.name ?? '', warehouse: warehouseName.get(c.warehouseId) ?? '',
          available: round4(c.available), reserved: round4(c.reserved), onHand: round4(c.available + c.reserved),
          blocked: round4(c.blocked), inTransit: round4(c.transit), received: round4(c.in), issued: round4(c.out), unit: p.unitLabel,
        };
      })
      .sort((a, b) => String(a.product).localeCompare(String(b.product)) || String(a.warehouse).localeCompare(String(b.warehouse)));
    return {
      key: 'inventory-summary',
      title: 'Inventory summary',
      filters,
      notes: [
        'Stock columns show the position now. The dates change only "In" and "Out".',
        'On hand = available + reserved. In transit = sent from another warehouse to this one and not received yet; it is not part of on hand.',
      ],
      columns: [
        { key: 'sku', label: 'SKU', type: 'text' },
        { key: 'product', label: 'Product', type: 'text' },
        { key: 'category', label: 'Category', type: 'text' },
        { key: 'warehouse', label: 'Warehouse', type: 'text' },
        { key: 'available', label: 'Available', type: 'number' },
        { key: 'reserved', label: 'Reserved', type: 'number' },
        { key: 'onHand', label: 'On hand', type: 'number' },
        { key: 'blocked', label: 'Damaged / quarantined', type: 'number' },
        { key: 'inTransit', label: 'In transit', type: 'number' },
        { key: 'received', label: 'In', type: 'number' },
        { key: 'issued', label: 'Out', type: 'number' },
        { key: 'unit', label: 'Unit', type: 'text' },
      ],
      rows,
    };
  }

  /** Dispatched sales minus customer returns, from the revenue entries written at dispatch. */
  async sales(q: SalesReportFilter): Promise<ReportInput> {
    const createdAt = dhakaRange(q.from, q.to);
    const [filters, entries] = await Promise.all([
      this.filters(q),
      this.tenant.db.cogsEntry.findMany({
        where: { ...(q.warehouseId ? { warehouseId: q.warehouseId } : {}), ...(createdAt ? { createdAt } : {}) },
        select: {
          kind: true, quantity: true, revenue: true, createdAt: true, salesOrderId: true,
          product: { select: { sku: true, name: true } },
          warehouse: { select: { name: true } },
          salesOrder: { select: { customerName: true } },
        },
      }),
    ]);
    const label = (e: (typeof entries)[number]) =>
      ({
        product: `${e.product.name} (${e.product.sku})`,
        customer: e.salesOrder.customerName || 'No customer name',
        warehouse: e.warehouse.name,
        day: dhakaDateTime(e.createdAt).slice(0, 10),
      })[q.groupBy];

    const groups = new Map<string, { orders: Set<string>; sold: number; returned: number; revenue: number; refunds: number }>();
    const orders = new Set<string>();
    for (const e of entries) {
      const key = label(e);
      let g = groups.get(key);
      if (!g) groups.set(key, (g = { orders: new Set(), sold: 0, returned: 0, revenue: 0, refunds: 0 }));
      if (e.kind === 'SALE') {
        g.orders.add(e.salesOrderId);
        orders.add(e.salesOrderId);
        g.sold += Number(e.quantity);
        g.revenue += Number(e.revenue);
      } else {
        g.returned -= Number(e.quantity);
        g.refunds -= Number(e.revenue);
      }
    }
    const rows = [...groups.entries()].map(([group, g]) => ({
      group, orders: g.orders.size, sold: round4(g.sold), returned: round4(g.returned),
      revenue: round4(g.revenue), refunds: round4(g.refunds), net: round4(g.revenue - g.refunds),
    }));
    rows.sort((a, b) => (q.groupBy === 'day' ? a.group.localeCompare(b.group) : b.net - a.net || a.group.localeCompare(b.group)));
    const sum = (k: 'revenue' | 'refunds' | 'net') => round4(rows.reduce((s, r) => s + r[k], 0));
    const heading = { product: 'Product', customer: 'Customer', warehouse: 'Warehouse', day: 'Day' }[q.groupBy];
    return {
      key: 'sales',
      title: `Sales by ${q.groupBy}`,
      filters,
      notes: ['Counts goods that were dispatched, on the day of dispatch (Asia/Dhaka). Customer returns are subtracted on the day they were inspected.'],
      columns: [
        { key: 'group', label: heading, type: 'text' },
        { key: 'orders', label: 'Orders', type: 'number' },
        { key: 'sold', label: 'Units sold', type: 'number' },
        { key: 'returned', label: 'Units returned', type: 'number' },
        { key: 'revenue', label: 'Sales', type: 'money' },
        { key: 'refunds', label: 'Returns', type: 'money' },
        { key: 'net', label: 'Net sales', type: 'money' },
      ],
      rows,
      totals: { orders: orders.size, revenue: sum('revenue'), refunds: sum('refunds'), net: sum('net') },
    };
  }

  /** Stock with an expiry date that is still on the shelf, the most urgent first. */
  async expiry(q: ExpiryReportFilter, now: Date = new Date()): Promise<ReportInput> {
    const [filters, layers] = await Promise.all([
      this.filters(q),
      this.tenant.db.costLayer.findMany({
        where: { remainingQty: { gt: 0 }, expiresAt: { not: null }, ...(q.warehouseId ? { warehouseId: q.warehouseId } : {}) },
        orderBy: [{ expiresAt: 'asc' }, { id: 'asc' }],
        include: {
          product: { select: { sku: true, name: true, unitLabel: true } },
          warehouse: { select: { name: true } },
          batch: { select: { batchNumber: true } },
        },
      }),
    ]);
    // One row per batch and warehouse: transfers and returns can split a batch into several layers.
    const groups = new Map<string, { layer: (typeof layers)[number]; quantity: number }>();
    for (const layer of layers) {
      const key = [layer.productId, layer.warehouseId, layer.batchId, layer.expiresAt!.toISOString()].join(':');
      const g = groups.get(key) ?? { layer, quantity: 0 };
      g.quantity += Number(layer.remainingQty);
      groups.set(key, g);
    }
    const rows: ReportRow[] = [];
    for (const { layer, quantity } of groups.values()) {
      const status = expiryStatus(layer.expiresAt!, q.days, now);
      if (q.status === 'expired' && status !== 'EXPIRED') continue;
      if (q.status === 'near' && status !== 'NEAR_EXPIRY') continue;
      if (q.status === 'attention' && status === 'OK') continue;
      rows.push({
        status: STATUS_LABEL[status], sku: layer.product.sku, product: layer.product.name, batch: layer.batch?.batchNumber ?? '',
        warehouse: layer.warehouse.name, quantity: round4(quantity), unit: layer.product.unitLabel,
        expiresAt: layer.expiresAt!.toISOString(), daysLeft: daysLeft(layer.expiresAt!, now),
      });
    }
    const show = { attention: 'Expired and near expiry', expired: 'Expired only', near: 'Near expiry only', all: 'All batches with a date' }[q.status];
    return {
      key: 'expiry',
      title: 'Expiry and near expiry',
      filters: [...filters, { label: 'Near expiry', value: `within ${q.days} days` }, { label: 'Show', value: show }],
      notes: ['Quantity = units still on the shelf (available + reserved). Expired stock cannot be reserved, sold or transferred; remove it with a stock adjustment.'],
      columns: [
        { key: 'status', label: 'Status', type: 'text' },
        { key: 'sku', label: 'SKU', type: 'text' },
        { key: 'product', label: 'Product', type: 'text' },
        { key: 'batch', label: 'Batch', type: 'text' },
        { key: 'warehouse', label: 'Warehouse', type: 'text' },
        { key: 'quantity', label: 'Quantity', type: 'number' },
        { key: 'unit', label: 'Unit', type: 'text' },
        { key: 'expiresAt', label: 'Expires', type: 'date' },
        { key: 'daysLeft', label: 'Days left', type: 'number' },
      ],
      rows,
    };
  }

  /** The filters in words; a warehouse of another organization is "not found". */
  private async filters(q: { from?: string; to?: string; warehouseId?: string }) {
    const warehouse = q.warehouseId ? await requireWarehouse(this.tenant.db, q.warehouseId) : null;
    return [
      ...(q.from ? [{ label: 'From', value: q.from }] : []),
      ...(q.to ? [{ label: 'To', value: q.to }] : []),
      { label: 'Warehouse', value: warehouse?.name ?? 'All' },
    ];
  }
}
