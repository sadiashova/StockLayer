import { Injectable } from '@nestjs/common';
import { TenantPrismaService, type TenantTx } from '../../core/tenancy/tenant-prisma.service.js';

export interface CostLayerInput {
  id: string;
  remainingQty: number;
  unitCost: number;
  receivedAt: Date;
}

export interface FifoResult {
  totalCogs: number;
  consumedLayers: { layerId: string; usedQty: number; unitCost: number }[];
  remainingLayers: { layerId: string; remainingQty: number; unitCost: number }[];
  shortageQty: number;
}

export interface ReorderCalculationParams {
  maxStock: number;
  availableStock: number;
  reservedStock?: number;
  pendingPoQty?: number;
}

// FIFO: সবচেয়ে পুরোনো receipt layer থেকে আগে খরচ কাটে
export function calculateFifoIssue(
  layers: CostLayerInput[],
  issueQty: number,
): FifoResult {
  const sorted = [...layers].sort(
    (a, b) => a.receivedAt.getTime() - b.receivedAt.getTime(),
  );

  let needed = issueQty;
  let totalCogs = 0;
  const consumedLayers: FifoResult['consumedLayers'] = [];
  const remainingLayers: FifoResult['remainingLayers'] = [];

  for (const layer of sorted) {
    if (needed <= 0) {
      remainingLayers.push({
        layerId: layer.id,
        remainingQty: layer.remainingQty,
        unitCost: layer.unitCost,
      });
      continue;
    }

    const used = Math.min(layer.remainingQty, needed);
    totalCogs += used * layer.unitCost;
    needed -= used;

    if (used > 0) {
      consumedLayers.push({
        layerId: layer.id,
        usedQty: used,
        unitCost: layer.unitCost,
      });
    }

    const left = layer.remainingQty - used;
    if (left > 0) {
      remainingLayers.push({
        layerId: layer.id,
        remainingQty: left,
        unitCost: layer.unitCost,
      });
    }
  }

  return {
    totalCogs: Number(totalCogs.toFixed(2)),
    consumedLayers,
    remainingLayers,
    shortageQty: Number(Math.max(0, needed).toFixed(4)),
  };
}

// WAC: নতুন রিসিটের পর গড় খরচ বের করে
export function calculateWacAfterReceipt(
  currentQty: number,
  currentAvgCost: number,
  receiptQty: number,
  receiptUnitCost: number,
): { newQty: number; newAvgCost: number } {
  const totalQty = currentQty + receiptQty;
  if (totalQty <= 0) return { newQty: 0, newAvgCost: 0 };

  const totalValue = currentQty * currentAvgCost + receiptQty * receiptUnitCost;
  return {
    newQty: totalQty,
    newAvgCost: Number((totalValue / totalQty).toFixed(4)),
  };
}

/**
 * Average cost after goods go back to the supplier: the reverse of a receipt.
 * The old average stays when nothing is left, or when the rest would have a negative value.
 */
export function calculateWacAfterPurchaseReturn(currentQty: number, currentAvgCost: number, returnQty: number, returnUnitCost: number): number {
  const left = currentQty - returnQty;
  const value = currentQty * currentAvgCost - returnQty * returnUnitCost;
  if (left <= 0.00005 || value < 0) return currentAvgCost;
  return Number((value / left).toFixed(4));
}

// Suggested Reorder Quantity: available + pending PO বিবেচনায়
export function calculateSuggestedReorder(
  params: ReorderCalculationParams,
): number {
  const effectiveStock =
    params.availableStock -
    (params.reservedStock ?? 0) +
    (params.pendingPoQty ?? 0);

  return Math.max(0, Number((params.maxStock - effectiveStock).toFixed(4)));
}

@Injectable()
export class CostingService {
  constructor(private readonly tenant: TenantPrismaService) {}

  calculateFifoIssue(layers: CostLayerInput[], issueQty: number): FifoResult {
    return calculateFifoIssue(layers, issueQty);
  }

  calculateWacAfterReceipt(
    currentQty: number,
    currentAvgCost: number,
    receiptQty: number,
    receiptUnitCost: number,
  ): { newQty: number; newAvgCost: number } {
    return calculateWacAfterReceipt(
      currentQty,
      currentAvgCost,
      receiptQty,
      receiptUnitCost,
    );
  }

  calculateSuggestedReorder(params: ReorderCalculationParams): number {
    return calculateSuggestedReorder(params);
  }

  /**
   * Active (remainingQty > 0) FIFO cost layers of one product in one warehouse,
   * oldest first. The tenant client limits them to the logged-in organization.
   * Pass `tx` when calling from inside a transaction.
   */
  async fetchFifoLayers(productId: string, warehouseId: string, tx?: TenantTx): Promise<CostLayerInput[]> {
    const client = tx ?? this.tenant.db;
    const rows = await client.costLayer.findMany({
      where: { productId, warehouseId, remainingQty: { gt: 0 } },
      orderBy: { receivedAt: 'asc' },
      select: { id: true, remainingQty: true, unitCost: true, receivedAt: true },
    });

    return rows.map((r) => ({
      id: r.id,
      remainingQty: Number(r.remainingQty),
      unitCost: Number(r.unitCost),
      receivedAt: r.receivedAt,
    }));
  }
}
