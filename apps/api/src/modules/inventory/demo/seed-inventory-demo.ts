import type { PrismaClient } from '../../../generated/prisma/client.js';
import { AuditService } from '../../../core/audit/audit.service.js';
import { RequestContext, type AuthContext } from '../../../core/context/request-context.js';
import { PlanLimitService } from '../../../core/limits/plan-limit.service.js';
import type { PrismaService } from '../../../core/prisma/prisma.service.js';
import { TenantPrismaService } from '../../../core/tenancy/tenant-prisma.service.js';
import { ProcurementService } from '../../procurement/procurement.service.js';
import { PayablesService } from '../../procurement/payables.service.js';
import { ReorderRulesService } from '../../procurement/reorder-rules.service.js';
import { ProductsService } from '../products/products.service.js';
import { ReconciliationService } from '../reconciliation/reconciliation.service.js';
import { SalesService } from '../sales/sales.service.js';
import { StockService } from '../stock/stock.service.js';
import { TransfersService } from '../transfers/transfers.service.js';
import { WarehousesService } from '../warehouses/warehouses.service.js';

export const INVENTORY_DEMO_ORG_EMAIL = 'info@dhakatraders.test';

export interface InventoryDemoSummary {
  created: boolean;
  /** Brief example: receive 100 @ ৳100 and 100 @ ৳120, sell 150. */
  riceFifoCogs: number;
  riceWacCogs: number;
  riceAverageCost: number;
}

/**
 * DEMO INVENTORY for Dhaka Traders, written through the real services (same
 * rules, locks, cost layers and audit entries as the API), so the demo shows:
 *  - the brief's FIFO/WAC example: FIFO COGS ৳16,000, WAC ৳110 (COGS ৳16,500)
 *  - a partial purchase receipt, a low-stock product with a reorder suggestion
 *  - a received transfer, a transfer waiting for approval, a count waiting for approval
 *  - an open order with reserved stock and a batch with an expiry date
 *  - a carton unit, a warehouse limit, old unsold stock and a supplier payment
 * Safe to run many times: existing records are never added twice.
 * Needs the platform demo seed (seedDemo) first.
 */
