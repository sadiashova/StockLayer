import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../core/prisma/prisma.service.js';
import { CostingService } from './costing.service.js';
import type { PrismaClient } from '../../generated/prisma/client.js';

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

export interface CommitGrnReceiptParams {
  organizationId: string;
  poId: string;
  receipt: GrnReceiptInput;
}

export interface CreatePurchaseOrderParams {
  organizationId: string;
  supplierId: string;
  warehouseId: string;
  poNumber: string;
  items: {
    productId: string;
    orderedQty: number;
    unitCost: number;
  }[];
}

export interface CommitGrnReceiptResult {
  grnId: string;
  grnNumber: string;
  updatedPoStatus: PoStatus;
  updatedLines: GrnProcessResult['updatedLines'];
  stockLedgerPayloads: GrnProcessResult['stockLedgerPayloads'];
}

// The transaction client type Prisma exposes inside $transaction callbacks.
type TxClient = Omit<PrismaClient, '$connect' | '$disconnect' | '$on' | '$transaction' | '$use' | '$extends'>;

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

@Injectable()
export class ProcurementService {
  constructor(
    private readonly db: PrismaService,
    private readonly costing: CostingService,
  ) {}

  derivePoStatus(lines: PoLineInput[]): PoStatus {
    return derivePoStatus(lines);
  }

  planGrnReceipt(params: PlanGrnReceiptParams): GrnProcessResult {
    return planGrnReceipt(params);
  }

  /**
   * Creates a PurchaseOrder with its line items in one transaction.
   * Every row carries organizationId explicitly.
   */
  async createPurchaseOrder(params: CreatePurchaseOrderParams) {
    return this.db.purchaseOrder.create({
      data: {
        organizationId: params.organizationId,
        poNumber: params.poNumber,
        supplierId: params.supplierId,
        warehouseId: params.warehouseId,
        items: {
          create: params.items.map((item) => ({
            organizationId: params.organizationId,
            productId: item.productId,
            orderedQty: item.orderedQty,
            unitCost: item.unitCost,
          })),
        },
      },
      include: { items: true },
    });
  }

  /**
   * Persists a GRN receipt inside a single Prisma $transaction:
   *
   *  1. Fetches the PO + its items — always scoped by organizationId.
   *  2. Runs planGrnReceipt (pure validation/calculation).
   *  3. Inside the transaction:
   *     a. Creates the GoodsReceiptNote (organizationId-scoped).
   *     b. Updates each PurchaseOrderItem's receivedQty (organizationId-scoped).
   *     c. Updates the PurchaseOrder status (organizationId-scoped).
   *     d. Bulk-creates CostLayer rows (each carries organizationId).
   *
   * Returns identifiers and payloads the caller needs; does NOT write to the
   * stock ledger — that belongs to the inventory module.
   */
  async commitGrnReceipt(params: CommitGrnReceiptParams): Promise<CommitGrnReceiptResult> {
    const { organizationId, poId, receipt } = params;

    // 1. Load PO — organizationId in where prevents cross-tenant reads.
    const po = await this.db.purchaseOrder.findUnique({
      where: { id: poId, organizationId },
      include: {
        items: {
          where: { organizationId },
        },
      },
    });

    if (!po) {
      throw new NotFoundException(`PurchaseOrder ${poId} not found`);
    }

    if (po.status === 'COMPLETED' || po.status === 'CANCELLED') {
      throw new BadRequestException(
        `PurchaseOrder ${po.poNumber} is ${po.status} and cannot receive goods`,
      );
    }

    // 2. Validate with a sentinel grnId — pure logic, no DB side-effects.
    // Throws BadRequestException for over-receiving, unknown products, etc.
    // before we open a transaction and create any DB rows.
    const poLines: PoLineInput[] = po.items.map((item) => ({
      productId: item.productId,
      orderedQty: Number(item.orderedQty),
      receivedQty: Number(item.receivedQty),
      unitCost: Number(item.unitCost),
    }));

    planGrnReceipt({ organizationId, grnId: '__validate__', poLines, receipt });

    // 3. All writes inside a single transaction.
    return this.db.$transaction(async (tx: TxClient) => {
      // 3a. Create GRN — organizationId is explicit in data.
      const grn = await tx.goodsReceiptNote.create({
        data: {
          organizationId,
          grnNumber: receipt.grnNumber,
          purchaseOrderId: po.id,
          warehouseId: receipt.warehouseId,
          receivedAt: receipt.receivedAt,
        },
      });

      // Build final plan with the real grnId so CostLayer rows and
      // stockLedgerPayloads carry the persisted GRN id, not the sentinel.
      const plan = planGrnReceipt({
        organizationId,
        grnId: grn.id,
        poLines,
        receipt,
      });

      // 3b. Update each PurchaseOrderItem.receivedQty — organizationId-scoped.
      await Promise.all(
        plan.updatedLines.map((line) =>
          tx.purchaseOrderItem.updateMany({
            where: {
              organizationId,
              purchaseOrderId: po.id,
              productId: line.productId,
            },
            data: {
              receivedQty: line.newReceivedQty,
            },
          }),
        ),
      );

      // 3c. Update PurchaseOrder status — organizationId in where.
      await tx.purchaseOrder.update({
        where: { id: po.id, organizationId },
        data: { status: plan.updatedPoStatus },
      });

      // 3d. Bulk-create CostLayers — organizationId on every record.
      await tx.costLayer.createMany({
        data: plan.costLayersToCreate.map((layer) => ({
          organizationId: layer.organizationId,
          productId: layer.productId,
          warehouseId: layer.warehouseId,
          grnId: grn.id,
          receivedQty: layer.receivedQty,
          remainingQty: layer.remainingQty,
          unitCost: layer.unitCost,
          receivedAt: layer.receivedAt,
        })),
      });

      return {
        grnId: grn.id,
        grnNumber: grn.grnNumber,
        updatedPoStatus: plan.updatedPoStatus,
        updatedLines: plan.updatedLines,
        stockLedgerPayloads: plan.stockLedgerPayloads,
      };
    });
  }
}
