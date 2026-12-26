import type { INestApplication } from '@nestjs/common';
import type { PrismaClient } from '../src/generated/prisma/client.js';
import { DEMO_PASSWORD, seedDemo } from '../src/modules/platform/onboarding/seed-demo.js';
import { createTestApp, TestClient } from './support/app.js';
import { createTestPrisma, resetDatabase } from './support/db.js';

/** Part B (Member 2): SKU, units, in transit, reports, rollback. The tests build on each other. */
describe('Inventory extras (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaClient;
  let main: string, branch: string, soap: string, milk: string;
  const as: Record<string, TestClient> = {};
  const DAY = 86_400_000;

  const stock = async (productId: string, warehouseId: string, quality = 'AVAILABLE') =>
    Number((await prisma.stockBalance.findFirst({ where: { productId, warehouseId, quality: quality as never } }))?.quantity ?? 0);
  const row = (rows: Record<string, unknown>[], match: Record<string, unknown>) =>
    rows.find((r) => Object.entries(match).every(([k, v]) => r[k] === v));

  beforeAll(async () => {
    prisma = createTestPrisma();
    await resetDatabase(prisma);
    await seedDemo(prisma);
    app = await createTestApp();
    for (const [key, email] of [
      ['inventory', 'inventory@dhakatraders.test'], ['warehouse', 'warehouse@dhakatraders.test'], ['sales', 'sales@dhakatraders.test'],
      ['procurement', 'procurement@dhakatraders.test'], ['auditor', 'auditor@dhakatraders.test'], ['ctg', 'owner@ctgwholesale.test'],
    ] as const) {
      as[key] = new TestClient(app);
      await as[key].login(email, DEMO_PASSWORD);
    }
    main = (await as.inventory!.post('/inventory/warehouses', { name: 'Main', code: 'M' })).body.id;
    branch = (await as.inventory!.post('/inventory/warehouses', { name: 'Branch', code: 'B' })).body.id;
  });
  afterAll(async () => {
    await app.close();
    await prisma.$disconnect();
  });

  describe('SKU', () => {
    it('is made from the category and name when the field is empty; a typed SKU is kept', async () => {
      const cat = await as.inventory!.post('/inventory/products/categories', { name: 'Toiletries' });
      const auto = await as.inventory!.post('/inventory/products', { name: 'Soap bar', sku: '', categoryId: cat.body.id });
      expect(auto.status).toBe(201);
      expect(auto.body.sku).toBe('TOI-SOA-0001');
      soap = auto.body.id;
      const typed = await as.inventory!.post('/inventory/products', { name: 'UHT milk', sku: ' MILK-1L ', hasExpiry: true, hasBatch: true });
      expect(typed.body.sku).toBe('MILK-1L');
      milk = typed.body.id;
      const used = await as.inventory!.post('/inventory/products', { name: 'Other', sku: 'MILK-1L' });
      expect(used.status).toBe(409);
      expect(used.body.error).toMatchObject({ code: 'SKU_TAKEN', fields: { sku: expect.any(String) } });
      expect((await as.inventory!.patch(`/inventory/products/${soap}`, { sku: 'MILK-1L' })).status).toBe(409);
    });
    it('stays unique when 8 products with the same name are created at once', async () => {
      const res = await Promise.all(Array.from({ length: 8 }, () => as.inventory!.post('/inventory/products', { name: 'Biscuit' })));
      expect(res.map((r) => r.status)).toEqual(Array(8).fill(201));
      expect(res.map((r) => r.body.sku as string).sort((a, b) => a.localeCompare(b))).toEqual(Array.from({ length: 8 }, (_, i) => `GEN-BIS-000${i + 1}`));
    });
    it('the same typed SKU at once is kept only once', async () => {
      const res = await Promise.all([1, 2, 3].map(() => as.inventory!.post('/inventory/products', { name: 'Twin', sku: 'TWIN' })));
      expect(res.map((r) => r.status).sort((a, b) => a - b)).toEqual([201, 409, 409]);
    });
    it('another organization has its own numbers', async () => {
      expect((await as.ctg!.post('/inventory/products', { name: 'Biscuit' })).body.sku).toBe('GEN-BIS-0001');
    });
  });

  it('products can be sorted and the category can be cleared', async () => {
    const desc = await as.inventory!.get('/inventory/products?sort=sku&dir=desc').expect(200);
    const skus = desc.body.items.map((p: { sku: string }) => p.sku);
    expect(skus[0]).toBe('TWIN');
    const cleared = await as.inventory!.patch(`/inventory/products/${soap}`, { categoryId: null });
    expect(cleared.body.categoryId).toBeNull();
  });

  describe('units of measurement', () => {
    it('are set per product; the base unit must be the smallest', async () => {
      const ok = await as.inventory!.put(`/inventory/products/${soap}/units`, { units: [{ name: 'box', factor: 10 }, { name: 'carton', factor: 120 }] });
      expect(ok.status).toBe(200);
      expect(ok.body.units.map((u: { name: string; factor: string }) => [u.name, Number(u.factor)])).toEqual([['box', 10], ['carton', 120]]);
      for (const units of [[{ name: 'half', factor: 0.5 }], [{ name: 'Box', factor: 2 }, { name: 'box', factor: 3 }], [{ name: 'PCS', factor: 5 }]]) {
        expect((await as.inventory!.put(`/inventory/products/${soap}/units`, { units })).status).toBe(400);
      }
      expect((await as.sales!.put(`/inventory/products/${soap}/units`, { units: [] })).status).toBe(403);
      expect((await as.ctg!.put(`/inventory/products/${soap}/units`, { units: [] })).status).toBe(404);
      expect(await prisma.productUnit.count({ where: { productId: soap } })).toBe(2);
    });

    it('purchase in cartons, receive in boxes, sell in boxes: everything is stored in pieces', async () => {
      const supplier = await as.procurement!.post('/procurement/suppliers', { name: 'Soap Ltd' });
      const po = await as.procurement!.post('/procurement/purchase-orders', {
        supplierId: supplier.body.id, warehouseId: main, items: [{ productId: soap, orderedQty: 2, unit: 'carton', unitCost: 30 }],
      });
      expect(Number(po.body.items[0].orderedQty)).toBe(240);
      await as.procurement!.patch(`/procurement/purchase-orders/${po.body.id}/issue`);
      const over = await as.procurement!.post(`/procurement/purchase-orders/${po.body.id}/grn`, { lines: [{ productId: soap, receiveNowQty: 25, unit: 'box' }] });
      expect(over.status).toBe(400);
      const grn = await as.procurement!.post(`/procurement/purchase-orders/${po.body.id}/grn`, { lines: [{ productId: soap, receiveNowQty: 20, unit: 'box' }] });
      expect(grn.status).toBe(201);
      expect(await stock(soap, main)).toBe(200);
      const layer = await prisma.costLayer.findFirstOrThrow({ where: { productId: soap } });
      expect([Number(layer.receivedQty), Number(layer.unitCost)]).toEqual([200, 30]);

      const so = await as.sales!.post('/inventory/sales', { warehouseId: main, customerName: 'Shop A', items: [{ productId: soap, quantityOrdered: 3, unit: 'box', unitPrice: 50 }] });
      expect(Number(so.body.items[0].quantityOrdered)).toBe(30);
      await as.sales!.patch(`/inventory/sales/${so.body.id}/fulfill`, { items: [{ salesOrderItemId: so.body.items[0].id, quantityDispatched: 30 }] });
      expect(await stock(soap, main)).toBe(170);
      const wrong = await as.sales!.post('/inventory/sales', { warehouseId: main, items: [{ productId: milk, quantityOrdered: 1, unit: 'carton', unitPrice: 5 }] });
      expect(wrong.status).toBe(400);
    });

    it('a large adjustment is measured in base units and approved in base units', async () => {
      const one = await as.inventory!.post('/inventory/stock/adjust', { productId: soap, warehouseId: main, quantityChange: 1, unit: 'box', note: 'found' });
      expect(one.status).toBe(200);
      expect(await stock(soap, main)).toBe(180);
      const big = await as.inventory!.post('/inventory/stock/adjust', { productId: soap, warehouseId: main, quantityChange: 1, unit: 'carton', note: 'found a carton' });
      expect(big.status).toBe(202);
      expect(big.body.summary).toContain('120 pcs');
      expect(await stock(soap, main)).toBe(180);
      // The generic approval form cannot smuggle in a unit that would be ignored.
      const generic = await as.inventory!.post('/approvals', {
        type: 'stock.adjust.large', reason: 'try with unit', payload: { productId: soap, warehouseId: main, quantityChange: 1, unit: 'carton' },
      });
      expect(generic.status).toBe(400);
    });

    it('the base unit is fixed once there is stock history; a stock count accepts bigger units', async () => {
      const res = await as.inventory!.patch(`/inventory/products/${soap}`, { unitLabel: 'carton' });
      expect(res.body.error.code).toBe('BASE_UNIT_IN_USE');
      const count = await as.inventory!.post('/inventory/reconciliation', { warehouseId: main, lines: [{ productId: soap, countedQuantity: 18, unit: 'box' }] });
      expect(Number(count.body.lines[0].variance)).toBe(0);
    });
  });

  it('in transit: dispatched goods are their own quantity until they arrive', async () => {
    const tr = await as.warehouse!.post('/inventory/transfers', { fromWarehouseId: main, toWarehouseId: branch, items: [{ productId: soap, quantityRequested: 5, unit: 'box' }] });
    expect(tr.status).toBe(201);
    expect((await as.inventory!.get('/inventory/stock/in-transit').expect(200)).body).toEqual([]);
    await as.inventory!.patch(`/inventory/transfers/${tr.body.id}/approve`);
    await as.warehouse!.patch(`/inventory/transfers/${tr.body.id}/dispatch`);
    expect([await stock(soap, main), await stock(soap, branch)]).toEqual([130, 0]);
    expect((await as.inventory!.get(`/inventory/stock/in-transit?warehouseId=${branch}`)).body).toMatchObject([{ inTransit: 50, dispatched: 50, received: 0 }]);

    const lines = { items: [{ transferItemId: tr.body.items[0].id, quantityReceived: 20 }] };
    await as.warehouse!.patch(`/inventory/transfers/${tr.body.id}/receive`, lines);
    expect((await as.inventory!.get('/inventory/stock/in-transit')).body[0]).toMatchObject({ inTransit: 30, received: 20 });
    expect((await as.ctg!.get('/inventory/stock/in-transit')).body).toEqual([]);

    const closed = await as.inventory!.patch(`/inventory/warehouses/${branch}/deactivate`);
    expect(closed.status).toBe(409);

    const summary = await as.inventory!.get('/inventory/reports/summary').expect(200);
    expect(row(summary.body.rows, { product: 'Soap bar', warehouse: 'Branch' })).toMatchObject({ available: 20, inTransit: 30, onHand: 20, received: 20 });
    expect(row(summary.body.rows, { product: 'Soap bar', warehouse: 'Main' })).toMatchObject({ available: 130, inTransit: 0, received: 210, issued: 80 });
  });

  describe('reports', () => {
    const today = () => new Date(Date.now() + 6 * 3600_000).toISOString().slice(0, 10);

    it('sales: by product, customer and day, with filters and CSV of the same numbers', async () => {
      const byProduct = await as.sales!.get(`/inventory/reports/sales?from=${today()}&to=${today()}`).expect(200);
      expect(byProduct.body.rows).toEqual([{ group: 'Soap bar (TOI-SOA-0001)', orders: 1, sold: 30, returned: 0, revenue: 1500, refunds: 0, net: 1500 }]);
      expect((await as.sales!.get('/inventory/reports/sales?groupBy=customer')).body.rows[0].group).toBe('Shop A');
      expect((await as.sales!.get('/inventory/reports/sales?groupBy=day')).body.rows[0].group).toBe(today());
      expect((await as.sales!.get(`/inventory/reports/sales?warehouseId=${branch}`)).body.rows).toEqual([]);
      expect((await as.sales!.get('/inventory/reports/sales?to=2020-01-01')).body.rows).toEqual([]);
      const csv = await as.sales!.get('/inventory/reports/sales/export').expect(200);
      expect(csv.headers['content-type']).toContain('text/csv');
      expect(csv.text).toContain('Soap bar (TOI-SOA-0001),1,30,0,1500,0,1500');
      expect((await as.sales!.get('/inventory/reports/sales?from=2026-02-01&to=2026-01-01')).status).toBe(400);
    });

    it('expiry: expired and near-expiry batches, the most urgent first', async () => {
      const org = (await prisma.product.findUniqueOrThrow({ where: { id: milk } })).organizationId;
      for (const [batchNumber, days, qty] of [['LATE', 200, 7], ['SOON', 10, 5], ['OLD', -2, 3]] as const) {
        const expiresAt = new Date(Date.now() + days * DAY);
        const batch = await prisma.productBatch.create({ data: { organizationId: org, productId: milk, batchNumber, expiresAt } });
        await prisma.costLayer.create({
          data: { organizationId: org, productId: milk, warehouseId: main, batchId: batch.id, expiresAt, receivedQty: qty, remainingQty: qty, unitCost: 90 },
        });
      }
      await prisma.stockBalance.create({ data: { organizationId: org, productId: milk, warehouseId: main, quality: 'AVAILABLE', quantity: 15 } });
      const batches = async (query: string) =>
        (await as.warehouse!.get(`/inventory/reports/expiry${query}`).expect(200)).body.rows.map((r: { batch: string; status: string }) => `${r.batch}:${r.status}`);
      expect(await batches('')).toEqual(['OLD:Expired', 'SOON:Near expiry']);
      expect(await batches('?days=5')).toEqual(['OLD:Expired']);
      expect(await batches('?status=all')).toEqual(['OLD:Expired', 'SOON:Near expiry', 'LATE:OK']);
      expect(await batches('?status=near&days=365')).toEqual(['SOON:Near expiry', 'LATE:Near expiry']);
      expect(await batches(`?warehouseId=${branch}`)).toEqual([]);
      expect((await as.warehouse!.get('/inventory/reports/expiry/export')).text).toContain('OLD');
      expect((await as.warehouse!.get('/inventory/reports/summary/export')).text).toContain('In transit');
    });

    it('need the right permission and never show another organization', async () => {
      expect((await as.procurement!.get('/inventory/reports/sales')).status).toBe(403);
      expect((await as.auditor!.get('/inventory/reports/sales')).status).toBe(200);
      expect((await as.ctg!.get('/inventory/reports/expiry?status=all')).body.rows).toEqual([]);
      expect((await as.ctg!.get(`/inventory/reports/summary?warehouseId=${main}`)).status).toBe(404);
      const text = JSON.stringify((await as.ctg!.get('/inventory/reports/summary')).body);
      expect(text).not.toContain('Soap');
    });
  });

  it('rollback on PostgreSQL: when the second line fails, no order, reservation or number is kept', async () => {
    const before = [await stock(soap, main), await stock(soap, main, 'RESERVED'), await prisma.salesOrder.count()];
    // Soap is there; of the milk only 12 units are not expired.
    const items = [{ productId: soap, quantityOrdered: 10, unitPrice: 50 }, { productId: milk, quantityOrdered: 13, unitPrice: 100 }];
    const failed = await as.sales!.post('/inventory/sales', { warehouseId: main, items });
    expect(failed.body.error.code).toBe('INSUFFICIENT_STOCK');
    expect([await stock(soap, main), await stock(soap, main, 'RESERVED'), await prisma.salesOrder.count()]).toEqual(before);
  });

  it('warehouse: read, rename, used code, close when empty', async () => {
    const extra = await as.inventory!.post('/inventory/warehouses', { name: 'Extra', code: 'E', address: 'Uttara' });
    expect((await as.inventory!.get(`/inventory/warehouses/${extra.body.id}`)).body).toMatchObject({ name: 'Extra', bins: [], stockBalances: [] });
    expect((await as.inventory!.patch(`/inventory/warehouses/${extra.body.id}`, { name: 'Extra 2' })).body.name).toBe('Extra 2');
    expect((await as.inventory!.patch(`/inventory/warehouses/${extra.body.id}`, { code: 'M' })).body.error.code).toBe('WAREHOUSE_CODE_TAKEN');
    expect((await as.ctg!.get(`/inventory/warehouses/${extra.body.id}`)).status).toBe(404);
    expect((await as.inventory!.patch(`/inventory/warehouses/${main}/deactivate`)).body.error.code).toBe('WAREHOUSE_HAS_STOCK');
    expect((await as.inventory!.patch(`/inventory/warehouses/${extra.body.id}/deactivate`)).body.isActive).toBe(false);
    const list = (await as.inventory!.get('/inventory/warehouses')).body.map((w: { code: string }) => w.code);
    expect(list).not.toContain('E');
  });
});
