import type { INestApplication } from '@nestjs/common';
import type { PrismaClient } from '../src/generated/prisma/client.js';
import { DEMO_PASSWORD, seedDemo } from '../src/modules/platform/onboarding/seed-demo.js';
import { createTestApp, TestClient } from './support/app.js';
import { createTestPrisma, resetDatabase } from './support/db.js';

/** Tax on orders (D95), with the receipts and the sale of the brief's FIFO/WAC example. The tests build on each other. */
describe('Tax on orders (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaClient;
  let org: string, warehouse: string, rice: string, mills: string;
  const as: Record<string, TestClient> = {};

  const setTax = async (taxEnabled: boolean, taxRatePercent: number) => {
    const { body } = await as.owner!.get('/organization').expect(200);
    expect((await as.owner!.patch('/organization', { name: body.name, settings: { ...body.settings, taxEnabled, taxRatePercent } })).status).toBe(200);
  };
  const order = async (qty: number, unitCost: number) => {
    const po = await as.procurement!.post('/procurement/purchase-orders', { supplierId: mills, warehouseId: warehouse, items: [{ productId: rice, orderedQty: qty, unitCost }] });
    expect(po.status).toBe(201);
    await as.procurement!.patch(`/procurement/purchase-orders/${po.body.id}/issue`);
    return po.body as { id: string };
  };
  const receive = async (poId: string, receiveNowQty: number, daysAgo = 0, unitCost?: number) => {
    const grn = await as.procurement!.post(`/procurement/purchase-orders/${poId}/grn`, {
      receivedAt: new Date(Date.now() - daysAgo * 86_400_000).toISOString(), lines: [{ productId: rice, receiveNowQty, unitCost }],
    });
    expect(grn.status).toBe(201);
    return grn.body.grnId as string;
  };
  const balance = async () => (await as.finance!.get('/finance/payables').expect(200)).body.items.find((i: { supplierId: string }) => i.supplierId === mills);
  const sendBack = async (grnId: string, quantity: number) => {
    const layer = await prisma.costLayer.findFirstOrThrow({ where: { grnId, source: 'GRN' } });
    return (await as.procurement!.post('/procurement/purchase-returns', { goodsReceiptNoteId: grnId, reason: 'Wrong quality', items: [{ costLayerId: layer.id, quantity }] })).status;
  };

  beforeAll(async () => {
    prisma = createTestPrisma();
    await resetDatabase(prisma);
    await seedDemo(prisma);
    app = await createTestApp();
    org = (await prisma.organization.findUniqueOrThrow({ where: { email: 'info@dhakatraders.test' } })).id;
    for (const role of ['owner', 'inventory', 'procurement', 'sales', 'finance']) {
      as[role] = new TestClient(app);
      await as[role].login(`${role}@dhakatraders.test`, DEMO_PASSWORD);
    }
    warehouse = (await as.inventory!.post('/inventory/warehouses', { name: 'Main', code: 'M' })).body.id;
    rice = (await as.inventory!.post('/inventory/products', { name: 'Rice', sku: 'RICE' })).body.id;
    mills = (await as.procurement!.post('/procurement/suppliers', { name: 'Rice Mills' })).body.id;
  });
  afterAll(async () => {
    await app.close();
    await prisma.$disconnect();
  });

  it('the order forms can read the rate without the settings permission; tax off means 0', async () => {
    await setTax(false, 15);
    expect((await as.sales!.get('/organization/order-tax').expect(200)).body).toEqual({ taxRatePercent: 0 });
    await setTax(true, 15);
    expect((await as.sales!.get('/organization/order-tax').expect(200)).body).toEqual({ taxRatePercent: 15 });
    expect((await new TestClient(app).get('/organization/order-tax')).status).toBe(401);
  });

  it('a purchase order shows subtotal, tax and total; the tax cannot be sent by the client', async () => {
    const po = await as.procurement!.post('/procurement/purchase-orders', {
      supplierId: mills, warehouseId: warehouse, taxRatePercent: 0, taxAmount: 0, items: [{ productId: rice, orderedQty: 100, unitCost: 100 }],
    });
    expect(po.body).toMatchObject({ subtotal: 10_000, taxRatePercent: 15, taxAmount: 1500, total: 11_500 });
    await as.procurement!.patch(`/procurement/purchase-orders/${po.body.id}/issue`);
    expect(await balance()).toMatchObject({ received: 0, owed: 0 }); // an order alone owes nothing
    await receive(po.body.id, 100, 20);
    expect(await balance()).toMatchObject({ received: 11_500, owed: 11_500 });
  });

  it('partial receipts owe tax only for what arrived', async () => {
    const po = await order(100, 120);
    await receive(po.id, 40, 10);
    expect((await balance()).owed).toBe(11_500 + 5520);
    await receive(po.id, 60, 9);
    expect((await balance()).owed).toBe(25_300); // 22,000 + 15%
  });

  it('the brief example stays the same with tax: FIFO 16,000, WAC 16,500, average 110; revenue is without tax', async () => {
    const so = await as.sales!.post('/inventory/sales', { warehouseId: warehouse, customerName: 'Shop', items: [{ productId: rice, quantityOrdered: 150, unitPrice: 200 }] });
    expect(so.body).toMatchObject({ subtotal: 30_000, taxRatePercent: 15, taxAmount: 4500, total: 34_500 });
    expect((await as.sales!.patch(`/inventory/sales/${so.body.id}/fulfill`, { items: [{ salesOrderItemId: so.body.items[0].id, quantityDispatched: 150 }] })).status).toBe(200);
    expect((await as.finance!.get('/finance/profit').expect(200)).body.totals).toMatchObject({
      revenue: 30_000, fifoCogs: 16_000, wacCogs: 16_500, grossProfitFifo: 14_000, grossProfitWac: 13_500,
    });
    expect(Number((await prisma.product.findUniqueOrThrow({ where: { id: rice } })).avgCostPerUnit)).toBe(110);
    expect((await as.finance!.get('/finance/valuation').expect(200)).body.totals).toMatchObject({ fifoValue: 6000, wacValue: 5500 });
  });

  it('a later change of the setting does not change old orders or what is owed for them', async () => {
    const open = await order(10, 100);
    await setTax(true, 5);
    const [so] = (await as.sales!.get('/inventory/sales').expect(200)).body;
    expect(so).toMatchObject({ subtotal: 30_000, taxRatePercent: 15, taxAmount: 4500, total: 34_500 });
    expect((await balance()).owed).toBe(25_300);
    await receive(open.id, 10); // received after the change: still the rate of its order
    expect((await balance()).owed).toBe(26_450);
    const next = await as.sales!.post('/inventory/sales', { warehouseId: warehouse, items: [{ productId: rice, quantityOrdered: 1, unitPrice: 200 }] });
    expect(next.body).toMatchObject({ taxRatePercent: 5, taxAmount: 10, total: 210 });
    await setTax(false, 0);
    expect((await as.procurement!.get(`/procurement/purchase-orders/${open.id}`).expect(200)).body).toMatchObject({ subtotal: 1000, taxAmount: 150, total: 1150 });
    await setTax(true, 15);
  });

  it('orders from before this feature have zero tax and owe only the goods', async () => {
    const old = await prisma.purchaseOrder.create({
      data: { organizationId: org, poNumber: 'PO-OLD', supplierId: mills, warehouseId: warehouse, status: 'ISSUED', items: { create: [{ organizationId: org, productId: rice, orderedQty: 10, unitCost: 100 }] } },
    });
    expect((await as.procurement!.get(`/procurement/purchase-orders/${old.id}`).expect(200)).body).toMatchObject({ subtotal: 1000, taxRatePercent: 0, taxAmount: 0, total: 1000 });
    await receive(old.id, 10);
    expect((await balance()).owed).toBe(27_450);
  });

  it('a different invoice price: tax follows the real cost of the goods', async () => {
    const po = await order(10, 100);
    const grn = await receive(po.id, 10, 0, 110);
    expect((await balance()).owed).toBe(27_450 + 1265);
    expect(await sendBack(grn, 4)).toBe(201); // 4 x 110 + 15% = 506
    expect(await balance()).toMatchObject({ returned: 506, owed: 28_209 });
    expect(await sendBack(grn, 6)).toBe(201);
    expect((await balance()).owed).toBe(27_450); // the whole receipt went back: nothing of it is owed
  });

  it('a payment may include the tax, not more; the statement and the reports agree', async () => {
    const pay = (amount: number) => as.finance!.post('/finance/payments', { supplierId: mills, amount, method: 'CASH' });
    expect((await pay(27_450.01)).status).toBe(409);
    expect((await pay(27_450)).status).toBe(201);
    expect(await balance()).toMatchObject({ paid: 27_450, owed: 0 });
    const s = (await as.finance!.get(`/finance/payables/statement?supplierId=${mills}`).expect(200)).body;
    expect(s.totals.owed).toBe(0);
    expect(s.rows.find((r: { charge: number }) => r.charge === 5520)).toMatchObject({ goods: 4800, tax: 720 });
    expect(s.rows.find((r: { credit: number }) => r.credit === 506)).toMatchObject({ goods: -440, tax: -66 });
    const purchases = (await as.finance!.get('/procurement/reports/purchases').expect(200)).body;
    expect(purchases.totals).toMatchObject({ value: 25_100, valueBack: 1100, net: 24_000 }); // without tax
  });
});
