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

// FIFO: সবচেয়ে পুরোনো receipt layer থেকে আগে খরচ কাটে
export function calculateFifoIssue(
  layers: CostLayerInput[],
  issueQty: number
): FifoResult {
  const sorted = [...layers].sort(
    (a, b) => a.receivedAt.getTime() - b.receivedAt.getTime()
  );

  let needed = issueQty;
  let totalCogs = 0;
  const consumedLayers: FifoResult["consumedLayers"] = [];
  const remainingLayers: FifoResult["remainingLayers"] = [];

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

// WAC: নতুন রিসিটের পর গড় খরচ বের করে
export function calculateWacAfterReceipt(
  currentQty: number,
  currentAvgCost: number,
  receiptQty: number,
  receiptUnitCost: number
): { newQty: number; newAvgCost: number } {
  const totalQty = currentQty + receiptQty;
  if (totalQty <= 0) return { newQty: 0, newAvgCost: 0 };

  const totalValue = currentQty * currentAvgCost + receiptQty * receiptUnitCost;
  return {
    newQty: totalQty,
    newAvgCost: Number((totalValue / totalQty).toFixed(4)),
  };
}

// Suggested Reorder Quantity: available + pending PO বিবেচনায়
export function calculateSuggestedReorder(params: {
  maxStock: number;
  availableStock: number;
  reservedStock?: number;
  pendingPoQty?: number;
}): number {
  const effectiveStock =
    params.availableStock -
    (params.reservedStock ?? 0) +
    (params.pendingPoQty ?? 0);

  return Math.max(0, Number((params.maxStock - effectiveStock).toFixed(4)));
}