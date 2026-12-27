import { Injectable } from '@nestjs/common';
import type { ReportColumn, ReportFilter, ReportRow } from '@stocklayer/shared';
import { RequestContext } from '../../core/context/request-context.js';
import { dhakaDateTime } from '../../core/reports/csv.js';
import { dhakaRange, type ReportInput } from '../../core/reports/report.service.js';
import { TenantPrismaService } from '../../core/tenancy/tenant-prisma.service.js';
import { round4 } from '../inventory/stock/locks.js';
import { requireWarehouse } from '../inventory/stock/refs.js';
import { StockService } from '../inventory/stock/stock.service.js';
import { AGING_BUCKETS, ANALYSIS, ageInDays, agingBucket, analyseStock } from './analysis.js';
import { calculateSuggestedReorder } from './costing.service.js';
import { FinanceService } from './finance.service.js';
import { PayablesService, r2 } from './payables.service.js';
import type { AgingReportQuery, AnalysisReportQuery, ProfitabilityReportQuery, PurchaseReportQuery } from './procurement.schemas.js';
import { isLow, loadReorderLevels } from './reorder.js';

const DAY = 86_400_000;
const text = (key: string, label: string): ReportColumn => ({ key, label, type: 'text' });
const number = (key: string, label: string): ReportColumn => ({ key, label, type: 'number' });
const money = (key: string, label: string): ReportColumn => ({ key, label, type: 'money' });
const percent = (part: number, whole: number) => (whole > 0 ? r2((part / whole) * 100) : null);
const total = (rows: ReportRow[], key: string) => r2(rows.reduce((s, r) => s + Number(r[key] ?? 0), 0));
const RISK_ORDER = ['Out of stock', 'High', 'Medium', 'Low', 'None'];

/** Purchase, supplier, financial, low-stock, analysis, aging, dead-stock and profitability reports (Member 3). */
@Injectable()
export class ProcurementReportsService {
  constructor(
    private readonly tenant: TenantPrismaService,
    private readonly stock: StockService,
    private readonly finance: FinanceService,
    private readonly payables: PayablesService,
  ) {}

  /** Goods received minus goods sent back, by supplier, product or month. */
  async purchases(q: PurchaseReportQuery): Promise<ReportInput> {
    const db = this.tenant.db;
    const range = dhakaRange(q.from, q.to);
    const warehouse = q.warehouseId ? { warehouseId: q.warehouseId } : {};
    const product = { select: { sku: true, name: true } };
    const supplier = { select: { name: true } };
    const [filters, received, returned] = await Promise.all([
      this.filters(q),
      db.costLayer.findMany({
        where: { source: 'GRN', grn: { ...warehouse, ...(range ? { receivedAt: range } : {}) } },
        select: { receivedQty: true, unitCost: true, product, grn: { select: { id: true, receivedAt: true, purchaseOrder: { select: { supplier } } } } },
      }),
      db.purchaseReturnItem.findMany({
        where: { purchaseReturn: { ...warehouse, ...(range ? { createdAt: range } : {}) } },
        select: { quantity: true, unitCost: true, product, purchaseReturn: { select: { createdAt: true, supplier } } },
      }),
    ]);
    const label = (p: { sku: string; name: string }, supplierName: string, at: Date) =>
      ({ supplier: supplierName, product: `${p.name} (${p.sku})`, month: dhakaDateTime(at).slice(0, 7) })[q.groupBy as 'supplier' | 'product' | 'month'];
    const groups = new Map<string, { receipts: Set<string>; units: number; value: number; unitsBack: number; valueBack: number }>();
    const group = (name: string) => {
      let g = groups.get(name);
      if (!g) groups.set(name, (g = { receipts: new Set(), units: 0, value: 0, unitsBack: 0, valueBack: 0 }));
      return g;
    };
    for (const l of received) {
      const g = group(label(l.product, l.grn!.purchaseOrder.supplier.name, l.grn!.receivedAt));
      g.receipts.add(l.grn!.id);
      g.units += Number(l.receivedQty);
      g.value += Number(l.receivedQty) * Number(l.unitCost);
    }
    for (const i of returned) {
      const g = group(label(i.product, i.purchaseReturn.supplier.name, i.purchaseReturn.createdAt));
      g.unitsBack += Number(i.quantity);
      g.valueBack += Number(i.quantity) * Number(i.unitCost);
    }
    const rows = [...groups].map(([name, g]) => ({
      group: name, receipts: g.receipts.size, units: round4(g.units), value: r2(g.value),
      unitsBack: round4(g.unitsBack), valueBack: r2(g.valueBack), net: r2(g.value - g.valueBack),
    }));
    rows.sort((a, b) => (q.groupBy === 'month' ? a.group.localeCompare(b.group) : b.net - a.net || a.group.localeCompare(b.group)));
    return {
      key: 'purchases',
      title: `Purchases by ${q.groupBy}`,
      filters,
      notes: ['Counts goods that were received, at their real cost, on the receipt date. Goods sent back are subtracted on the day they were sent. Without tax.'],
      columns: [
        text('group', { supplier: 'Supplier', product: 'Product', month: 'Month' }[q.groupBy as 'supplier' | 'product' | 'month']),
        number('receipts', 'Receipts'), number('units', 'Units received'), money('value', 'Goods received'),
        number('unitsBack', 'Units sent back'), money('valueBack', 'Sent back'), money('net', 'Net purchases'),
      ],
      rows,
      totals: { value: total(rows, 'value'), valueBack: total(rows, 'valueBack'), net: total(rows, 'net') },
    };
  }

