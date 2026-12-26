import { BadRequestException, Injectable } from '@nestjs/common';
import { AuditService } from '../../core/audit/audit.service.js';
import { Errors } from '../../core/errors/app-error.js';
import { TenantPrismaService, currentOrganizationId } from '../../core/tenancy/tenant-prisma.service.js';
import { toBaseQuantities } from '../inventory/products/units.js';
import { lockDocument, lockProducts, nextDocumentNumber, round4 } from '../inventory/stock/locks.js';
import { assertNoDuplicates, requireProducts, requireWarehouse } from '../inventory/stock/refs.js';
import { StockService } from '../inventory/stock/stock.service.js';
import { calculateSuggestedReorder, calculateWacAfterReceipt } from './costing.service.js';
import type {
  CreatePurchaseOrderInput,
  CreateSupplierInput,
  PurchaseOrderListQuery,
  ReceiveGrnInput,
  UpdateSupplierInput,
} from './procurement.schemas.js';

export type PoStatus = 'DRAFT' | 'ISSUED' | 'PARTIAL' | 'COMPLETED' | 'CANCELLED';

export interface PoLineInput {
  productId: string;
  orderedQty: number;
  receivedQty: number;
  unitCost: number;
}

export interface GrnReceiptInput {
  grnNumber: string;
  poNumber: string;
  warehouseId: string;
  receivedAt: Date;
  lines: {
    productId: string;
    receiveNowQty: number;
    unitCost?: number;
    /** Optional batch and expiry (integration): stored on ProductBatch and on the cost layer. */
    batchNumber?: string;
    expiresAt?: Date;
  }[];
}

export interface CreatedCostLayer {
  organizationId: string;
  productId: string;
  warehouseId: string;
  grnId: string;
  receivedQty: number;
  remainingQty: number;
  unitCost: number;
  receivedAt: Date;
}

export interface GrnProcessResult {
  grnNumber: string;
  updatedPoStatus: PoStatus;
  updatedLines: {
    productId: string;
    orderedQty: number;
    newReceivedQty: number;
    pendingQty: number;
  }[];
  costLayersToCreate: CreatedCostLayer[];
  stockLedgerPayloads: {
    organizationId: string;
    warehouseId: string;
    productId: string;
    qtyDelta: number;
    referenceType: 'GRN';
    referenceId: string;
  }[];
}

export interface PlanGrnReceiptParams {
  organizationId: string;
  grnId: string;
  poLines: PoLineInput[];
  receipt: GrnReceiptInput;
}

export interface CommitGrnReceiptResult {
  grnId: string;
  grnNumber: string;
  updatedPoStatus: PoStatus;
  updatedLines: GrnProcessResult['updatedLines'];
}

export function derivePoStatus(lines: PoLineInput[]): PoStatus {
  if (lines.length === 0) return 'DRAFT';

  const anyReceived = lines.some((l) => l.receivedQty > 0);
  const allCompleted = lines.every((l) => l.receivedQty >= l.orderedQty);

  if (allCompleted) return 'COMPLETED';
  if (anyReceived) return 'PARTIAL';
  return 'ISSUED';
}