export async function seedInventoryDemo(prisma: PrismaClient): Promise<InventoryDemoSummary> {
  const org = await prisma.organization.findUnique({ where: { email: INVENTORY_DEMO_ORG_EMAIL } });
  if (!org) throw new Error('Run the platform demo seed first (Dhaka Traders is missing).');

  const users = await prisma.user.findMany({ where: { organizationId: org.id }, include: { role: true } });
  const byEmail = (local: string) => {
    const u = users.find((x) => x.email === `${local}@dhakatraders.test`);
    if (!u) throw new Error(`Demo user ${local}@dhakatraders.test is missing.`);
    return u;
  };
  const as = <T>(local: string, work: () => Promise<T>): Promise<T> => {
    const u = byEmail(local);
    const auth: AuthContext = {
      userId: u.id,
      sessionId: 'demo-seed',
      email: u.email,
      name: u.name,
      isSuperAdmin: false,
      organizationId: org.id,
      organizationName: org.name,
      organizationStatus: 'ACTIVE',
      roleId: u.roleId,
      roleKey: u.role?.key ?? null,
      roleName: u.role?.name ?? null,
      roleRank: u.role?.rank ?? 0,
      permissions: new Set(),
      emailVerified: true,
      subscription: null,
    };
    return RequestContext.run({ requestId: 'demo-inventory-seed', ip: null, userAgent: 'seed', auth }, work);
  };
  const uid = (local: string) => byEmail(local).id;

  const { warehouses, products, procurement, sales, transfers, counts, payables, rules } = buildServices(prisma);

  /**
   * Later additions (units, a warehouse limit, old stock, a supplier payment). They are also added
   * to a database that already has the first demo data; each step looks first and never repeats.
   */
  async function addExtras() {
    const where = { organizationId: org!.id };
    const [tej, mir, oil, mills] = await Promise.all([
      prisma.warehouse.findFirst({ where: { ...where, code: 'TEJ' } }),
      prisma.warehouse.findFirst({ where: { ...where, code: 'MIR' } }),
      prisma.product.findFirst({ where: { ...where, sku: 'OIL-5L' } }),
      prisma.supplier.findFirst({ where: { ...where, name: 'Bengal Rice Mills' } }),
    ]);
    if (oil && !(await prisma.productUnit.findFirst({ where: { productId: oil.id } }))) {
      await products.setUnits(oil.id, { units: [{ name: 'carton', factor: 4 }] });
    }
    if (oil && mir && !(await prisma.reorderRule.findFirst({ where }))) {
      await rules.save({ productId: oil.id, warehouseId: mir.id, minStock: 5, maxStock: 40 });
    }
    // Arrived 120 days ago and never sold: visible in the dead stock and aging reports.
    if (tej && mills && !(await prisma.product.findFirst({ where: { ...where, sku: 'VERM-200G' } }))) {
      const grocery = await prisma.category.findFirst({ where: { ...where, name: 'Grocery' } });
      const old = await products.create({ sku: 'VERM-200G', name: 'Vermicelli 200 g', unitLabel: 'pack', categoryId: grocery?.id });
      const po = await procurement.createPurchaseOrder({ supplierId: mills.id, warehouseId: tej.id, items: [{ productId: old.id, orderedQty: 24, unitCost: 45 }] }, uid('procurement'));
      await procurement.issuePurchaseOrder(po.id);
      const receivedAt = new Date(Date.now() - 120 * 24 * 3600 * 1000);
      await procurement.commitGrnReceipt(po.id, { receivedAt, lines: [{ productId: old.id, receiveNowQty: 24 }] }, uid('procurement'));
    }
    if (mills && !(await prisma.supplierPayment.findFirst({ where }))) {
      const owed = (await payables.balances(undefined, mills.id)).get(mills.id)?.owed ?? 0;
      if (owed >= 20_000) await payables.createPayment({ supplierId: mills.id, amount: 20_000, method: 'BANK_TRANSFER', reference: 'DEMO-TRX-001' }, uid('finance'));
    }
  }

  const existing = await prisma.warehouse.findFirst({ where: { organizationId: org.id, code: 'TEJ' } });
  if (existing) {
    await as('owner', addExtras);
    return { created: false, ...(await riceNumbers(prisma, org.id)) };
  }

  // 1. Warehouses, categories, products (inventory manager).
  const { tej, mir, rice, oil, sugar, milk } = await as('inventory', async () => {
    const tej = await warehouses.create({ name: 'Tejgaon Main Warehouse', code: 'TEJ', address: 'Tejgaon I/A, Dhaka' });
    const mir = await warehouses.create({ name: 'Mirpur Branch Store', code: 'MIR', address: 'Mirpur 10, Dhaka' });
    const grocery = await products.createCategory({ name: 'Grocery' });
    const dairy = await products.createCategory({ name: 'Dairy' });
    const rice = await products.create({ sku: 'RICE-25KG', name: 'Miniket rice 25 kg', unitLabel: 'bag', categoryId: grocery.id, minStockLevel: 60, maxStockLevel: 300 });
    const oil = await products.create({ sku: 'OIL-5L', name: 'Soybean oil 5 L', unitLabel: 'bottle', categoryId: grocery.id, minStockLevel: 20, maxStockLevel: 100 });
    const sugar = await products.create({ sku: 'SUGAR-1KG', name: 'Sugar 1 kg', unitLabel: 'pack', categoryId: grocery.id, minStockLevel: 40, maxStockLevel: 200 });
    const milk = await products.create({ sku: 'MILK-1L', name: 'UHT milk 1 L', unitLabel: 'carton', categoryId: dairy.id, minStockLevel: 10, maxStockLevel: 80, hasExpiry: true, hasBatch: true });
    return { tej, mir, rice, oil, sugar, milk };
  });

  // 2. Suppliers and purchases (procurement officer). Dates are in the past so FIFO order is clear.
  const day = (n: number) => new Date(Date.now() - n * 24 * 3600 * 1000);
  await as('procurement', async () => {
    const mills = await procurement.createSupplier({ name: 'Bengal Rice Mills', contactName: 'Mr. Hossain', phone: '01711000001' });
    const dairy = await procurement.createSupplier({ name: 'Fresh Dairy Ltd', contactName: 'Ms. Akter', phone: '01711000002' });
    const buy = async (supplierId: string, items: { productId: string; orderedQty: number; unitCost: number }[]) => {
      const po = await procurement.createPurchaseOrder({ supplierId, warehouseId: tej.id, items }, uid('procurement'));
      await procurement.issuePurchaseOrder(po.id);
      return po;
    };
    // Brief example: 100 @ ৳100, then 100 @ ৳120.
    const po1 = await buy(mills.id, [{ productId: rice.id, orderedQty: 100, unitCost: 100 }]);
    await procurement.commitGrnReceipt(po1.id, { receivedAt: day(20), lines: [{ productId: rice.id, receiveNowQty: 100 }] }, uid('procurement'));
    const po2 = await buy(mills.id, [{ productId: rice.id, orderedQty: 100, unitCost: 120 }]);
    await procurement.commitGrnReceipt(po2.id, { receivedAt: day(10), lines: [{ productId: rice.id, receiveNowQty: 100 }] }, uid('procurement'));
    // Oil and sugar; sugar stays below its minimum (reorder signal).
    const po3 = await buy(mills.id, [
      { productId: oil.id, orderedQty: 50, unitCost: 650 },
      { productId: sugar.id, orderedQty: 30, unitCost: 110 },
    ]);
    await procurement.commitGrnReceipt(po3.id, { receivedAt: day(8), lines: [{ productId: oil.id, receiveNowQty: 50 }, { productId: sugar.id, receiveNowQty: 30 }] }, uid('procurement'));
    // Milk: 60 ordered, 40 received so far (partial receipt), with batch and expiry.
    const po4 = await buy(dairy.id, [{ productId: milk.id, orderedQty: 60, unitCost: 90 }]);
    await procurement.commitGrnReceipt(
      po4.id,
      { receivedAt: day(3), lines: [{ productId: milk.id, receiveNowQty: 40, batchNumber: 'FD-2612-A', expiresAt: day(-25) }] },
      uid('procurement'),
    );
  });

  // 3. Sales (sales manager): the brief's sale of 150 rice, plus oil, plus one open order.
  await as('sales', async () => {
    const so1 = await sales.create({ warehouseId: tej.id, customerName: 'Karwan Bazar Traders', items: [{ productId: rice.id, quantityOrdered: 150, unitPrice: 200 }] }, uid('sales'));
    await sales.fulfill(so1.id, { items: [{ salesOrderItemId: so1.items[0]!.id, quantityDispatched: 150 }] }, uid('sales'));
    const so2 = await sales.create({ warehouseId: tej.id, customerName: 'Mohammadpur Store', items: [{ productId: oil.id, quantityOrdered: 10, unitPrice: 800 }] }, uid('sales'));
    await sales.fulfill(so2.id, { items: [{ salesOrderItemId: so2.items[0]!.id, quantityDispatched: 10 }] }, uid('sales'));
    await sales.create({ warehouseId: tej.id, customerName: 'Dhanmondi Mart', note: 'Pick up on Thursday', items: [{ productId: sugar.id, quantityOrdered: 5, unitPrice: 135 }] }, uid('sales'));
  });

  // 4. Transfers: one finished (requested by the warehouse manager, approved by the inventory manager),
  //    one waiting for approval.
  const t1 = await as('warehouse', () => transfers.create({ fromWarehouseId: tej.id, toWarehouseId: mir.id, items: [{ productId: oil.id, quantityRequested: 10 }] }, uid('warehouse')));
  await as('inventory', () => transfers.approve(t1.id, uid('inventory')));
  await as('warehouse', async () => {
    await transfers.dispatch(t1.id, uid('warehouse'));
    await transfers.receive(t1.id, { items: [{ transferItemId: t1.items[0]!.id, quantityReceived: 10 }] }, uid('warehouse'));
    await transfers.create({ fromWarehouseId: tej.id, toWarehouseId: mir.id, note: 'Branch is low on sugar', items: [{ productId: sugar.id, quantityRequested: 5 }] }, uid('warehouse'));
    // 5. A stock count waiting for another manager's approval.
    await counts.create({ warehouseId: tej.id, note: 'Monthly count', lines: [{ productId: oil.id, countedQuantity: 29, note: 'one bottle leaking' }] }, uid('warehouse'));
  });

  await as('owner', addExtras);
  return { created: true, ...(await riceNumbers(prisma, org.id)) };
}

