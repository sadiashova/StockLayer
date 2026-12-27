import type { INestApplication } from '@nestjs/common';
import type { PrismaClient } from '../src/generated/prisma/client.js';
import { DEMO_PASSWORD, seedDemo } from '../src/modules/platform/onboarding/seed-demo.js';
import { createTestApp, TestClient } from './support/app.js';
import { createTestPrisma, resetDatabase } from './support/db.js';

/** Part C (Member 3): warehouse limits, payments, purchase returns, analysis reports. The tests build on each other. */
describe('Procurement and finance extras (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaClient;
  let org: string, main: string, branch: string, rice: string, oil: string, mills: string, dairy: string;
  const as: Record<string, TestClient> = {};
  const DAY = 86_400_000;
  const today = () => new Date(Date.now() + 6 * 3600_000).toISOString().slice(0, 10);

  const buy = async (supplierId: string, productId: string, qty: number, unitCost: number, daysAgo = 0, warehouseId = main) => {
    const po = await as.procurement!.post('/procurement/purchase-orders', { supplierId, warehouseId, items: [{ productId, orderedQty: qty, unitCost }] });
    await as.procurement!.patch(`/procurement/purchase-orders/${po.body.id}/issue`);
    const grn = await as.procurement!.post(`/procurement/purchase-orders/${po.body.id}/grn`, {
      receivedAt: new Date(Date.now() - daysAgo * DAY).toISOString(), lines: [{ productId, receiveNowQty: qty }],
    });
    expect(grn.status).toBe(201);
    return grn.body.grnId as string;
  };
  const sell = async (productId: string, qty: number, unitPrice: number, dispatch = true) => {
    const so = await as.sales!.post('/inventory/sales', { warehouseId: main, customerName: 'Shop A', items: [{ productId, quantityOrdered: qty, unitPrice }] });
    expect(so.status).toBe(201);
    if (dispatch) await as.sales!.patch(`/inventory/sales/${so.body.id}/fulfill`, { items: [{ salesOrderItemId: so.body.items[0].id, quantityDispatched: qty }] });
    return so.body.id as string;
  };
  const stock = async (productId: string, quality = 'AVAILABLE') =>
    Number((await prisma.stockBalance.findFirst({ where: { productId, warehouseId: main, quality: quality as never } }))?.quantity ?? 0);
  const owed = async (supplierId: string) =>
    (await as.finance!.get('/finance/payables').expect(200)).body.items.find((i: { supplierId: string }) => i.supplierId === supplierId).owed as number;
  const suggestions = async (productId: string) =>
    (await as.procurement!.get('/procurement/reorder-suggestions').expect(200)).body.items.filter((i: { productId: string }) => i.productId === productId);
  const invariant = async () => {
    for (const productId of [rice, oil]) {
      const layers = await prisma.costLayer.aggregate({ where: { productId, warehouseId: main }, _sum: { remainingQty: true } });
      expect(Number(layers._sum.remainingQty ?? 0)).toBe((await stock(productId)) + (await stock(productId, 'RESERVED')));
    }
  };

  beforeAll(async () => {
    prisma = createTestPrisma();
    await resetDatabase(prisma);
    await seedDemo(prisma);
    app = await createTestApp();
    org = (await prisma.organization.findUniqueOrThrow({ where: { email: 'info@dhakatraders.test' } })).id;
    // These amounts are goods only; the same rules WITH tax are tested in tax.e2e-spec.ts.
    await prisma.organizationSettings.update({ where: { organizationId: org }, data: { taxEnabled: false, taxRatePercent: 0 } });
    for (const role of ['owner', 'inventory', 'warehouse', 'procurement', 'sales', 'finance', 'auditor']) {
      as[role] = new TestClient(app);
      await as[role].login(`${role}@dhakatraders.test`, DEMO_PASSWORD);
    }
    as.ctg = new TestClient(app);
    await as.ctg.login('owner@ctgwholesale.test', DEMO_PASSWORD);
    const id = async (client: string, path: string, body: object) => {
      const res = await as[client]!.post(path, body);
      expect(res.status).toBe(201);
      return res.body.id as string;
    };
    main = await id('inventory', '/inventory/warehouses', { name: 'Main', code: 'M' });
    branch = await id('inventory', '/inventory/warehouses', { name: 'Branch', code: 'B' });
    rice = await id('inventory', '/inventory/products', { name: 'Rice', sku: 'RICE', minStockLevel: 60, maxStockLevel: 300 });
    oil = await id('inventory', '/inventory/products', { name: 'Oil', sku: 'OIL' });
    mills = await id('procurement', '/procurement/suppliers', { name: 'Rice Mills' });
    dairy = await id('procurement', '/procurement/suppliers', { name: 'Dairy' });
  });
  afterAll(async () => {
    await app.close();
    await prisma.$disconnect();
  });

  describe('reorder limits per warehouse', () => {
    const rule = (over: object = {}) => ({ productId: rice, warehouseId: branch, minStock: 20, maxStock: 50, ...over });

    it('without a rule the product limits count for all warehouses together', async () => {
      await buy(mills, rice, 100, 100, 100);
      expect(await suggestions(rice)).toEqual([]);
      await sell(rice, 45, 150, false); // reserved: 55 left available
      expect(await suggestions(rice)).toMatchObject([{ warehouseId: null, source: 'PRODUCT_LIMIT', available: 55, reserved: 45, suggestedQty: 245 }]);
    });
    it('a rule counts for its warehouse alone; the others keep the product limits', async () => {
      const saved = await as.inventory!.put('/procurement/reorder-rules', rule());
      expect(saved.status).toBe(200);
      const rows = await suggestions(rice);
      expect(rows).toMatchObject([
        { warehouseName: 'Branch', source: 'WAREHOUSE_RULE', available: 0, minStockLevel: 20, suggestedQty: 50 },
        { warehouseName: 'Other warehouses', source: 'PRODUCT_LIMIT', available: 55, suggestedQty: 245 },
      ]);
      const low = await as.inventory!.get('/inventory/stock/low-stock').expect(200);
      expect(low.body).toHaveLength(2);
      const dash = await as.owner!.get('/dashboard').expect(200);
      expect(dash.body.widgets.inventory.lowStockCount).toBe(2);
    });
    it('goods in transit and open orders lower the suggestion; saving again changes the same rule', async () => {
      const tr = await as.warehouse!.post('/inventory/transfers', { fromWarehouseId: main, toWarehouseId: branch, items: [{ productId: rice, quantityRequested: 5 }] });
      await as.inventory!.patch(`/inventory/transfers/${tr.body.id}/approve`);
      await as.warehouse!.patch(`/inventory/transfers/${tr.body.id}/dispatch`);
      expect((await suggestions(rice))[0]).toMatchObject({ inTransit: 5, suggestedQty: 45 });
      const po = await as.procurement!.post('/procurement/purchase-orders', { supplierId: mills, warehouseId: branch, items: [{ productId: rice, orderedQty: 10, unitCost: 100 }] });
      expect((await suggestions(rice))[0]).toMatchObject({ pendingPoQty: 10, suggestedQty: 35 });
      await as.procurement!.patch(`/procurement/purchase-orders/${po.body.id}/cancel`);
      await as.inventory!.put('/procurement/reorder-rules', rule({ minStock: 10, maxStock: 40 }));
      const rules = await as.procurement!.get('/procurement/reorder-rules').expect(200);
      expect(rules.body.items).toHaveLength(1);
      expect((await suggestions(rice))[0]).toMatchObject({ minStockLevel: 10, suggestedQty: 35 });
    });
    it('bad input, missing permission and other organizations are refused; deleting falls back', async () => {
      expect((await as.inventory!.put('/procurement/reorder-rules', rule({ maxStock: 5 }))).status).toBe(400);
      expect((await as.sales!.put('/procurement/reorder-rules', rule())).status).toBe(403);
      expect((await as.ctg!.put('/procurement/reorder-rules', rule())).status).toBe(404);
      const [saved] = (await as.procurement!.get('/procurement/reorder-rules')).body.items;
      expect((await as.ctg!.delete(`/procurement/reorder-rules/${saved.id}`)).status).toBe(404);
      expect((await as.inventory!.delete(`/procurement/reorder-rules/${saved.id}`)).status).toBe(204);
      expect(await suggestions(rice)).toMatchObject([{ warehouseId: null, available: 50, inTransit: 5 }]);
    });
  });

  describe('supplier payments', () => {
    const pay = (amount: number, over: object = {}, client = 'finance') =>
      as[client]!.post('/finance/payments', { supplierId: mills, amount, method: 'BANK_TRANSFER', ...over });

    it('owed = goods received; a draft or unreceived order owes nothing', async () => {
      expect(await owed(mills)).toBe(10_000);
      expect(await owed(dairy)).toBe(0);
    });
    it('a payment lowers the amount and is refused above it', async () => {
      const ok = await pay(4000.5, { reference: 'TRX-1', paidAt: today() });
      expect(ok.status).toBe(201);
      expect(ok.body.paymentNumber).toMatch(/^PAY-\d{4}-00001$/);
      expect(await owed(mills)).toBe(5999.5);
      const over = await pay(5999.51);
      expect(over.status).toBe(409);
      expect(over.body.error.code).toBe('PAYMENT_TOO_HIGH');
      expect((await pay(1, { supplierId: dairy })).status).toBe(409);
      expect(await owed(mills)).toBe(5999.5);
    });
    it('two payments at the same time: together they can never pay more than what is owed', async () => {
      const results = await Promise.all([pay(4000), pay(4000), pay(4000)]);
      expect(results.map((r) => r.status).sort((a, b) => a - b)).toEqual([201, 409, 409]);
      expect(await owed(mills)).toBe(1999.5);
    });
    it('a wrong payment is voided once, with a reason, and stays in the history', async () => {
      const [last] = (await as.finance!.get(`/finance/payments?supplierId=${mills}`).expect(200)).body as { id: string }[];
      expect((await as.finance!.patch(`/finance/payments/${last!.id}/void`, { reason: '' })).status).toBe(400);
      const amount = Number((await prisma.supplierPayment.findUniqueOrThrow({ where: { id: last!.id } })).amount);
      expect((await as.finance!.patch(`/finance/payments/${last!.id}/void`, { reason: 'typed twice' })).status).toBe(200);
      expect(await owed(mills)).toBe(1999.5 + amount);
      expect((await as.finance!.patch(`/finance/payments/${last!.id}/void`, { reason: 'again' })).status).toBe(409);
      expect(await prisma.supplierPayment.count({ where: { organizationId: org } })).toBe(2);
      expect(await prisma.auditLog.count({ where: { organizationId: org, action: 'supplier.payment.void', outcome: 'SUCCESS' } })).toBe(1);
      // Bring the account to a known amount for the next tests.
      const rest = (await owed(mills)) - 3000;
      expect((await pay(rest, { method: 'CASH' })).status).toBe(201);
      expect(await owed(mills)).toBe(3000);
    });
    it('checks input, permission and organization', async () => {
      expect((await pay(10.123)).status).toBe(400);
      expect((await pay(0)).status).toBe(400);
      expect((await pay(1, { paidAt: '2999-01-01' })).status).toBe(400);
      expect((await pay(1, {}, 'procurement')).status).toBe(403);
      expect((await pay(1, {}, 'auditor')).status).toBe(403);
      expect((await pay(1, {}, 'ctg')).status).toBe(404);
      expect((await as.procurement!.get('/finance/payables')).status).toBe(403);
      expect((await as.ctg!.get(`/finance/payables/statement?supplierId=${mills}`)).status).toBe(404);
    });
  });

  describe('goods sent back to the supplier', () => {
    let grn: string, layer: string;
    const send = (quantity: number, over: object = {}, client = 'procurement') =>
      as[client]!.post('/procurement/purchase-returns', { goodsReceiptNoteId: grn, reason: 'Wrong quality', items: [{ costLayerId: layer, quantity }], ...over });

    it('lowers stock, the cost layer of that receipt, the average cost and the amount owed together', async () => {
      grn = await buy(mills, rice, 95, 120, 5); // 95 on hand (50 available + 45 reserved) @ 100 + 95 @ 120 = average 110
      expect(Number((await prisma.product.findUniqueOrThrow({ where: { id: rice } })).avgCostPerUnit)).toBe(110);
      const receipts = await as.procurement!.get(`/procurement/purchase-returns/receipts?supplierId=${mills}`).expect(200);
      layer = receipts.body.find((r: { id: string }) => r.id === grn).costLayers[0].id;
      expect(await owed(mills)).toBe(14_400);

      const res = await send(5);
      expect(res.status).toBe(201);
      expect(res.body.returnNumber).toMatch(/^PRET-\d{4}-00001$/);
      expect(await stock(rice)).toBe(140);
      expect(Number((await prisma.costLayer.findUniqueOrThrow({ where: { id: layer } })).remainingQty)).toBe(90);
      expect(await owed(mills)).toBe(13_800);
      // (190 x 110 - 5 x 120) / 185
      expect(Number((await prisma.product.findUniqueOrThrow({ where: { id: rice } })).avgCostPerUnit)).toBeCloseTo(109.7297, 4);
      await invariant();
    });
    it('is refused above what is left of the receipt; nothing changes when one line fails', async () => {
      const before = [await stock(rice), await owed(mills), await prisma.purchaseReturn.count()];
      const over = await send(91);
      expect(over.status).toBe(409);
      expect(over.body.error.code).toBe('INSUFFICIENT_STOCK');
      expect([await stock(rice), await owed(mills), await prisma.purchaseReturn.count()]).toEqual(before);
      await invariant();
    });
    it('reserved units cannot be sent back', async () => {
      const order = await sell(rice, 130, 150, false); // 10 available left
      expect((await send(11)).status).toBe(409);
      expect((await send(10)).status).toBe(201);
      await as.sales!.patch(`/inventory/sales/${order}/cancel`);
      expect(await owed(mills)).toBe(12_600);
      await invariant();
    });
    it('the same return twice at once, and a return next to a payment, stay correct', async () => {
      const twice = await Promise.all([send(60), send(60)]); // 80 are left on the layer
      expect(twice.map((r) => r.status).sort((a, b) => a - b)).toEqual([201, 409]);
      expect(await owed(mills)).toBe(5400);
      const [ret, pay] = await Promise.all([
        send(20),
        as.finance!.post('/finance/payments', { supplierId: mills, amount: 5400, method: 'CHEQUE' }),
      ]);
      expect(ret.status).toBe(201);
      // Payment first: paid in full, then the return makes a credit. Return first: the payment is too high.
      expect(await owed(mills)).toBe(pay.status === 201 ? -2400 : 3000);
      expect([201, 409]).toContain(pay.status);
      await invariant();
    });
    it('checks input, permission and organization', async () => {
      expect((await send(1, { reason: '' })).status).toBe(400);
      expect((await send(1, { items: [{ costLayerId: main, quantity: 1 }] })).status).toBe(400);
      expect((await send(1, {}, 'sales')).status).toBe(403);
      expect((await send(1, {}, 'ctg')).status).toBe(404);
      const list = await as.auditor!.get('/procurement/purchase-returns').expect(200);
      expect(list.body).toHaveLength(4);
      expect((await as.ctg!.get('/procurement/purchase-returns')).body).toEqual([]);
    });
    it('the statement ends with the amount owed', async () => {
      const s = (await as.finance!.get(`/finance/payables/statement?supplierId=${mills}`).expect(200)).body;
      expect(s.totals.owed).toBe(await owed(mills));
      expect(s.rows.at(-1).owed).toBe(s.totals.owed);
      expect(s.rows.map((r: { type: string }) => r.type)).toEqual(expect.arrayContaining(['Goods received', 'Goods sent back', 'Payment', 'Payment (void)']));
      expect((await as.finance!.get(`/finance/payables/statement/export?supplierId=${mills}`)).text).toContain('PRET-');
    });
  });

  describe('reports', () => {
    const report = async (path: string, client = 'finance') => (await as[client]!.get(`/procurement/reports/${path}`).expect(200)).body;
    const line = (r: { rows: Record<string, unknown>[] }, match: Record<string, unknown>) =>
      r.rows.find((x) => Object.entries(match).every(([k, v]) => x[k] === v));

    it('analysis, aging and dead stock find the old oil and the sold rice', async () => {
      await buy(dairy, oil, 10, 600, 120);
      await sell(rice, 30, 150);
      const analysis = await report('analysis?days=90', 'procurement');
      expect(line(analysis, { sku: 'OIL' })).toMatchObject({ movement: 'Dead', onHand: 10, sold: 0, value: 6000 });
      expect(line(analysis, { sku: 'RICE' })).toMatchObject({ sold: 30 });
      const dead = await report('dead-stock?days=90');
      expect(dead.rows).toMatchObject([{ sku: 'OIL', warehouse: 'Main', quantity: 10, value: 6000, lastSale: null, age: 120 }]);
      expect((await report('dead-stock?days=180')).rows).toEqual([]);
      const aging = await report(`aging?measure=value&warehouseId=${main}`);
      expect(line(aging, { sku: 'OIL' })).toMatchObject({ d0: 0, d91: 6000, quantity: 10 });
      expect(aging.totals.value).toBe(aging.rows.reduce((s: number, r: { value: number }) => s + r.value, 0));
    });
    it('purchases and suppliers: sent-back goods are subtracted; money only with finance.read', async () => {
      const p = await report('purchases');
      expect(line(p, { group: 'Rice Mills' })).toMatchObject({ receipts: 2, units: 195, value: 21_400, unitsBack: 95, valueBack: 11_400, net: 10_000 });
      expect((await report('purchases?groupBy=product')).rows).toHaveLength(2);
      expect((await report('purchases?groupBy=month&from=2020-01-01&to=2020-01-31')).rows).toEqual([]);
      const s = await report('suppliers');
      expect(line(s, { supplier: 'Rice Mills' })).toMatchObject({ received: 100, onTime: null, owed: await owed(mills) });
      const without = await report('suppliers', 'procurement');
      expect(JSON.stringify(without)).not.toMatch(/owed/i);
    });
    it('profitability and the financial summary agree', async () => {
      const p = await report('profitability');
      expect(line(p, { group: 'Rice (RICE)' })).toMatchObject({ revenue: 4500, fifo: 3000, profit: 1500, margin: 33.33 });
      expect((await report('profitability?groupBy=customer')).rows[0].group).toBe('Shop A');
      const f = await report(`financial?from=${today()}&to=${today()}`);
      const amount = (item: string) => line(f, { item })!.amount;
      expect(amount('Net sales')).toBe(4500);
      expect(amount('Gross profit (FIFO)')).toBe(1500);
      expect(amount('Goods in transit (at cost)')).toBe(500);
      const valuation = (await as.finance!.get('/finance/valuation')).body.totals.fifoValue;
      expect(amount('Stock value (FIFO)')).toBe(valuation);
      expect(amount('Estimated holding cost per month')).toBeCloseTo((valuation * 0.2) / 12, 2);
      expect(amount('Owed to suppliers')).toBe((await as.finance!.get('/finance/payables')).body.totals.owed);
    });
    it('every report downloads as CSV, needs its permission and stays inside the organization', async () => {
      const paths = ['purchases', 'suppliers', 'low-stock', 'analysis', 'aging', 'dead-stock', 'financial', 'profitability'];
      for (const path of paths) {
        const csv = await as.finance!.get(`/procurement/reports/${path}/export`).expect(200);
        expect(csv.headers['content-type']).toContain('text/csv');
        expect(csv.headers['content-disposition']).toMatch(/^attachment; filename="stocklayer-/);
        expect((await as.sales!.get(`/procurement/reports/${path}`)).status).toBe(403);
        const other = await as.ctg!.get(`/procurement/reports/${path}`).expect(200);
        expect(JSON.stringify(other.body)).not.toMatch(/Rice|Oil|Dairy/);
        if (path !== 'low-stock' && path !== 'financial') {
          expect((await as.ctg!.get(`/procurement/reports/${path}?warehouseId=${main}`)).status).toBe(404);
        }
      }
      expect((await as.procurement!.get('/procurement/reports/financial')).status).toBe(403);
      expect((await as.procurement!.get('/procurement/reports/profitability')).status).toBe(403);
    });
  });
});