// Partial GRN প্রসেস: শুধু যা এসেছে তা গ্রহণ করে, CostLayer ও Member 2-এর Ledger payload বানায়
export function planGrnReceipt(params: PlanGrnReceiptParams): GrnProcessResult {
  const lineMap = new Map<string, PoLineInput>(
    params.poLines.map((l) => [l.productId, { ...l }]),
  );

  const costLayersToCreate: CreatedCostLayer[] = [];
  const stockLedgerPayloads: GrnProcessResult['stockLedgerPayloads'] = [];

  for (const item of params.receipt.lines) {
    const poLine = lineMap.get(item.productId);
    if (!poLine) {
      throw new BadRequestException(`Product ${item.productId} PO-তে নেই`);
    }

    const remainingAllowed = poLine.orderedQty - poLine.receivedQty;
    if (item.receiveNowQty <= 0) {
      throw new BadRequestException('Receive quantity 0-এর বড় হতে হবে');
    }
    if (item.receiveNowQty > remainingAllowed) {
      throw new BadRequestException(
        `Over-receiving blocked for ${item.productId}: max allowed ${remainingAllowed}`,
      );
    }

    const effectiveUnitCost = item.unitCost ?? poLine.unitCost;
    poLine.receivedQty = Number((poLine.receivedQty + item.receiveNowQty).toFixed(4));

    costLayersToCreate.push({
      organizationId: params.organizationId,
      productId: item.productId,
      warehouseId: params.receipt.warehouseId,
      grnId: params.grnId,
      receivedQty: item.receiveNowQty,
      remainingQty: item.receiveNowQty,
      unitCost: effectiveUnitCost,
      receivedAt: params.receipt.receivedAt,
    });

    stockLedgerPayloads.push({
      organizationId: params.organizationId,
      warehouseId: params.receipt.warehouseId,
      productId: item.productId,
      qtyDelta: item.receiveNowQty,
      referenceType: 'GRN',
      referenceId: params.grnId,
    });
  }

  const updatedLinesList = Array.from(lineMap.values());
  const updatedPoStatus = derivePoStatus(updatedLinesList);

  return {
    grnNumber: params.receipt.grnNumber,
    updatedPoStatus,
    updatedLines: updatedLinesList.map((l) => ({
      productId: l.productId,
      orderedQty: l.orderedQty,
      newReceivedQty: l.receivedQty,
      pendingQty: Math.max(0, Number((l.orderedQty - l.receivedQty).toFixed(4))),
    })),
    costLayersToCreate,
    stockLedgerPayloads,
  };
}

/**
 * Suppliers, purchase orders and goods receiving (Member 3), joined to the
 * shared platform: the organization comes from the session, every query goes
 * through the tenant client, and a GRN updates stock, cost layers and the
 * average cost in ONE transaction with Member 2's StockService.
 */
@Injectable()
export class ProcurementService {
  constructor(
    private readonly tenant: TenantPrismaService,
    private readonly stock: StockService,
    private readonly audit: AuditService,
  ) {}

  derivePoStatus(lines: PoLineInput[]): PoStatus {
    return derivePoStatus(lines);
  }

  planGrnReceipt(params: PlanGrnReceiptParams): GrnProcessResult {
    return planGrnReceipt(params);
  }

  // ── Suppliers ───────────────────────────────────────────────────────────────

  async listSuppliers() {
    const items = await this.tenant.db.supplier.findMany({
      orderBy: { name: 'asc' },
      include: { _count: { select: { purchaseOrders: true } } },
    });
    return { items };
  }

  async createSupplier(input: CreateSupplierInput) {
    const clash = await this.tenant.db.supplier.findFirst({ where: { name: input.name } });
    if (clash) throw Errors.conflict('SUPPLIER_EXISTS', `Supplier "${input.name}" already exists.`, { name: 'Already exists.' });
    const supplier = await this.tenant.db.supplier.create({ data: { organizationId: currentOrganizationId(), ...input } });
    await this.audit.log({ action: 'supplier.create', entityType: 'Supplier', entityId: supplier.id, metadata: { name: supplier.name } });
    return supplier;
  }

  async updateSupplier(id: string, input: UpdateSupplierInput) {
    const supplier = await this.tenant.db.supplier.findUnique({ where: { id } });
    if (!supplier) throw Errors.notFound('Supplier');
    if (input.name && input.name !== supplier.name) {
      const clash = await this.tenant.db.supplier.findFirst({ where: { name: input.name, NOT: { id } } });
      if (clash) throw Errors.conflict('SUPPLIER_EXISTS', `Supplier "${input.name}" already exists.`, { name: 'Already exists.' });
    }
    const updated = await this.tenant.db.supplier.update({ where: { id }, data: input });
    await this.audit.log({ action: 'supplier.update', entityType: 'Supplier', entityId: id, metadata: { fields: Object.keys(input) } });
    return updated;
  }

  // ── Purchase orders ─────────────────────────────────────────────────────────

  listPurchaseOrders(query: PurchaseOrderListQuery) {
    return this.tenant.db.purchaseOrder.findMany({
      where: query.status ? { status: query.status } : undefined,
      orderBy: { createdAt: 'desc' },
      take: 200,
      include: {
        supplier: { select: { id: true, name: true } },
        warehouse: { select: { id: true, name: true } },
        items: { select: { orderedQty: true, receivedQty: true, unitCost: true } },
      },
    });
  }

