import type { INestApplication } from '@nestjs/common';
import type { PrismaClient } from '../src/generated/prisma/client.js';
import { DEMO_PASSWORD, seedDemo } from '../src/modules/platform/onboarding/seed-demo.js';
import { createTestApp, TestClient } from './support/app.js';
import { createTestPrisma, resetDatabase } from './support/db.js';

/**
 * INTEGRATION (Members 1 + 2 + 3) over real HTTP, with the demo roles of Dhaka Traders:
 * purchase -> GRN -> stock + cost layers -> sale -> dispatch -> COGS/profit,
 * transfer, return, count, plus BB-04..BB-13, races and tenant isolation.
 * The tests in this file build on each other and run in order.
 */
describe('Integration: full chain across the three modules (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaClient;
  let dhaka: string;
  const as: Record<string, TestClient> = {};

  const ids = {} as Record<
    'main' | 'branch' | 'rice' | 'milk' | 'last' | 'supplier' | 'po1' | 'po2' | 'so1' | 'so1Line' | 'transfer',
    string
  >;

  const login = async (key: string, email: string) => {
    as[key] = new TestClient(app);
    await as[key].login(email, DEMO_PASSWORD);
  };
  const stockOf = async (productId: string, warehouseId: string, quality = 'AVAILABLE') =>
    Number((await prisma.stockBalance.findFirst({ where: { productId, warehouseId, quality: quality as never } }))?.quantity ?? 0);

  /** Buys `qty` of a product through a PO + full GRN (procurement officer). */
  const buy = async (productId: string, qty: number, unitCost: number, extra: Record<string, unknown> = {}) => {
    const po = await as.procurement!.post('/procurement/purchase-orders', {
      supplierId: ids.supplier,
      warehouseId: ids.main,
      items: [{ productId, orderedQty: qty, unitCost }],
    });
    expect(po.status).toBe(201);
    expect((await as.procurement!.patch(`/procurement/purchase-orders/${po.body.id}/issue`)).status).toBe(200);
    const grn = await as.procurement!.post(`/procurement/purchase-orders/${po.body.id}/grn`, {
      lines: [{ productId, receiveNowQty: qty, ...extra }],
    });
    expect(grn.status).toBe(201);
    return po.body.id as string;
  };

  beforeAll(async () => {
    prisma = createTestPrisma();
    await resetDatabase(prisma);
    await seedDemo(prisma);
    app = await createTestApp();
    dhaka = (await prisma.organization.findUniqueOrThrow({ where: { email: 'info@dhakatraders.test' } })).id;
    for (const role of ['owner', 'inventory', 'warehouse', 'procurement', 'sales', 'finance', 'auditor']) {
      await login(role, `${role}@dhakatraders.test`);
    }
    await login('ctg', 'owner@ctgwholesale.test');
  });

  afterAll(async () => {
    await app.close();
    await prisma.$disconnect();
  });

  it('setup: inventory manager adds warehouses and products; procurement adds a supplier', async () => {
    const main = await as.inventory!.post('/inventory/warehouses', { name: 'Tejgaon Main', code: 'TEJ' });
    const branch = await as.inventory!.post('/inventory/warehouses', { name: 'Mirpur Branch', code: 'MIR' });
    expect([main.status, branch.status]).toEqual([201, 201]);
    ids.main = main.body.id;
    ids.branch = branch.body.id;

    const cat = await as.inventory!.post('/inventory/products/categories', { name: 'Grocery' });
    expect(cat.status).toBe(201);
    expect((await as.inventory!.get('/inventory/products/categories').expect(200)).body.items).toHaveLength(1);

    const rice = await as.inventory!.post('/inventory/products', {
      sku: 'RICE-25', name: 'Miniket rice 25 kg', categoryId: cat.body.id, minStockLevel: 60, maxStockLevel: 300,
    });
    const milk = await as.inventory!.post('/inventory/products', { sku: 'MILK-1L', name: 'UHT milk 1 L', hasExpiry: true, hasBatch: true });
    const last = await as.inventory!.post('/inventory/products', { sku: 'LAST-1', name: 'Last unit item' });
    expect([rice.status, milk.status, last.status]).toEqual([201, 201, 201]);
    ids.rice = rice.body.id;
    ids.milk = milk.body.id;
    ids.last = last.body.id;

    const supplier = await as.procurement!.post('/procurement/suppliers', { name: 'Bengal Rice Mills', phone: '01700000000' });
    expect(supplier.status).toBe(201);
    ids.supplier = supplier.body.id;
    const dup = await as.procurement!.post('/procurement/suppliers', { name: 'Bengal Rice Mills' });
    expect(dup.status).toBe(409);
  });

  it('BB-04: actions without the needed permission are refused (403)', async () => {
    expect((await as.sales!.post('/procurement/suppliers', { name: 'X' })).status).toBe(403);
    expect((await as.procurement!.post('/inventory/products', { sku: 'NOPE', name: 'Nope' })).status).toBe(403);
    expect((await as.procurement!.get('/finance/valuation')).status).toBe(403);
    expect((await as.sales!.post('/inventory/stock/adjust', { productId: ids.rice, warehouseId: ids.main, quantityChange: 5 })).status).toBe(403);
    expect((await as.auditor!.post('/inventory/warehouses', { name: 'A', code: 'A' })).status).toBe(403);
    // Read-only roles can still read.
    expect((await as.auditor!.get('/finance/valuation')).status).toBe(200);
    expect(await prisma.supplier.count({ where: { organizationId: dhaka } })).toBe(1);
  });

  it('BB-05: partial goods receipt adds only the received quantity; over-receipt and a used GRN number are refused', async () => {
    const po = await as.procurement!.post('/procurement/purchase-orders', {
      supplierId: ids.supplier,
      warehouseId: ids.main,
      items: [{ productId: ids.rice, orderedQty: 100, unitCost: 100 }],
    });
    expect(po.status).toBe(201);
    expect(po.body.poNumber).toMatch(/^PO-\d{4}-00001$/);
    ids.po1 = po.body.id;

    // A draft cannot receive goods yet.
    expect((await as.procurement!.post(`/procurement/purchase-orders/${ids.po1}/grn`, { lines: [{ productId: ids.rice, receiveNowQty: 1 }] })).status).toBe(409);
    expect((await as.procurement!.patch(`/procurement/purchase-orders/${ids.po1}/issue`)).status).toBe(200);

    const first = await as.procurement!.post(`/procurement/purchase-orders/${ids.po1}/grn`, {
      grnNumber: 'GRN-A1',
      lines: [{ productId: ids.rice, receiveNowQty: 60 }],
    });
    expect(first.status).toBe(201);
    expect(first.body.updatedPoStatus).toBe('PARTIAL');
    expect(await stockOf(ids.rice, ids.main)).toBe(60);

    const over = await as.procurement!.post(`/procurement/purchase-orders/${ids.po1}/grn`, { lines: [{ productId: ids.rice, receiveNowQty: 41 }] });
    expect(over.status).toBe(400);
    const usedNumber = await as.procurement!.post(`/procurement/purchase-orders/${ids.po1}/grn`, {
      grnNumber: 'GRN-A1',
      lines: [{ productId: ids.rice, receiveNowQty: 10 }],
    });
    expect(usedNumber.status).toBe(409);
    expect(await stockOf(ids.rice, ids.main)).toBe(60);

    const rest = await as.procurement!.post(`/procurement/purchase-orders/${ids.po1}/grn`, { lines: [{ productId: ids.rice, receiveNowQty: 40 }] });
    expect(rest.status).toBe(201);
    expect(rest.body.updatedPoStatus).toBe('COMPLETED');
    expect(await stockOf(ids.rice, ids.main)).toBe(100);
    // A completed PO cannot be cancelled.
    expect((await as.procurement!.patch(`/procurement/purchase-orders/${ids.po1}/cancel`)).status).toBe(409);
  });

  it('second receipt at a higher price: average cost becomes ৳110 (brief example)', async () => {
    ids.po2 = await buy(ids.rice, 100, 120);
    const product = await prisma.product.findUniqueOrThrow({ where: { id: ids.rice } });
    expect(Number(product.avgCostPerUnit)).toBe(110);
    expect(await stockOf(ids.rice, ids.main)).toBe(200);
    const layers = await prisma.costLayer.findMany({ where: { productId: ids.rice }, orderBy: { receivedAt: 'asc' } });
    expect(layers.map((l) => [Number(l.remainingQty), Number(l.unitCost)])).toEqual([[60, 100], [40, 100], [100, 120]]);
  });

  it('BB-06: an order above available stock is refused, or reserved in part with a documented backorder', async () => {
    const tooMuch = await as.sales!.post('/inventory/sales', {
      warehouseId: ids.main,
      customerName: 'Shop A',
      items: [{ productId: ids.rice, quantityOrdered: 250, unitPrice: 200 }],
    });
    expect(tooMuch.status).toBe(409);
    expect(tooMuch.body.error.code).toBe('INSUFFICIENT_STOCK');
    expect(await stockOf(ids.rice, ids.main, 'RESERVED')).toBe(0);

    const back = await as.sales!.post('/inventory/sales', {
      warehouseId: ids.main,
      customerName: 'Shop A',
      allowBackorder: true,
      items: [{ productId: ids.rice, quantityOrdered: 250, unitPrice: 200 }],
    });
    expect(back.status).toBe(201);
    expect(Number(back.body.items[0].quantityReserved)).toBe(200);
    expect(Number(back.body.items[0].quantityBackordered)).toBe(50);
    // Allocating before new stock arrives reserves nothing more; cancel gives the reservation back.
    const allocate = await as.sales!.patch(`/inventory/sales/${back.body.id}/allocate`);
    expect(allocate.status).toBe(200);
    expect(Number(allocate.body.items[0].quantityBackordered)).toBe(50);
    expect((await as.warehouse!.patch(`/inventory/sales/${back.body.id}/allocate`)).status).toBe(403);
    expect((await as.sales!.patch(`/inventory/sales/${back.body.id}/cancel`)).status).toBe(200);
    expect(await stockOf(ids.rice, ids.main)).toBe(200);
    expect(await stockOf(ids.rice, ids.main, 'RESERVED')).toBe(0);
  });

  it('sale of 150: reserve, dispatch in two parts, FIFO COGS ৳16,000 and WAC COGS ৳16,500', async () => {
    const so = await as.sales!.post('/inventory/sales', {
      warehouseId: ids.main,
      customerName: 'Shop B',
      items: [{ productId: ids.rice, quantityOrdered: 150, unitPrice: 200 }],
    });
    expect(so.status).toBe(201);
    ids.so1 = so.body.id;
    ids.so1Line = so.body.items[0].id;
    expect(await stockOf(ids.rice, ids.main)).toBe(50);
    expect(await stockOf(ids.rice, ids.main, 'RESERVED')).toBe(150);

    const part = await as.sales!.patch(`/inventory/sales/${ids.so1}/fulfill`, { items: [{ salesOrderItemId: ids.so1Line, quantityDispatched: 100 }] });
    expect(part.status).toBe(200);
    expect(part.body.status).toBe('PARTIALLY_FULFILLED');
    const over = await as.sales!.patch(`/inventory/sales/${ids.so1}/fulfill`, { items: [{ salesOrderItemId: ids.so1Line, quantityDispatched: 51 }] });
    expect(over.status).toBe(409);
    const rest = await as.sales!.patch(`/inventory/sales/${ids.so1}/fulfill`, { items: [{ salesOrderItemId: ids.so1Line, quantityDispatched: 50 }] });
    expect(rest.body.status).toBe('FULFILLED');
    expect(await stockOf(ids.rice, ids.main, 'RESERVED')).toBe(0);

    const cogs = await prisma.cogsEntry.aggregate({ where: { salesOrderId: ids.so1 }, _sum: { fifoCost: true, wacCost: true, revenue: true } });
    expect(Number(cogs._sum.fifoCost)).toBe(16000);
    expect(Number(cogs._sum.wacCost)).toBe(16500);
    expect(Number(cogs._sum.revenue)).toBe(30000);
  });

  it('BB-10: valuation shows FIFO and WAC side by side with distinct values; profit report matches', async () => {
    const val = await as.finance!.get('/finance/valuation').expect(200);
    const row = val.body.items.find((i: { productId: string }) => i.productId === ids.rice);
    expect(row).toMatchObject({ quantity: 50, fifoValue: 6000, wacValue: 5500, difference: 500 });

    const profit = await as.finance!.get('/finance/profit').expect(200);
    expect(profit.body.totals).toMatchObject({ revenue: 30000, fifoCogs: 16000, wacCogs: 16500, grossProfitFifo: 14000, grossProfitWac: 13500 });
    expect((await as.finance!.get('/finance/profit?from=2026-02-01&to=2026-01-01')).status).toBe(400);
  });

  it('BB-07: stock at or below the minimum gives a low-stock signal and a reorder suggestion', async () => {
    const low = await as.inventory!.get('/inventory/stock/low-stock').expect(200);
    expect(low.body.map((p: { id: string }) => p.id)).toContain(ids.rice);
    const suggestions = await as.procurement!.get('/procurement/reorder-suggestions').expect(200);
    const s = suggestions.body.items.find((i: { productId: string }) => i.productId === ids.rice);
    expect(s).toMatchObject({ available: 50, minStockLevel: 60, pendingPoQty: 0, suggestedQty: 250 });
    const dash = await as.owner!.get('/dashboard').expect(200);
    expect(dash.body.widgets.inventory.lowStockCount).toBeGreaterThanOrEqual(1);
    expect(dash.body.widgets.finance.grossProfit30Days).toBe(14000);
    // A sales manager has no finance.read: that widget is not sent at all.
    const salesDash = await as.sales!.get('/dashboard').expect(200);
    expect(salesDash.body.widgets.finance).toBeNull();
  });

  it('transfer: requester cannot approve; dispatch moves layers; partial receipt; close short with a note', async () => {
    const t = await as.warehouse!.post('/inventory/transfers', {
      fromWarehouseId: ids.main,
      toWarehouseId: ids.branch,
      items: [{ productId: ids.rice, quantityRequested: 30 }],
    });
    expect(t.status).toBe(201);
    ids.transfer = t.body.id;
    const self = await as.warehouse!.patch(`/inventory/transfers/${ids.transfer}/approve`);
    expect(self.status).toBe(403);
    expect((await as.inventory!.patch(`/inventory/transfers/${ids.transfer}/approve`)).status).toBe(200);

    const [d1, d2] = await Promise.all([
      as.warehouse!.patch(`/inventory/transfers/${ids.transfer}/dispatch`),
      as.warehouse!.patch(`/inventory/transfers/${ids.transfer}/dispatch`),
    ]);
    expect([d1.status, d2.status].sort((x, y) => x - y)).toEqual([200, 409]);
    expect(await stockOf(ids.rice, ids.main)).toBe(20);

    const itemId = t.body.items[0].id;
    const r1 = await as.warehouse!.patch(`/inventory/transfers/${ids.transfer}/receive`, { items: [{ transferItemId: itemId, quantityReceived: 20 }] });
    expect(r1.body.status).toBe('PARTIALLY_RECEIVED');
    expect(await stockOf(ids.rice, ids.branch)).toBe(20);
    const tooMany = await as.warehouse!.patch(`/inventory/transfers/${ids.transfer}/receive`, { items: [{ transferItemId: itemId, quantityReceived: 11 }] });
    expect(tooMany.status).toBe(409);
    expect((await as.warehouse!.patch(`/inventory/transfers/${ids.transfer}/close-short`, { note: '' })).status).toBe(400);
    const closed = await as.warehouse!.patch(`/inventory/transfers/${ids.transfer}/close-short`, { note: '10 bags torn in the truck' });
    expect(closed.body.status).toBe('CLOSED_SHORT');
    expect(Number(closed.body.items[0].quantityDiscrepancy)).toBe(10);

    // Layers at the branch keep the original cost (oldest first: the ৳120 layer is what was left).
    const branchLayers = await prisma.costLayer.findMany({ where: { warehouseId: ids.branch } });
    expect(branchLayers.reduce((s, l) => s + Number(l.remainingQty), 0)).toBe(20);
    expect(branchLayers.every((l) => Number(l.unitCost) === 120 && l.source === 'TRANSFER_IN')).toBe(true);
  });

  it('return: limited to what was dispatched; restock goes back at the sold cost and reverses revenue and COGS', async () => {
    const tooMany = await as.sales!.post('/inventory/returns', {
      salesOrderId: ids.so1,
      items: [{ salesOrderItemId: ids.so1Line, quantityReturned: 151 }],
    });
    expect(tooMany.status).toBe(409);
    expect(tooMany.body.error.code).toBe('OVER_RETURN');

    const ret = await as.sales!.post('/inventory/returns', { salesOrderId: ids.so1, items: [{ salesOrderItemId: ids.so1Line, quantityReturned: 10 }] });
    expect(ret.status).toBe(201);
    expect(ret.body.returnNumber).toMatch(/^RET-\d{4}-00001$/);
    const inspected = await as.warehouse!.patch(`/inventory/returns/${ret.body.id}/inspect`, {
      items: [{ returnItemId: ret.body.items[0].id, disposition: 'AVAILABLE' }],
    });
    expect(inspected.status).toBe(200);
    expect(inspected.body.status).toBe('RESTOCKED');
    expect(await stockOf(ids.rice, ids.main)).toBe(30);
    const back = await prisma.costLayer.findFirstOrThrow({ where: { productId: ids.rice, source: 'RETURN' } });
    expect(Number(back.unitCost)).toBe(100);
    const entry = await prisma.cogsEntry.findFirstOrThrow({ where: { salesOrderId: ids.so1, kind: 'RETURN' } });
    expect([Number(entry.revenue), Number(entry.fifoCost), Number(entry.wacCost)]).toEqual([-2000, -1000, -1100]);

    const again = await as.warehouse!.patch(`/inventory/returns/${ret.body.id}/inspect`, {
      items: [{ returnItemId: ret.body.items[0].id, disposition: 'AVAILABLE' }],
    });
    expect(again.status).toBe(409);
  });

  it('stock count: the counter cannot approve their own count; approval adjusts stock and layers', async () => {
    const count = await as.inventory!.post('/inventory/reconciliation', {
      warehouseId: ids.main,
      lines: [{ productId: ids.rice, countedQuantity: 28, note: 'two bags missing' }],
    });
    expect(count.status).toBe(201);
    expect(Number(count.body.lines[0].variance)).toBe(-2);
    expect((await as.inventory!.patch(`/inventory/reconciliation/${count.body.id}/approve`)).status).toBe(403);
    const ok = await as.warehouse!.patch(`/inventory/reconciliation/${count.body.id}/approve`);
    expect(ok.status).toBe(200);
    expect(await stockOf(ids.rice, ids.main)).toBe(28);
    const audit = await prisma.auditLog.findFirst({ where: { organizationId: dhaka, action: 'stock.count.approve', outcome: 'SUCCESS' } });
    expect(audit).not.toBeNull();
  });

  it('BB-12: invalid stock adjustments are refused with a clear reason', async () => {
    const zero = await as.inventory!.post('/inventory/stock/adjust', { productId: ids.rice, warehouseId: ids.main, quantityChange: 0 });
    expect(zero.status).toBe(400);
    expect(zero.body.error.fields.quantityChange).toBeTruthy();
    const badId = await as.inventory!.post('/inventory/stock/adjust', { productId: 'not-a-uuid', warehouseId: ids.main, quantityChange: 1 });
    expect(badId.status).toBe(400);
    const below = await as.inventory!.post('/inventory/stock/adjust', { productId: ids.rice, warehouseId: ids.main, quantityChange: -1000 });
    expect(below.status).toBe(409);
    expect(below.body.error.code).toBe('INSUFFICIENT_STOCK');
    const plus = await as.inventory!.post('/inventory/stock/adjust', { productId: ids.rice, warehouseId: ids.main, quantityChange: 2, note: 'found' });
    expect(plus.status).toBe(200);
    expect(await stockOf(ids.rice, ids.main)).toBe(30);
  });

  it('BB-11: searching for a product that does not exist returns an empty list (not an error)', async () => {
    const res = await as.inventory!.get('/inventory/products?search=does-not-exist-xyz').expect(200);
    expect(res.body).toMatchObject({ items: [], total: 0 });
    expect((await as.inventory!.get('/inventory/products?pageSize=200')).status).toBe(200);
  });

  it('BB-08: an expired batch cannot be dispatched', async () => {
    const noBatch = await as.procurement!.post('/procurement/purchase-orders', {
      supplierId: ids.supplier,
      warehouseId: ids.main,
      items: [{ productId: ids.milk, orderedQty: 10, unitCost: 90 }],
    });
    await as.procurement!.patch(`/procurement/purchase-orders/${noBatch.body.id}/issue`);
    const refused = await as.procurement!.post(`/procurement/purchase-orders/${noBatch.body.id}/grn`, { lines: [{ productId: ids.milk, receiveNowQty: 10 }] });
    expect(refused.status).toBe(400); // batch and expiry are required for this product
    const future = new Date(Date.now() + 30 * 24 * 3600 * 1000).toISOString();
    const ok = await as.procurement!.post(`/procurement/purchase-orders/${noBatch.body.id}/grn`, {
      lines: [{ productId: ids.milk, receiveNowQty: 10, batchNumber: 'B-77', expiresAt: future }],
    });
    expect(ok.status).toBe(201);

    const so = await as.sales!.post('/inventory/sales', { warehouseId: ids.main, items: [{ productId: ids.milk, quantityOrdered: 5, unitPrice: 120 }] });
    expect(so.status).toBe(201);
    // Time passes: the batch expires before it is shipped.
    await prisma.costLayer.updateMany({ where: { productId: ids.milk }, data: { expiresAt: new Date(Date.now() - 3600_000) } });
    const dispatch = await as.sales!.patch(`/inventory/sales/${so.body.id}/fulfill`, { items: [{ salesOrderItemId: so.body.items[0].id, quantityDispatched: 5 }] });
    expect(dispatch.status).toBe(409);
    expect(dispatch.body.error.code).toBe('EXPIRED_STOCK');
    expect(await stockOf(ids.milk, ids.main, 'RESERVED')).toBe(5);
    // And no new order can reserve the expired units.
    const next = await as.sales!.post('/inventory/sales', { warehouseId: ids.main, items: [{ productId: ids.milk, quantityOrdered: 1, unitPrice: 120 }] });
    expect(next.status).toBe(409);
  });

  it('race: 10 parallel orders for the last unit -> exactly 1 succeeds', async () => {
    await buy(ids.last, 1, 50);
    const results = await Promise.all(
      Array.from({ length: 10 }, (_, i) =>
        as.sales!.post('/inventory/sales', { warehouseId: ids.main, customerName: `C${i}`, items: [{ productId: ids.last, quantityOrdered: 1, unitPrice: 80 }] }),
      ),
    );
    expect(results.filter((r) => r.status === 201)).toHaveLength(1);
    expect(results.filter((r) => r.status === 409)).toHaveLength(9);
    expect(await stockOf(ids.last, ids.main)).toBe(0);
    expect(await stockOf(ids.last, ids.main, 'RESERVED')).toBe(1);
    // Order numbers stayed unique under the race.
    const numbers = await prisma.salesOrder.findMany({ where: { organizationId: dhaka }, select: { orderNumber: true } });
    expect(new Set(numbers.map((n) => n.orderNumber)).size).toBe(numbers.length);
  });

  it('race: the same goods receipt sent twice at once is booked only once', async () => {
    const po = await as.procurement!.post('/procurement/purchase-orders', {
      supplierId: ids.supplier,
      warehouseId: ids.main,
      items: [{ productId: ids.last, orderedQty: 5, unitCost: 50 }],
    });
    await as.procurement!.patch(`/procurement/purchase-orders/${po.body.id}/issue`);
    const body = { lines: [{ productId: ids.last, receiveNowQty: 5 }] };
    const [a, b] = await Promise.all([
      as.procurement!.post(`/procurement/purchase-orders/${po.body.id}/grn`, body),
      as.procurement!.post(`/procurement/purchase-orders/${po.body.id}/grn`, body),
    ]);
    expect([a.status, b.status].sort((x, y) => x - y)).toEqual([201, 409]);
    expect(await stockOf(ids.last, ids.main)).toBe(5);
  });

  it('BB-13: another organization cannot read or change Dhaka data (404, nothing changes)', async () => {
    const ctg = as.ctg!;
    expect((await ctg.get(`/inventory/products/${ids.rice}`)).status).toBe(404);
    expect((await ctg.get(`/procurement/purchase-orders/${ids.po1}`)).status).toBe(404);
    expect((await ctg.get(`/inventory/sales/${ids.so1}`)).status).toBe(404);
    expect((await ctg.patch(`/inventory/transfers/${ids.transfer}/approve`)).status).toBe(404);
    expect((await ctg.patch(`/procurement/purchase-orders/${ids.po2}/cancel`)).status).toBe(404);
    const order = await ctg.post('/inventory/sales', { warehouseId: ids.main, items: [{ productId: ids.rice, quantityOrdered: 1, unitPrice: 1 }] });
    expect(order.status).toBe(404);
    const ret = await ctg.post('/inventory/returns', { salesOrderId: ids.so1, items: [{ salesOrderItemId: ids.so1Line, quantityReturned: 1 }] });
    expect(ret.status).toBe(404);
    expect((await ctg.get('/finance/valuation').expect(200)).body.items).toEqual([]);
    expect((await ctg.get('/procurement/suppliers').expect(200)).body.items).toEqual([]);
    expect(await stockOf(ids.rice, ids.main)).toBe(30);
  });

  it('invariant: for every product and warehouse, cost layers == AVAILABLE + RESERVED', async () => {
    const balances = await prisma.stockBalance.findMany({ where: { organizationId: dhaka, quality: { in: ['AVAILABLE', 'RESERVED'] } } });
    const layers = await prisma.costLayer.findMany({ where: { organizationId: dhaka } });
    const sum = (rows: { productId: string; warehouseId: string }[], qty: (r: never) => number) => {
      const m = new Map<string, number>();
      for (const r of rows) m.set(`${r.productId}:${r.warehouseId}`, (m.get(`${r.productId}:${r.warehouseId}`) ?? 0) + qty(r as never));
      return m;
    };
    const stock = sum(balances, (b: { quantity: unknown }) => Number(b.quantity));
    const cost = sum(layers, (l: { remainingQty: unknown }) => Number(l.remainingQty));
    const keys = new Set([...stock.keys(), ...cost.keys()]);
    expect(keys.size).toBeGreaterThan(0);
    for (const k of keys) expect([k, Math.round((cost.get(k) ?? 0) * 10000)]).toEqual([k, Math.round((stock.get(k) ?? 0) * 10000)]);
  });
});
