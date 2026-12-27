import { derivePoStatus, planGrnReceipt, type PoLineInput } from './procurement.service.js';

const po = (): PoLineInput[] => [
  { productId: 'rice', orderedQty: 100, receivedQty: 0, unitCost: 100 },
  { productId: 'oil', orderedQty: 10, receivedQty: 4, unitCost: 650 },
];
const plan = (lines: { productId: string; receiveNowQty: number; unitCost?: number }[], poLines = po()) =>
  planGrnReceipt({
    organizationId: 'org', grnId: 'grn', poLines,
    receipt: { grnNumber: 'GRN-1', poNumber: 'PO-1', warehouseId: 'w', receivedAt: new Date('2026-12-27T00:00:00Z'), lines },
  });
const refused = (lines: Parameters<typeof plan>[0], message: RegExp) =>
  expect(() => plan(lines)).toThrow(expect.objectContaining({ code: 'VALIDATION_FAILED', fields: { lines: expect.stringMatching(message) } }));

describe('GRN planner', () => {
  it('partial receipt: only what arrived gets a cost layer and a stock line; the PO stays PARTIAL', () => {
    const r = plan([{ productId: 'rice', receiveNowQty: 60 }]);
    expect(r.updatedPoStatus).toBe('PARTIAL');
    expect(r.updatedLines).toEqual([
      { productId: 'rice', orderedQty: 100, newReceivedQty: 60, pendingQty: 40 },
      { productId: 'oil', orderedQty: 10, newReceivedQty: 4, pendingQty: 6 },
    ]);
    expect(r.costLayersToCreate).toHaveLength(1);
    expect(r.costLayersToCreate[0]).toMatchObject({ productId: 'rice', receivedQty: 60, remainingQty: 60, unitCost: 100, warehouseId: 'w', grnId: 'grn' });
    expect(r.stockLedgerPayloads).toMatchObject([{ productId: 'rice', qtyDelta: 60, referenceType: 'GRN' }]);
  });
  it('complete receipt: the rest of every line makes the PO COMPLETED', () => {
    const r = plan([{ productId: 'rice', receiveNowQty: 100 }, { productId: 'oil', receiveNowQty: 6 }]);
    expect(r.updatedPoStatus).toBe('COMPLETED');
    expect(r.updatedLines.every((l) => l.pendingQty === 0)).toBe(true);
  });
  it('the invoice price replaces the price of the order', () => {
    expect(plan([{ productId: 'rice', receiveNowQty: 1, unitCost: 95 }]).costLayersToCreate[0]!.unitCost).toBe(95);
    expect(plan([{ productId: 'rice', receiveNowQty: 1, unitCost: 0 }]).costLayersToCreate[0]!.unitCost).toBe(0);
  });
  it('over-receipt is refused, also over several lines of one receipt', () => {
    refused([{ productId: 'oil', receiveNowQty: 7 }], /only 6 can still be received/);
    refused([{ productId: 'rice', receiveNowQty: 60 }, { productId: 'rice', receiveNowQty: 41 }], /only 40/);
  });
  it('zero and negative quantities are refused', () => {
    refused([{ productId: 'rice', receiveNowQty: 0 }], /more than 0/);
    refused([{ productId: 'rice', receiveNowQty: -5 }], /more than 0/);
  });
  it('a product that is not on the order is refused', () => refused([{ productId: 'salt', receiveNowQty: 1 }], /not on this purchase order/));
  it('decimals do not block the last part (0.3 - 0.1 = 0.2)', () => {
    const r = plan([{ productId: 'kg', receiveNowQty: 0.2 }], [{ productId: 'kg', orderedQty: 0.3, receivedQty: 0.1, unitCost: 1 }]);
    expect(r.updatedPoStatus).toBe('COMPLETED');
  });
  it('does not change the lines it was given', () => {
    const lines = po();
    plan([{ productId: 'rice', receiveNowQty: 10 }], lines);
    expect(lines).toEqual(po());
  });
  it('status of a PO without lines or without receipts', () => {
    expect(derivePoStatus([])).toBe('DRAFT');
    expect(derivePoStatus([{ productId: 'a', orderedQty: 1, receivedQty: 0, unitCost: 1 }])).toBe('ISSUED');
  });
});