  async getPurchaseOrder(id: string) {
    const po = await this.tenant.db.purchaseOrder.findUnique({
      where: { id },
      include: {
        supplier: { select: { id: true, name: true } },
        warehouse: { select: { id: true, name: true } },
        items: { include: { product: { select: { id: true, sku: true, name: true, unitLabel: true, hasExpiry: true, hasBatch: true, units: { select: { name: true, factor: true }, orderBy: { factor: 'asc' } } } } } },
        grns: { orderBy: { receivedAt: 'desc' }, include: { costLayers: { select: { productId: true, receivedQty: true, unitCost: true } } } },
      },
    });
    if (!po) throw Errors.notFound('Purchase order');
    return po;
  }

  /** Creates a DRAFT purchase order. Supplier, warehouse and products must belong to this organization. */
  async createPurchaseOrder(input: CreatePurchaseOrderInput, createdById: string) {
    const organizationId = currentOrganizationId();
    const productIds = input.items.map((i) => i.productId);
    assertNoDuplicates(productIds, 'items');
    const supplier = await this.tenant.db.supplier.findUnique({ where: { id: input.supplierId } });
    if (!supplier || !supplier.isActive) throw Errors.notFound('Supplier');
    await requireWarehouse(this.tenant.db, input.warehouseId);
    await requireProducts(this.tenant.db, productIds, { activeOnly: true });
    const quantities = await toBaseQuantities(this.tenant.db, input.items.map((i) => ({ ...i, quantity: i.orderedQty })), 'items');

    const id = await this.audit.track(
      { action: 'purchase_order.create', entityType: 'PurchaseOrder', metadata: { supplierId: input.supplierId } },
      () =>
        this.tenant.db.$transaction(async (tx) => {
          const poNumber =
            input.poNumber ??
            (await nextDocumentNumber(tx, 'PO', async (start) =>
              (await tx.purchaseOrder.findFirst({ where: { poNumber: { startsWith: start } }, orderBy: { poNumber: 'desc' } }))?.poNumber,
            ));
          if (await tx.purchaseOrder.findFirst({ where: { poNumber } })) {
            throw Errors.conflict('PO_NUMBER_TAKEN', `Purchase order number ${poNumber} is already used.`, { poNumber: 'Already used.' });
          }
          const po = await tx.purchaseOrder.create({
            data: {
              organizationId,
              poNumber,
              supplierId: input.supplierId,
              warehouseId: input.warehouseId,
              expectedAt: input.expectedAt,
              note: input.note,
              createdById,
            },
          });
          await tx.purchaseOrderItem.createMany({
            data: input.items.map((item, i) => ({
              organizationId,
              purchaseOrderId: po.id,
              productId: item.productId,
              orderedQty: quantities[i]!,
              unitCost: item.unitCost,
            })),
          });
          return po.id;
        }),
    );
    return this.getPurchaseOrder(id);
  }

  async issuePurchaseOrder(id: string) {
    await this.audit.track({ action: 'purchase_order.issue', entityType: 'PurchaseOrder', entityId: id }, () =>
      this.tenant.db.$transaction(async (tx) => {
        await lockDocument(tx, 'PurchaseOrder', id, 'Purchase order');
        const po = await tx.purchaseOrder.findUniqueOrThrow({ where: { id } });
        if (po.status !== 'DRAFT') throw Errors.conflict('INVALID_STATUS', 'Only draft purchase orders can be issued.');
        await tx.purchaseOrder.update({ where: { id }, data: { status: 'ISSUED', issuedAt: new Date() } });
      }),
    );
    return this.getPurchaseOrder(id);
  }

  async cancelPurchaseOrder(id: string) {
    await this.audit.track({ action: 'purchase_order.cancel', entityType: 'PurchaseOrder', entityId: id }, () =>
      this.tenant.db.$transaction(async (tx) => {
        await lockDocument(tx, 'PurchaseOrder', id, 'Purchase order');
        const po = await tx.purchaseOrder.findUniqueOrThrow({ where: { id } });
        if (po.status !== 'DRAFT' && po.status !== 'ISSUED') {
          throw Errors.conflict('INVALID_STATUS', 'A purchase order that has received goods cannot be cancelled.');
        }
        await tx.purchaseOrder.update({ where: { id }, data: { status: 'CANCELLED', cancelledAt: new Date() } });
      }),
    );
    return this.getPurchaseOrder(id);
  }

