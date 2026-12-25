import { BadRequestException, Injectable } from '@nestjs/common';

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
  derivePoStatus(lines: PoLineInput[]): PoStatus {
    return derivePoStatus(lines);
  }

  planGrnReceipt(params: PlanGrnReceiptParams): GrnProcessResult {
    return planGrnReceipt(params);
  }
}