  /** How each supplier performs; the money columns need finance.read. */
  async suppliers(q: ReportFilter): Promise<ReportInput> {
    const range = dhakaRange(q.from, q.to);
    const showMoney = RequestContext.auth()?.permissions.has('finance.read') ?? false;
    const [filters, suppliers, balances] = await Promise.all([
      this.filters(q),
      this.tenant.db.supplier.findMany({
        orderBy: { name: 'asc' },
        select: {
          id: true, name: true, isActive: true,
          purchaseOrders: {
            where: { status: { in: ['ISSUED', 'PARTIAL', 'COMPLETED'] }, ...(q.warehouseId ? { warehouseId: q.warehouseId } : {}), ...(range ? { issuedAt: range } : {}) },
            select: {
              expectedAt: true,
              items: { select: { orderedQty: true, receivedQty: true, unitCost: true } },
              grns: { select: { receivedAt: true, returns: { select: { items: { select: { quantity: true } } } } } },
            },
          },
        },
      }),
      showMoney ? this.payables.balances() : new Map<string, never>(),
    ]);
    const rows = suppliers.map((s): ReportRow => {
      let ordered = 0, received = 0, value = 0, back = 0, dated = 0, onTime = 0;
      for (const po of s.purchaseOrders) {
        for (const i of po.items) {
          ordered += Number(i.orderedQty);
          received += Number(i.receivedQty);
          value += Number(i.orderedQty) * Number(i.unitCost);
        }
        for (const g of po.grns) {
          for (const r of g.returns) for (const i of r.items) back += Number(i.quantity);
          if (!po.expectedAt) continue;
          dated += 1;
          if (g.receivedAt.getTime() < po.expectedAt.getTime() + DAY) onTime += 1;
        }
      }
      const b = balances.get(s.id);
      return {
        supplier: s.name, status: s.isActive ? 'Active' : 'Inactive', orders: s.purchaseOrders.length, ordered: r2(value),
        received: percent(received, ordered), onTime: percent(onTime, dated), sentBack: percent(back, received),
        ...(showMoney ? { paid: b?.paid ?? 0, owed: b?.owed ?? 0 } : {}),
      };
    });
    return {
      key: 'suppliers',
      title: 'Supplier report',
      filters,
      notes: [
        'Orders issued in the period (drafts and cancelled orders are left out). Received % = units received / units ordered. Sent back % = units sent back / units received.',
        'Ordered value is without tax. On time % = receipts on or before the expected day / receipts of orders that have an expected day.',
        ...(showMoney ? ['Paid and owed are for the whole history, not only the period, and include tax. A negative amount is a credit with the supplier.'] : []),
      ],
      columns: [
        text('supplier', 'Supplier'), text('status', 'Status'), number('orders', 'Orders'), money('ordered', 'Ordered value'),
        { key: 'received', label: 'Received', type: 'percent' }, { key: 'onTime', label: 'On time', type: 'percent' }, { key: 'sentBack', label: 'Sent back', type: 'percent' },
        ...(showMoney ? [money('paid', 'Paid (all time)'), money('owed', 'Owed now')] : []),
      ],
      rows,
      totals: { ordered: total(rows, 'ordered'), ...(showMoney ? { paid: total(rows, 'paid'), owed: total(rows, 'owed') } : {}) },
    };
  }