  /**
   * Receives goods against an issued purchase order (partial or full), all in ONE transaction:
   * GRN row, PO line receivedQty, PO status, AVAILABLE stock + ledger row (Member 2),
   * a FIFO cost layer per line, optional batch/expiry, and the new weighted average cost.
   * Only the quantity received now is added to stock (BB-05). A second request for the
   * same PO waits for the first (row lock) and is checked against the new numbers.
   */
  async commitGrnReceipt(poId: string, body: ReceiveGrnInput, actorUserId: string): Promise<CommitGrnReceiptResult> {
    const organizationId = currentOrganizationId();
    const quantities = await toBaseQuantities(this.tenant.db, body.lines.map((l) => ({ ...l, quantity: l.receiveNowQty })), 'lines');
    const input = { ...body, lines: body.lines.map((l, i) => ({ ...l, receiveNowQty: quantities[i]! })) };
    const receivedAt = input.receivedAt ?? new Date();
    if (receivedAt.getTime() > Date.now() + 5 * 60_000) throw Errors.validation({ receivedAt: 'The receipt date cannot be in the future.' });

    return this.audit.track(
      { action: 'purchase_order.receive', entityType: 'PurchaseOrder', entityId: poId, metadata: { lines: input.lines.length } },
      () =>
        this.tenant.db.$transaction(async (tx) => {
          await lockDocument(tx, 'PurchaseOrder', poId, 'Purchase order');
          const po = await tx.purchaseOrder.findUniqueOrThrow({ where: { id: poId }, include: { items: true } });
          if (po.status !== 'ISSUED' && po.status !== 'PARTIAL') {
            throw Errors.conflict('INVALID_STATUS', `Purchase order ${po.poNumber} is ${po.status} and cannot receive goods.`);
          }
          const poLines: PoLineInput[] = po.items.map((item) => ({
            productId: item.productId,
            orderedQty: Number(item.orderedQty),
            receivedQty: Number(item.receivedQty),
            unitCost: Number(item.unitCost),
          }));
          const receipt: GrnReceiptInput = {
            grnNumber: input.grnNumber ?? '',
            poNumber: po.poNumber,
            warehouseId: po.warehouseId,
            receivedAt,
            lines: input.lines,
          };
          // Member 3's pure check first: unknown product, zero or over-receipt -> 400, nothing written.
          planGrnReceipt({ organizationId, grnId: '__validate__', poLines, receipt });

          const grnNumber =
            input.grnNumber ??
            (await nextDocumentNumber(tx, 'GRN', async (start) =>
              (await tx.goodsReceiptNote.findFirst({ where: { grnNumber: { startsWith: start } }, orderBy: { grnNumber: 'desc' } }))?.grnNumber,
            ));
          if (await tx.goodsReceiptNote.findFirst({ where: { grnNumber } })) {
            throw Errors.conflict('GRN_NUMBER_TAKEN', `Goods receipt ${grnNumber} was already recorded.`, { grnNumber: 'Already used.' });
          }
          const grn = await tx.goodsReceiptNote.create({
            data: {
              organizationId,
              grnNumber,
              purchaseOrderId: po.id,
              warehouseId: po.warehouseId,
              receivedAt,
              createdById: actorUserId,
              note: input.note,
            },
          });
          const plan = planGrnReceipt({ organizationId, grnId: grn.id, poLines, receipt: { ...receipt, grnNumber } });

          await lockProducts(tx, input.lines.map((l) => l.productId));
          for (const [index, layer] of plan.costLayersToCreate.entries()) {
            const line = input.lines[index]!;
            const product = await tx.product.findUniqueOrThrow({ where: { id: layer.productId } });
            let batchId: string | null = null;
            if (line.batchNumber) {
              const batch = await tx.productBatch.upsert({
                where: { organizationId_productId_batchNumber: { organizationId, productId: layer.productId, batchNumber: line.batchNumber } },
                create: { organizationId, productId: layer.productId, batchNumber: line.batchNumber, expiresAt: line.expiresAt ?? null },
                update: line.expiresAt ? { expiresAt: line.expiresAt } : {},
              });
              batchId = batch.id;
            } else if (product.hasBatch || product.hasExpiry) {
              throw Errors.validation({ lines: `${product.name} needs a batch number${product.hasExpiry ? ' and expiry date' : ''}.` });
            }
            if (product.hasExpiry && !line.expiresAt) throw Errors.validation({ lines: `${product.name} needs an expiry date.` });

            // WAC over the whole organization: units on hand (all layers) before this receipt.
            const onHand = await tx.costLayer.aggregate({ where: { productId: layer.productId }, _sum: { remainingQty: true } });
            const wac = calculateWacAfterReceipt(
              Number(onHand._sum.remainingQty ?? 0),
              Number(product.avgCostPerUnit),
              layer.receivedQty,
              layer.unitCost,
            );

            await this.stock.addStock(tx, organizationId, layer.productId, po.warehouseId, layer.receivedQty, {
              type: 'PURCHASE_RECEIPT',
              batchId,
              layers: [
                {
                  quantity: layer.receivedQty,
                  unitCost: layer.unitCost,
                  receivedAt,
                  batchId,
                  expiresAt: line.expiresAt ?? null,
                  source: 'GRN',
                  grnId: grn.id,
                },
              ],
              referenceType: 'GoodsReceiptNote',
              referenceId: grn.id,
              actorUserId,
            });
            await tx.product.update({ where: { id: layer.productId }, data: { avgCostPerUnit: wac.newAvgCost } });
          }

          for (const line of plan.updatedLines) {
            await tx.purchaseOrderItem.updateMany({
              where: { purchaseOrderId: po.id, productId: line.productId },
              data: { receivedQty: line.newReceivedQty },
            });
          }
          await tx.purchaseOrder.update({ where: { id: po.id }, data: { status: plan.updatedPoStatus } });

          return { grnId: grn.id, grnNumber, updatedPoStatus: plan.updatedPoStatus, updatedLines: plan.updatedLines };
        }),
    );
  }

