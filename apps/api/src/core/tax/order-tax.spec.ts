import { calculateOrderTotals, roundMoney } from '@stocklayer/shared';
import { savedOrderTotals } from './order-tax.js';

describe('order tax', () => {
  it('adds tax on the subtotal of all lines', () => {
    expect(calculateOrderTotals([{ quantity: 100, unitPrice: 100 }, { quantity: 100, unitPrice: 120 }], 15)).toEqual({ subtotal: 22_000, taxRatePercent: 15, taxAmount: 3300, total: 25_300 });
  });
  it('without lines or without a rate there is no tax', () => {
    expect(calculateOrderTotals([], 15)).toMatchObject({ subtotal: 0, taxAmount: 0, total: 0 });
    expect(calculateOrderTotals([{ quantity: 2, unitPrice: 9.99 }], 0)).toMatchObject({ subtotal: 19.98, taxAmount: 0, total: 19.98 });
  });
  it('rounds once, half up, to 2 decimals', () => {
    expect(roundMoney(1.005)).toBe(1.01);
    expect(roundMoney(-0.004)).toBeCloseTo(0);
    // 3 x 0.33 = 0.99; 7.5% = 0.07425. Rounding each line would give 0.06.
    expect(calculateOrderTotals([1, 2, 3].map(() => ({ quantity: 1, unitPrice: 0.33 })), 7.5)).toMatchObject({ subtotal: 0.99, taxAmount: 0.07, total: 1.06 });
  });
  it('a saved order uses its own tax, never a new calculation', () => {
    const lines = [{ quantity: 10, unitPrice: 10 }];
    expect(savedOrderTotals({ taxRatePercent: '0', taxAmount: '0' }, lines)).toEqual({ subtotal: 100, taxRatePercent: 0, taxAmount: 0, total: 100 });
    expect(savedOrderTotals({ taxRatePercent: '15.00', taxAmount: '15.00' }, lines)).toEqual({ subtotal: 100, taxRatePercent: 15, taxAmount: 15, total: 115 });
  });
});
