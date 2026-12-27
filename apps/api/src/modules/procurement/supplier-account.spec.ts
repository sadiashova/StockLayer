import { receiptAmounts } from './supplier-account.js';

const back = (id: string, day: number, quantity: number, unitCost: number) => ({ id, at: new Date(2026, 0, day), lines: [{ quantity, unitCost }] });

describe('supplier account amounts', () => {
  it('tax is added to the goods received; a return takes it off in proportion', () => {
    const r = receiptAmounts({ taxRatePercent: 15, lines: [{ quantity: 100, unitCost: 100 }], returns: [back('a', 2, 25, 100)] });
    expect(r.received).toEqual({ goods: 10_000, tax: 1500, total: 11_500 });
    expect(r.returns).toEqual([{ id: 'a', goods: 2500, tax: 375, total: 2875 }]);
  });
  it('many small returns of everything take off exactly what was added', () => {
    const returns = Array.from({ length: 7 }, (_, i) => back(`r${i}`, i + 1, 1, 0.33));
    const r = receiptAmounts({ taxRatePercent: 7.5, lines: [{ quantity: 7, unitCost: 0.33 }], returns });
    const sum = (k: 'goods' | 'tax' | 'total') => r.returns.reduce((s, x) => s + x[k], 0);
    expect(sum('goods')).toBeCloseTo(r.received.goods, 8);
    expect(sum('tax')).toBeCloseTo(r.received.tax, 8);
    expect(sum('total')).toBeCloseTo(r.received.total, 8);
  });
  it('returns count in the order they happened, and zero tax changes nothing', () => {
    const r = receiptAmounts({ taxRatePercent: 0, lines: [{ quantity: 10, unitCost: 5 }], returns: [back('late', 9, 1, 5), back('early', 2, 2, 5)] });
    expect(r.returns).toEqual([{ id: 'early', goods: 10, tax: 0, total: 10 }, { id: 'late', goods: 5, tax: 0, total: 5 }]);
    expect(r.received).toEqual({ goods: 50, tax: 0, total: 50 });
  });
});
