import { ageInDays, agingBucket, analyseStock, type StockFacts } from './analysis.js';
import { calculateWacAfterPurchaseReturn } from './costing.service.js';

const facts = (f: Partial<StockFacts>): StockFacts => ({
  onHand: 100, available: 100, sold: 0, hadSale: (f.sold ?? 0) > 0, periodDays: 90, daysSinceFirstReceipt: 200, minStock: 0, maxStock: 0, ...f,
});

describe('stock analysis', () => {
  it('fast from 50% sold, slow below 20%, normal between', () => {
    expect(analyseStock(facts({ sold: 100 })).movement).toBe('Fast');
    expect(analyseStock(facts({ sold: 99 })).movement).toBe('Normal');
    expect(analyseStock(facts({ sold: 25 })).movement).toBe('Normal');
    expect(analyseStock(facts({ sold: 24 })).movement).toBe('Slow');
  });
  it('no sale: dead when it was here the whole period, new when it arrived during it', () => {
    expect(analyseStock(facts({})).movement).toBe('Dead');
    expect(analyseStock(facts({ daysSinceFirstReceipt: 90 })).movement).toBe('Dead');
    expect(analyseStock(facts({ daysSinceFirstReceipt: 89 })).movement).toBe('New');
    expect(analyseStock(facts({ onHand: 0, available: 0 })).movement).toBe('No stock');
    // Sold and returned: something moved, so it is not dead.
    expect(analyseStock(facts({ sold: 0, hadSale: true })).movement).toBe('Slow');
  });
  it('days of cover use the available stock and the average daily sale', () => {
    expect(analyseStock(facts({ sold: 90, available: 30 }))).toMatchObject({ averagePerDay: 1, daysOfCover: 30, risk: 'Low' });
    // New product: 20 sold in 10 days = 2 a day, not 20/90.
    expect(analyseStock(facts({ sold: 20, daysSinceFirstReceipt: 10, available: 20 }))).toMatchObject({ averagePerDay: 2, daysOfCover: 10, risk: 'Medium' });
    // First day: averaged over 7 days, so one sale is not a trend.
    expect(analyseStock(facts({ sold: 7, daysSinceFirstReceipt: 0 })).averagePerDay).toBe(1);
  });
  it('stockout risk limits: 7 and 14 days, the minimum, and nothing left', () => {
    const risk = (available: number, extra: Partial<StockFacts> = {}) => analyseStock(facts({ sold: 90, available, ...extra })).risk;
    expect([risk(7), risk(8), risk(14), risk(15)]).toEqual(['High', 'Medium', 'Medium', 'Low']);
    expect(risk(50, { minStock: 50 })).toBe('Medium');
    expect(risk(0)).toBe('Out of stock');
    expect(analyseStock(facts({ available: 0, sold: 0 })).risk).toBe('None');
    expect(analyseStock(facts({ available: 0, minStock: 1 })).risk).toBe('Out of stock');
    expect(analyseStock(facts({})).risk).toBe('None');
  });
  it('overstock: above the maximum, or above 180 days of sales without a maximum', () => {
    expect(analyseStock(facts({ maxStock: 80 })).overstock).toBe(20);
    expect(analyseStock(facts({ maxStock: 100 })).overstock).toBe(0);
    expect(analyseStock(facts({ onHand: 200, sold: 90 })).overstock).toBe(20);
    expect(analyseStock(facts({})).overstock).toBe(0); // no sale and no maximum: it is dead, not overstock
  });
  it('aging buckets at their edges', () => {
    expect([0, 30, 31, 60, 61, 90, 91, 180, 181].map(agingBucket)).toEqual(['d0', 'd0', 'd31', 'd31', 'd61', 'd61', 'd91', 'd91', 'd181']);
    const now = new Date('2026-12-27T12:00:00Z');
    expect(ageInDays(new Date('2026-12-26T13:00:00Z'), now)).toBe(0);
    expect(ageInDays(new Date('2027-01-01T00:00:00Z'), now)).toBe(0);
  });
});

describe('average cost after goods go back to the supplier', () => {
  it('is the reverse of the receipt', () => {
    // 100 @ 100 + 100 @ 120 = average 110; the second lot goes back.
    expect(calculateWacAfterPurchaseReturn(200, 110, 100, 120)).toBe(100);
    expect(calculateWacAfterPurchaseReturn(200, 110, 50, 120)).toBe(106.6667);
  });
  it('keeps the old average when nothing is left or the rest would be negative', () => {
    expect(calculateWacAfterPurchaseReturn(100, 110, 100, 120)).toBe(110);
    expect(calculateWacAfterPurchaseReturn(100, 10, 50, 120)).toBe(10);
  });
});
