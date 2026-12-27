import { Injectable } from '@nestjs/common';
import { dhakaDateTime } from '../../core/reports/csv.js';
import type { ReportInput } from '../../core/reports/report.service.js';
import { TenantPrismaService } from '../../core/tenancy/tenant-prisma.service.js';
import { round4 } from '../inventory/stock/locks.js';
import type { ProfitQuery } from './procurement.schemas.js';

/**
 * Finance reports (Member 3): stock valuation under FIFO and WAC side by side,
 * and revenue / COGS / gross profit by period. Read-only, tenant-scoped.
 */
@Injectable()
export class FinanceService {
  constructor(private readonly tenant: TenantPrismaService) {}

  /**
   * FIFO value = what the remaining cost layers cost (oldest used first).
   * WAC value  = units on hand x the product's weighted average cost.
   * With receipts at different prices the two differ (BB-10).
   */
  async valuation() {
    const [layerRows, products, warehouses] = await Promise.all([
      this.tenant.db.costLayer.findMany({
        where: { remainingQty: { gt: 0 } },
        select: { productId: true, warehouseId: true, remainingQty: true, unitCost: true },
      }),
      this.tenant.db.product.findMany({ select: { id: true, sku: true, name: true, unitLabel: true, avgCostPerUnit: true } }),
      this.tenant.db.warehouse.findMany({ select: { id: true, name: true, code: true } }),
    ]);
    const groups = new Map<string, { productId: string; warehouseId: string; quantity: number; fifoValue: number }>();
    for (const l of layerRows) {
      const key = `${l.productId}:${l.warehouseId}`;
      const g = groups.get(key) ?? { productId: l.productId, warehouseId: l.warehouseId, quantity: 0, fifoValue: 0 };
      g.quantity += Number(l.remainingQty);
      g.fifoValue += Number(l.remainingQty) * Number(l.unitCost);
      groups.set(key, g);
    }
    const productById = new Map(products.map((p) => [p.id, p]));
    const warehouseById = new Map(warehouses.map((w) => [w.id, w]));

    const rows = [...groups.values()]
      .map((g) => {
        const product = productById.get(g.productId)!;
        const quantity = g.quantity;
        const fifoValue = round4(g.fifoValue);
        const wacValue = round4(quantity * Number(product.avgCostPerUnit));
        return {
          productId: g.productId,
          sku: product.sku,
          name: product.name,
          unitLabel: product.unitLabel,
          warehouseId: g.warehouseId,
          warehouseName: warehouseById.get(g.warehouseId)?.name ?? '',
          quantity: round4(quantity),
          avgCostPerUnit: Number(product.avgCostPerUnit),
          fifoValue,
          wacValue,
          difference: round4(fifoValue - wacValue),
        };
      })
      .sort((a, b) => a.name.localeCompare(b.name) || a.warehouseName.localeCompare(b.warehouseName));

    const totals = rows.reduce(
      (t, r) => ({ quantity: t.quantity + r.quantity, fifoValue: t.fifoValue + r.fifoValue, wacValue: t.wacValue + r.wacValue }),
      { quantity: 0, fifoValue: 0, wacValue: 0 },
    );
    return {
      items: rows,
      totals: { quantity: round4(totals.quantity), fifoValue: round4(totals.fifoValue), wacValue: round4(totals.wacValue) },
    };
  }

  async valuationReport(): Promise<ReportInput> {
    const { items, totals } = await this.valuation();
    return {
      key: 'stock-valuation',
      title: 'Stock valuation (FIFO and WAC)',
      notes: ['FIFO value = remaining cost layers x their cost. WAC value = quantity x weighted average cost. Quantity = available + reserved.'],
      columns: [
        { key: 'sku', label: 'SKU', type: 'text' },
        { key: 'name', label: 'Product', type: 'text' },
        { key: 'warehouseName', label: 'Warehouse', type: 'text' },
        { key: 'quantity', label: 'On hand', type: 'number' },
        { key: 'unitLabel', label: 'Unit', type: 'text' },
        { key: 'avgCostPerUnit', label: 'Average cost', type: 'money' },
        { key: 'fifoValue', label: 'FIFO value', type: 'money' },
        { key: 'wacValue', label: 'WAC value', type: 'money' },
        { key: 'difference', label: 'FIFO - WAC', type: 'money' },
      ],
      rows: items,
      totals: { ...totals, difference: round4(totals.fifoValue - totals.wacValue) },
    };
  }