  // ── Smart replenishment ─────────────────────────────────────────────────────

  /**
   * Products at or below their minimum level, with a suggested order quantity:
   * maxStockLevel - (available + still expected from open purchase orders).
   * "available" here already excludes reserved units (Member 2's AVAILABLE bucket),
   * so reservedStock is NOT subtracted a second time.
   */
  async reorderSuggestions() {
    const products = await this.tenant.db.product.findMany({
      where: { status: 'ACTIVE', minStockLevel: { gt: 0 } },
      include: { stockBalances: { where: { quality: { in: ['AVAILABLE', 'RESERVED'] } } } },
      orderBy: { name: 'asc' },
    });
    const openLines = await this.tenant.db.purchaseOrderItem.findMany({
      where: { purchaseOrder: { status: { in: ['DRAFT', 'ISSUED', 'PARTIAL'] } } },
      select: { productId: true, orderedQty: true, receivedQty: true },
    });
    const pending = new Map<string, number>();
    for (const l of openLines) pending.set(l.productId, (pending.get(l.productId) ?? 0) + Number(l.orderedQty) - Number(l.receivedQty));

    const items = [];
    for (const p of products) {
      const available = p.stockBalances.filter((b) => b.quality === 'AVAILABLE').reduce((s, b) => s + Number(b.quantity), 0);
      const reserved = p.stockBalances.filter((b) => b.quality === 'RESERVED').reduce((s, b) => s + Number(b.quantity), 0);
      if (available > Number(p.minStockLevel)) continue;
      const pendingPoQty = round4(pending.get(p.id) ?? 0);
      const maxStock = Math.max(Number(p.maxStockLevel), Number(p.minStockLevel));
      items.push({
        productId: p.id,
        sku: p.sku,
        name: p.name,
        unitLabel: p.unitLabel,
        available: round4(available),
        reserved: round4(reserved),
        minStockLevel: Number(p.minStockLevel),
        maxStockLevel: Number(p.maxStockLevel),
        pendingPoQty,
        avgCostPerUnit: Number(p.avgCostPerUnit),
        suggestedQty: calculateSuggestedReorder({ maxStock, availableStock: available, pendingPoQty }),
      });
    }
    return { items };
  }
}