/**
 * The same service classes the API uses, wired by hand. Seed scripts run with tsx,
 * which does not emit the decorator metadata Nest's injector needs, and this keeps
 * the seed free of an HTTP server. A plain PrismaClient is enough for these services.
 */
function buildServices(client: PrismaClient) {
  const prisma = client as unknown as PrismaService;
  const tenant = new TenantPrismaService(prisma);
  const audit = new AuditService(prisma);
  const limits = new PlanLimitService(tenant, audit);
  const stock = new StockService(tenant, audit);
  const products = new ProductsService(tenant, limits, audit);
  const warehouses = new WarehousesService(tenant, limits, audit);
  products.onModuleInit();
  warehouses.onModuleInit();
  return {
    products,
    warehouses,
    procurement: new ProcurementService(tenant, stock, audit),
    payables: new PayablesService(tenant, stock, audit),
    rules: new ReorderRulesService(tenant, audit),
    sales: new SalesService(tenant, stock, audit),
    transfers: new TransfersService(tenant, stock, audit),
    counts: new ReconciliationService(tenant, stock, audit),
  };
}

async function riceNumbers(prisma: PrismaClient, organizationId: string) {
  const rice = await prisma.product.findFirst({ where: { organizationId, sku: 'RICE-25KG' } });
  if (!rice) return { riceFifoCogs: 0, riceWacCogs: 0, riceAverageCost: 0 };
  const sold = await prisma.cogsEntry.aggregate({ where: { productId: rice.id, kind: 'SALE' }, _sum: { fifoCost: true, wacCost: true } });
  return {
    riceFifoCogs: Number(sold._sum.fifoCost ?? 0),
    riceWacCogs: Number(sold._sum.wacCost ?? 0),
    riceAverageCost: Number(rice.avgCostPerUnit),
  };
}