  /** One page with the money of the period and the position today. */
  async financial(q: { from?: string; to?: string }): Promise<ReportInput> {
    const range = dhakaRange(q.from, q.to);
    const db = this.tenant.db;
    const [entries, purchases, payments, payables, valuation, transit] = await Promise.all([
      db.cogsEntry.groupBy({ by: ['kind'], where: range ? { createdAt: range } : {}, _sum: { revenue: true, fifoCost: true, wacCost: true } }),
      this.purchases({ ...q, groupBy: 'month' }),
      db.supplierPayment.aggregate({ where: { voidedAt: null, ...(range ? { paidAt: range } : {}) }, _sum: { amount: true } }),
      this.payables.payables(),
      this.finance.valuation(),
      this.stock.inTransit(),
    ]);
    const open = transit.length
      ? await db.costLayerConsumption.findMany({
          where: { reason: 'TRANSFER_OUT', referenceId: { in: transit.map((t) => t.id) } },
          select: { quantity: true, restoredQty: true, unitCost: true },
        })
      : [];
    const inTransit = r2(open.reduce((s, c) => s + (Number(c.quantity) - Number(c.restoredQty)) * Number(c.unitCost), 0));
    const of = (kind: string, field: 'revenue' | 'fifoCost' | 'wacCost') => Number(entries.find((e) => e.kind === kind)?._sum[field] ?? 0);
    const sum = (field: 'revenue' | 'fifoCost' | 'wacCost') => r2(of('SALE', field) + of('RETURN', field));
    const revenue = sum('revenue');
    const fifo = sum('fifoCost');
    const wac = sum('wacCost');
    const row = (section: string, item: string, amount: number, share: number | null = null): ReportRow => ({ section, item, amount: r2(amount), share });
    return {
      key: 'financial',
      title: 'Financial summary',
      filters: this.dateFilters(q),
      notes: [
        '"In the period" follows the dates. "Today" is the position now and does not change with the dates.',
        `Holding cost is an estimate: ${ANALYSIS.holdingCostPerYear * 100}% of the FIFO stock value per year (our assumption: rent, money and damage), shown per month.`,
        'Sales, purchases, costs and profit are without tax. What was paid and what is owed to suppliers include the tax on their goods.',
        'Only goods are counted. Salaries and rent are not in this system, so this is gross profit, not net profit.',
      ],
      columns: [text('section', 'Section'), text('item', 'Item'), money('amount', 'Amount'), { key: 'share', label: 'Of net sales', type: 'percent' }],
      rows: [
        row('In the period', 'Sales', of('SALE', 'revenue')),
        row('In the period', 'Customer returns', of('RETURN', 'revenue')),
        row('In the period', 'Net sales', revenue, percent(revenue, revenue)),
        row('In the period', 'Cost of goods sold (FIFO)', fifo, percent(fifo, revenue)),
        row('In the period', 'Gross profit (FIFO)', revenue - fifo, percent(revenue - fifo, revenue)),
        row('In the period', 'Cost of goods sold (WAC)', wac, percent(wac, revenue)),
        row('In the period', 'Gross profit (WAC)', revenue - wac, percent(revenue - wac, revenue)),
        row('In the period', 'Net purchases', Number(purchases.totals?.net ?? 0)),
        row('In the period', 'Paid to suppliers', Number(payments._sum.amount ?? 0)),
        row('Today', 'Stock value (FIFO)', valuation.totals.fifoValue),
        row('Today', 'Stock value (WAC)', valuation.totals.wacValue),
        row('Today', 'Goods in transit (at cost)', inTransit),
        row('Today', 'Owed to suppliers', payables.totals.owed),
        row('Today', 'Credit with suppliers', payables.totals.credit),
        row('Today', 'Estimated holding cost per month', (valuation.totals.fifoValue * ANALYSIS.holdingCostPerYear) / 12),
      ],
    };
  }