  async profitReport(query: ProfitQuery): Promise<ReportInput> {
    const { items, totals } = await this.profit(query);
    return {
      key: 'profit',
      title: 'Revenue, COGS and gross profit by product',
      filters: [
        ...(query.from ? [{ label: 'From (Asia/Dhaka)', value: dhakaDateTime(query.from) }] : []),
        ...(query.to ? [{ label: 'To (Asia/Dhaka)', value: dhakaDateTime(query.to) }] : []),
      ],
      notes: ['Customer returns are subtracted. Gross profit = revenue - COGS.'],
      columns: [
        { key: 'sku', label: 'SKU', type: 'text' },
        { key: 'name', label: 'Product', type: 'text' },
        { key: 'quantity', label: 'Units sold (net)', type: 'number' },
        { key: 'revenue', label: 'Revenue', type: 'money' },
        { key: 'fifoCogs', label: 'COGS (FIFO)', type: 'money' },
        { key: 'wacCogs', label: 'COGS (WAC)', type: 'money' },
        { key: 'grossProfitFifo', label: 'Gross profit (FIFO)', type: 'money' },
        { key: 'grossProfitWac', label: 'Gross profit (WAC)', type: 'money' },
      ],
      rows: items,
      totals: {
        revenue: totals.revenue, fifoCogs: totals.fifoCogs, wacCogs: totals.wacCogs,
        grossProfitFifo: totals.grossProfitFifo, grossProfitWac: totals.grossProfitWac,
      },
    };
  }

  /** Revenue, COGS (FIFO and WAC) and gross profit in a period; returns are subtracted. */
  async profit(query: ProfitQuery) {
    const where =
      query.from || query.to ? { createdAt: { ...(query.from ? { gte: query.from } : {}), ...(query.to ? { lte: query.to } : {}) } } : {};
    const [grouped, products] = await Promise.all([
      this.tenant.db.cogsEntry.groupBy({
        by: ['productId'],
        where,
        _sum: { quantity: true, revenue: true, fifoCost: true, wacCost: true },
      }),
      this.tenant.db.product.findMany({ select: { id: true, sku: true, name: true } }),
    ]);
    const productById = new Map(products.map((p) => [p.id, p]));
    const items = grouped
      .map((g) => {
        const revenue = Number(g._sum.revenue ?? 0);
        const fifoCogs = Number(g._sum.fifoCost ?? 0);
        const wacCogs = Number(g._sum.wacCost ?? 0);
        return {
          productId: g.productId,
          sku: productById.get(g.productId)?.sku ?? '',
          name: productById.get(g.productId)?.name ?? '',
          quantity: round4(Number(g._sum.quantity ?? 0)),
          revenue: round4(revenue),
          fifoCogs: round4(fifoCogs),
          wacCogs: round4(wacCogs),
          grossProfitFifo: round4(revenue - fifoCogs),
          grossProfitWac: round4(revenue - wacCogs),
        };
      })
      .sort((a, b) => b.revenue - a.revenue);

    const sum = (k: 'revenue' | 'fifoCogs' | 'wacCogs') => round4(items.reduce((s, i) => s + i[k], 0));
    const revenue = sum('revenue');
    const fifoCogs = sum('fifoCogs');
    const wacCogs = sum('wacCogs');
    return {
      from: query.from ?? null,
      to: query.to ?? null,
      totals: {
        revenue,
        fifoCogs,
        wacCogs,
        grossProfitFifo: round4(revenue - fifoCogs),
        grossProfitWac: round4(revenue - wacCogs),
        marginFifoPercent: revenue > 0 ? round4(((revenue - fifoCogs) / revenue) * 100) : 0,
        marginWacPercent: revenue > 0 ? round4(((revenue - wacCogs) / revenue) * 100) : 0,
      },
      items,
    };
  }
}
