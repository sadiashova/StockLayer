import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../core/prisma/prisma.service.js';
import type { PrismaClient } from '../../generated/prisma/client.js';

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

// The transaction client type Prisma exposes inside $transaction callbacks.
type TxClient = Omit<PrismaClient, '$connect' | '$disconnect' | '$on' | '$transaction' | '$use' | '$extends'>;

@Injectable()
export class CostingService {
  constructor(private readonly db: PrismaService) {}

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
   * Fetches active (remainingQty > 0) FIFO cost layers for a product/warehouse
   * scoped to the given organization. Accepts an optional transaction client so
   * callers inside a $transaction can pass their `tx` handle.
   */
  async fetchFifoLayers(
    organizationId: string,
    productId: string,
    warehouseId: string,
    tx?: TxClient,
  ): Promise<CostLayerInput[]> {
    const client = tx ?? this.db;
    const rows = await client.costLayer.findMany({
      where: {
        organizationId,
        productId,
        warehouseId,
        remainingQty: { gt: 0 },
      },
      orderBy: { receivedAt: 'asc' },
      select: {
        id: true,
        remainingQty: true,
        unitCost: true,
        receivedAt: true,
      },
    });

    return rows.map((r) => ({
      id: r.id,
      remainingQty: Number(r.remainingQty),
      unitCost: Number(r.unitCost),
      receivedAt: r.receivedAt,
    }));
  }
}