  async lowStock(): Promise<ReportInput> {
    const rows = (await loadReorderLevels(this.tenant.db)).filter(isLow).map((l): ReportRow => {
      const suggested = calculateSuggestedReorder({ maxStock: Math.max(l.maxStock, l.minStock), availableStock: l.available, pendingPoQty: round4(l.pendingPoQty + l.inTransit) });
      return {
        sku: l.sku, product: l.name, warehouse: l.warehouseName, available: l.available, reserved: l.reserved, minimum: l.minStock, maximum: l.maxStock,
        short: round4(l.minStock - l.available), coming: round4(l.pendingPoQty + l.inTransit), suggested, unit: l.unitLabel, cost: r2(suggested * l.avgCostPerUnit),
      };
    });
    return {
      key: 'low-stock',
      title: 'Low stock',
      notes: [
        'Available stock at or below the minimum. A limit set for a warehouse counts for that warehouse alone; the product\'s own limits count for all other warehouses together.',
        'Suggested order = maximum - (available + coming). Coming = ordered from suppliers + in transit. Reserved units are already left out of available.',
      ],
      columns: [
        text('sku', 'SKU'), text('product', 'Product'), text('warehouse', 'Warehouse'), number('available', 'Available'), number('reserved', 'Reserved'),
        number('minimum', 'Minimum'), number('maximum', 'Maximum'), number('short', 'Below minimum by'), number('coming', 'Coming'),
        number('suggested', 'Suggested order'), text('unit', 'Unit'), money('cost', 'Estimated cost'),
      ],
      rows,
      totals: { cost: total(rows, 'cost') },
    };
  }

