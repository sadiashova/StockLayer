import { describe, it, expect, vi } from 'vitest';
import {
  calculateFifoIssue,
  calculateWacAfterReceipt,
  calculateSuggestedReorder,
  CostingService,
  type CostLayerInput,
} from './costing.service.js';

describe('Costing & Reorder Engine', () => {
  it('calculates FIFO COGS and remaining layers using brief sample data', () => {
    const layers: CostLayerInput[] = [
      {
        id: 'layer-1',
        remainingQty: 100,
        unitCost: 100,
        receivedAt: new Date('2026-01-01T00:00:00Z'),
      },
      {
        id: 'layer-2',
        remainingQty: 100,
        unitCost: 120,
        receivedAt: new Date('2026-01-05T00:00:00Z'),
      },
    ];

    const result = calculateFifoIssue(layers, 150);

    expect(result.totalCogs).toBe(16000);
    expect(result.shortageQty).toBe(0);
    expect(result.consumedLayers).toEqual([
      { layerId: 'layer-1', usedQty: 100, unitCost: 100 },
      { layerId: 'layer-2', usedQty: 50, unitCost: 120 },
    ]);
    expect(result.remainingLayers).toEqual([
      { layerId: 'layer-2', remainingQty: 50, unitCost: 120 },
    ]);
  });

  it('flags shortage when requested FIFO issue exceeds available layers', () => {
    const layers: CostLayerInput[] = [
      {
        id: 'layer-1',
        remainingQty: 40,
        unitCost: 100,
        receivedAt: new Date('2026-01-01T00:00:00Z'),
      },
    ];

    const result = calculateFifoIssue(layers, 60);

    expect(result.totalCogs).toBe(4000);
    expect(result.shortageQty).toBe(20);
    expect(result.remainingLayers).toEqual([]);
  });

  it('recalculates WAC correctly after a receipt', () => {
    const wac = calculateWacAfterReceipt(100, 100, 100, 120);

    expect(wac.newQty).toBe(200);
    expect(wac.newAvgCost).toBe(110);
  });

  it('calculates suggested reorder considering reserved stock and pending PO', () => {
    const reorderQty = calculateSuggestedReorder({
      maxStock: 500,
      availableStock: 120,
      reservedStock: 20,
      pendingPoQty: 50,
    });

    // effectiveStock = 120 - 20 + 50 = 150 -> max(0, 500 - 150) = 350
    expect(reorderQty).toBe(350);
  });

  it('returns 0 reorder quantity when stock already meets or exceeds maxStock', () => {
    const reorderQty = calculateSuggestedReorder({
      maxStock: 200,
      availableStock: 220,
      reservedStock: 0,
      pendingPoQty: 0,
    });

    expect(reorderQty).toBe(0);
  });
});

describe('Costing engine: edges', () => {
  const layer = (id: string, day: number, remainingQty: number, unitCost: number): CostLayerInput => ({
    id, remainingQty, unitCost, receivedAt: new Date(Date.UTC(2026, 0, day)),
  });

  it('uses the oldest layer first, also when the list is not sorted, and leaves newer layers whole', () => {
    const layers = [layer('new', 9, 50, 130), layer('old', 1, 10, 100), layer('middle', 5, 20, 120)];
    const result = calculateFifoIssue(layers, 15);
    expect(result.consumedLayers).toEqual([
      { layerId: 'old', usedQty: 10, unitCost: 100 },
      { layerId: 'middle', usedQty: 5, unitCost: 120 },
    ]);
    expect(result.remainingLayers).toEqual([
      { layerId: 'middle', remainingQty: 15, unitCost: 120 },
      { layerId: 'new', remainingQty: 50, unitCost: 130 },
    ]);
    expect(result).toMatchObject({ totalCogs: 1600, shortageQty: 0 });
    expect(layers.map((l) => l.id)).toEqual(['new', 'old', 'middle']); // the input is not changed
  });

  it('skips an empty layer, and an issue of 0 costs nothing', () => {
    expect(calculateFifoIssue([layer('empty', 1, 0, 100), layer('full', 2, 5, 110)], 2)).toMatchObject({
      totalCogs: 220,
      consumedLayers: [{ layerId: 'full', usedQty: 2, unitCost: 110 }],
    });
    expect(calculateFifoIssue([layer('a', 1, 5, 100)], 0)).toMatchObject({ totalCogs: 0, consumedLayers: [], shortageQty: 0 });
  });

  it('average cost: first receipt, rounding to 4 decimals, and no units at all', () => {
    expect(calculateWacAfterReceipt(0, 0, 10, 75)).toEqual({ newQty: 10, newAvgCost: 75 });
    expect(calculateWacAfterReceipt(1, 1, 2, 2).newAvgCost).toBe(1.6667);
    expect(calculateWacAfterReceipt(0, 50, 0, 0)).toEqual({ newQty: 0, newAvgCost: 0 });
  });

  it('the service gives the same results and reads only open layers, oldest first', async () => {
    const receivedAt = new Date(Date.UTC(2026, 0, 1));
    const findMany = vi.fn().mockResolvedValue([{ id: 'l1', remainingQty: '4.5', unitCost: '100', receivedAt }]);
    const db = { costLayer: { findMany } };
    const service = new CostingService({ db } as never);
    const layers = await service.fetchFifoLayers('p1', 'w1');
    expect(layers).toEqual([{ id: 'l1', remainingQty: 4.5, unitCost: 100, receivedAt }]);
    expect(findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { productId: 'p1', warehouseId: 'w1', remainingQty: { gt: 0 } },
      orderBy: { receivedAt: 'asc' },
    }));
    expect(service.calculateFifoIssue(layers, 5)).toMatchObject({ totalCogs: 450, shortageQty: 0.5 });
    expect(service.calculateWacAfterReceipt(100, 100, 100, 120).newAvgCost).toBe(110);
    expect(service.calculateSuggestedReorder({ maxStock: 100, availableStock: 30 })).toBe(70);
  });
});
