import { describe, it, expect } from "vitest"; // Jest হলে: from "@jest/globals"
import {
  calculateFifoIssue,
  calculateWacAfterReceipt,
  calculateSuggestedReorder,
  CostLayerInput,
} from "../services/costing.service";

describe("Member 3 - Costing & Reorder Engine", () => {
  it("calculates FIFO COGS and remaining layers using brief sample data", () => {
    const layers: CostLayerInput[] = [
      {
        id: "layer-1",
        remainingQty: 100,
        unitCost: 100,
        receivedAt: new Date("2026-01-01T00:00:00Z"),
      },
      {
        id: "layer-2",
        remainingQty: 100,
        unitCost: 120,
        receivedAt: new Date("2026-01-05T00:00:00Z"),
      },
    ];

    const result = calculateFifoIssue(layers, 150);

    expect(result.totalCogs).toBe(16000);
    expect(result.shortageQty).toBe(0);
    expect(result.consumedLayers).toEqual([
      { layerId: "layer-1", usedQty: 100, unitCost: 100 },
      { layerId: "layer-2", usedQty: 50, unitCost: 120 },
    ]);
    expect(result.remainingLayers).toEqual([
      { layerId: "layer-2", remainingQty: 50, unitCost: 120 },
    ]);
  });

  it("flags shortage when requested FIFO issue exceeds available layers", () => {
    const layers: CostLayerInput[] = [
      {
        id: "layer-1",
        remainingQty: 40,
        unitCost: 100,
        receivedAt: new Date("2026-01-01T00:00:00Z"),
      },
    ];

    const result = calculateFifoIssue(layers, 60);

    expect(result.totalCogs).toBe(4000);
    expect(result.shortageQty).toBe(20);
    expect(result.remainingLayers).toEqual([]);
  });

  it("recalculates WAC correctly after a receipt", () => {
    const wac = calculateWacAfterReceipt(100, 100, 100, 120);

    expect(wac.newQty).toBe(200);
    expect(wac.newAvgCost).toBe(110);
  });

  it("calculates suggested reorder considering reserved stock and pending PO", () => {
    const reorderQty = calculateSuggestedReorder({
      maxStock: 500,
      availableStock: 120,
      reservedStock: 20,
      pendingPoQty: 50,
    });

    // effectiveStock = 120 - 20 + 50 = 150 -> max(0, 500 - 150) = 350
    expect(reorderQty).toBe(350);
  });

  it("returns 0 reorder quantity when stock already meets or exceeds maxStock", () => {
    const reorderQty = calculateSuggestedReorder({
      maxStock: 200,
      availableStock: 220,
      reservedStock: 0,
      pendingPoQty: 0,
    });

    expect(reorderQty).toBe(0);
  });
});