  /** Fast/slow/dead, days of cover, overstock and stockout risk per product. */
  async analysis(q: AnalysisReportQuery, now = new Date()): Promise<ReportInput> {
    const db = this.tenant.db;
    const warehouse = q.warehouseId ? { warehouseId: q.warehouseId } : {};
    const since = { createdAt: { gte: new Date(now.getTime() - q.days * DAY) } };
    const [filters, products, layers, first, sales] = await Promise.all([
      this.filters(q),
      db.product.findMany({
        select: {
          id: true, sku: true, name: true, unitLabel: true, status: true, minStockLevel: true, maxStockLevel: true,
          reorderRules: { where: warehouse, select: { minStock: true, maxStock: true } },
          stockBalances: { where: { ...warehouse, quality: { in: ['AVAILABLE', 'RESERVED'] } }, select: { quality: true, quantity: true } },
        },
        orderBy: { name: 'asc' },
      }),
      db.costLayer.findMany({ where: { ...warehouse, remainingQty: { gt: 0 } }, select: { productId: true, remainingQty: true, unitCost: true } }),
      db.costLayer.groupBy({ by: ['productId'], where: warehouse, _min: { receivedAt: true } }),
      db.cogsEntry.groupBy({ by: ['productId', 'kind'], where: { ...warehouse, ...since }, _sum: { quantity: true } }),
    ]);
    const value = new Map<string, number>();
    for (const l of layers) value.set(l.productId, (value.get(l.productId) ?? 0) + Number(l.remainingQty) * Number(l.unitCost));
    const firstAt = new Map(first.map((f) => [f.productId, f._min.receivedAt]));
    const rows: (ReportRow & { risk: string })[] = [];
    for (const p of products) {
      const quantity = (quality?: string) => round4(p.stockBalances.filter((b) => !quality || b.quality === quality).reduce((s, b) => s + Number(b.quantity), 0));
      const onHand = quantity();
      const entries = sales.filter((s) => s.productId === p.id);
      if (onHand === 0 && entries.length === 0 && p.status !== 'ACTIVE') continue;
      // With one warehouse chosen its own rule wins; for all warehouses the product's own limits count.
      const rule = q.warehouseId ? p.reorderRules[0] : undefined;
      const receivedAt = firstAt.get(p.id);
      const verdict = analyseStock({
        onHand, available: quantity('AVAILABLE'),
        sold: entries.reduce((s, e) => s + Number(e._sum.quantity ?? 0), 0),
        hadSale: entries.some((e) => e.kind === 'SALE'),
        periodDays: q.days,
        daysSinceFirstReceipt: receivedAt ? ageInDays(receivedAt, now) : null,
        minStock: Number(rule?.minStock ?? p.minStockLevel), maxStock: Number(rule?.maxStock ?? p.maxStockLevel),
      });
      rows.push({
        sku: p.sku, product: p.name, onHand, unit: p.unitLabel, sold: round4(entries.reduce((s, e) => s + Number(e._sum.quantity ?? 0), 0)),
        perDay: verdict.averagePerDay, cover: verdict.daysOfCover, movement: verdict.movement, risk: verdict.risk, overstock: verdict.overstock, value: r2(value.get(p.id) ?? 0),
      });
    }
    rows.sort((a, b) => RISK_ORDER.indexOf(a.risk) - RISK_ORDER.indexOf(b.risk));
    return {
      key: 'stock-analysis',
      title: 'Stock analysis',
      filters: [...filters, { label: 'Period', value: `last ${q.days} days` }],
      notes: [
        `Movement: sold / (sold + on hand). Fast from ${ANALYSIS.fastSellThrough * 100}%, slow below ${ANALYSIS.slowSellThrough * 100}%. Dead = in stock for the whole period without one sale; New = arrived during the period and not sold yet.`,
        `Days of cover = available / average sold per day. Risk: high up to ${ANALYSIS.highRiskDays} days, medium up to ${ANALYSIS.mediumRiskDays} days or at the minimum level.`,
        `Overstock = on hand above the maximum level, or above ${ANALYSIS.overstockDays} days of sales when there is no maximum. All limits are our assumptions (decision D92).`,
      ],
      columns: [
        text('sku', 'SKU'), text('product', 'Product'), number('onHand', 'On hand'), text('unit', 'Unit'), number('sold', 'Sold (net)'), number('perDay', 'Sold per day'),
        number('cover', 'Days of cover'), text('movement', 'Movement'), text('risk', 'Stockout risk'), number('overstock', 'Overstock'), money('value', 'Stock value (FIFO)'),
      ],
      rows,
      totals: { value: total(rows, 'value') },
    };
  }

  async aging(q: AgingReportQuery, now = new Date()): Promise<ReportInput> {
    const [filters, layers] = await Promise.all([this.filters(q), this.layersOnHand(q.warehouseId)]);
    const byValue = q.measure === 'value';
    const groups = new Map<string, ReportRow & Record<string, string | number>>();
    for (const l of layers) {
      const key = `${l.productId}:${l.warehouseId}`;
      let g = groups.get(key);
      if (!g) {
        g = { sku: l.product.sku, product: l.product.name, warehouse: l.warehouse.name, ...Object.fromEntries(AGING_BUCKETS.map((b) => [b.key, 0])), quantity: 0, unit: l.product.unitLabel, value: 0 };
        groups.set(key, g);
      }
      const quantity = Number(l.remainingQty);
      const value = quantity * Number(l.unitCost);
      const bucket = agingBucket(ageInDays(l.receivedAt, now));
      g[bucket] = round4(Number(g[bucket]) + (byValue ? value : quantity));
      g.quantity = round4(Number(g.quantity) + quantity);
      g.value = round4(Number(g.value) + value);
    }
    const rows = [...groups.values()].sort((a, b) => String(a.product).localeCompare(String(b.product)) || String(a.warehouse).localeCompare(String(b.warehouse)));
    return {
      key: 'stock-aging',
      title: `Stock aging by ${q.measure}`,
      filters: [...filters, { label: 'Show', value: byValue ? 'Value (FIFO cost)' : 'Quantity' }],
      notes: ['Age = days since the goods were first received. A transfer or a customer return keeps the first date.'],
      columns: [
        text('sku', 'SKU'), text('product', 'Product'), text('warehouse', 'Warehouse'),
        ...AGING_BUCKETS.map((b): ReportColumn => (byValue ? money(b.key, b.label) : number(b.key, b.label))),
        number('quantity', 'On hand'), text('unit', 'Unit'), money('value', 'Value (FIFO)'),
      ],
      rows,
      totals: { ...(byValue ? Object.fromEntries(AGING_BUCKETS.map((b) => [b.key, total(rows, b.key)])) : {}), value: total(rows, 'value') },
    };
  }

  /** Units older than the period in a warehouse that sold none of that product during the period. */
  async deadStock(q: AnalysisReportQuery, now = new Date()): Promise<ReportInput> {
    const [filters, layers, lastSales] = await Promise.all([
      this.filters(q),
      this.layersOnHand(q.warehouseId),
      this.tenant.db.cogsEntry.groupBy({ by: ['productId', 'warehouseId'], where: { kind: 'SALE' }, _max: { createdAt: true } }),
    ]);
    const lastSale = new Map(lastSales.map((s) => [`${s.productId}:${s.warehouseId}`, s._max.createdAt]));
    const limit = now.getTime() - q.days * DAY;
    const groups = new Map<string, { layer: (typeof layers)[number]; quantity: number; value: number; oldest: Date }>();
    for (const l of layers) {
      const key = `${l.productId}:${l.warehouseId}`;
      const sold = lastSale.get(key);
      if (l.receivedAt.getTime() > limit || (sold && sold.getTime() > limit)) continue;
      const g = groups.get(key) ?? { layer: l, quantity: 0, value: 0, oldest: l.receivedAt };
      g.quantity += Number(l.remainingQty);
      g.value += Number(l.remainingQty) * Number(l.unitCost);
      if (l.receivedAt < g.oldest) g.oldest = l.receivedAt;
      groups.set(key, g);
    }
    const rows = [...groups].map(([key, g]) => ({
      sku: g.layer.product.sku, product: g.layer.product.name, warehouse: g.layer.warehouse.name, quantity: round4(g.quantity), unit: g.layer.product.unitLabel,
      value: r2(g.value), lastSale: lastSale.get(key)?.toISOString() ?? null, oldest: g.oldest.toISOString(), age: ageInDays(g.oldest, now),
    }));
    rows.sort((a, b) => b.value - a.value);
    return {
      key: 'dead-stock',
      title: 'Dead stock',
      filters: [...filters, { label: 'No sale for', value: `${q.days} days` }],
      notes: ['Units that arrived before the period started, in a warehouse that dispatched none of that product during the period. An empty "Last sale" means never sold there.'],
      columns: [
        text('sku', 'SKU'), text('product', 'Product'), text('warehouse', 'Warehouse'), number('quantity', 'Quantity'), text('unit', 'Unit'), money('value', 'Value (FIFO)'),
        { key: 'lastSale', label: 'Last sale', type: 'date' }, { key: 'oldest', label: 'Oldest receipt', type: 'date' }, number('age', 'Age in days'),
      ],
      rows,
      totals: { value: total(rows, 'value') },
    };
  }

  async profitability(q: ProfitabilityReportQuery): Promise<ReportInput> {
    const range = dhakaRange(q.from, q.to);
    const [filters, entries] = await Promise.all([
      this.filters(q),
      this.tenant.db.cogsEntry.findMany({
        where: { ...(q.warehouseId ? { warehouseId: q.warehouseId } : {}), ...(range ? { createdAt: range } : {}) },
        select: {
          revenue: true, fifoCost: true, wacCost: true,
          product: { select: { sku: true, name: true, category: { select: { name: true } } } },
          warehouse: { select: { name: true } }, salesOrder: { select: { customerName: true } },
        },
      }),
    ]);
    const by = q.groupBy as 'product' | 'category' | 'customer' | 'warehouse';
    const groups = new Map<string, { revenue: number; fifo: number; wac: number }>();
    for (const e of entries) {
      const name = {
        product: `${e.product.name} (${e.product.sku})`, category: e.product.category?.name ?? 'No category',
        customer: e.salesOrder.customerName || 'No customer name', warehouse: e.warehouse.name,
      }[by];
      const g = groups.get(name) ?? { revenue: 0, fifo: 0, wac: 0 };
      g.revenue += Number(e.revenue);
      g.fifo += Number(e.fifoCost);
      g.wac += Number(e.wacCost);
      groups.set(name, g);
    }
    const line = (g: { revenue: number; fifo: number; wac: number }) => ({
      revenue: r2(g.revenue), fifo: r2(g.fifo), profit: r2(g.revenue - g.fifo), margin: percent(g.revenue - g.fifo, g.revenue), wac: r2(g.wac), profitWac: r2(g.revenue - g.wac),
    });
    const rows = [...groups].map(([group, g]) => ({ group, ...line(g) })).sort((a, b) => b.profit - a.profit || a.group.localeCompare(b.group));
    const all = [...groups.values()].reduce((s, g) => ({ revenue: s.revenue + g.revenue, fifo: s.fifo + g.fifo, wac: s.wac + g.wac }), { revenue: 0, fifo: 0, wac: 0 });
    return {
      key: 'profitability',
      title: `Profitability by ${q.groupBy}`,
      filters,
      notes: ['Net sales = dispatched sales - customer returns. Gross profit = net sales - cost of goods sold. Margin uses FIFO cost.'],
      columns: [
        text('group', { product: 'Product', category: 'Category', customer: 'Customer', warehouse: 'Warehouse' }[by]), money('revenue', 'Net sales'), money('fifo', 'COGS (FIFO)'),
        money('profit', 'Gross profit (FIFO)'), { key: 'margin', label: 'Margin', type: 'percent' }, money('wac', 'COGS (WAC)'), money('profitWac', 'Gross profit (WAC)'),
      ],
      rows,
      totals: line(all),
    };
  }

  private layersOnHand(warehouseId?: string) {
    return this.tenant.db.costLayer.findMany({
      where: { remainingQty: { gt: 0 }, ...(warehouseId ? { warehouseId } : {}) },
      select: {
        productId: true, warehouseId: true, remainingQty: true, unitCost: true, receivedAt: true,
        product: { select: { sku: true, name: true, unitLabel: true } }, warehouse: { select: { name: true } },
      },
    });
  }

  private dateFilters(q: { from?: string; to?: string }) {
    return [...(q.from ? [{ label: 'From', value: q.from }] : []), ...(q.to ? [{ label: 'To', value: q.to }] : [])];
  }

  private async filters(q: { from?: string; to?: string; warehouseId?: string }) {
    const warehouse = q.warehouseId ? await requireWarehouse(this.tenant.db, q.warehouseId) : null;
    return [...this.dateFilters(q), { label: 'Warehouse', value: warehouse?.name ?? 'All' }];
  }
}
