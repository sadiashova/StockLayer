/**
 * STOCK ANALYSIS RULES (Member 3). Every number here is OUR assumption, written down in
 * docs/DECISIONS.md (D92). Pure functions: no database, easy to test and to explain.
 */
export const ANALYSIS = {
  /** Sold / (sold + on hand) in the period. */
  fastSellThrough: 0.5,
  slowSellThrough: 0.2,
  /** Days of cover: how long the available stock lasts at the average daily sale. */
  highRiskDays: 7,
  mediumRiskDays: 14,
  overstockDays: 180,
  /** A product that is new is averaged over at least this many days. */
  minAverageDays: 7,
  /** Yearly cost of keeping stock (rent, money, damage) as a part of its value. */
  holdingCostPerYear: 0.2,
} as const;

export type Movement = 'Fast' | 'Normal' | 'Slow' | 'Dead' | 'New' | 'No stock';
export type StockoutRisk = 'Out of stock' | 'High' | 'Medium' | 'Low' | 'None';

export interface StockFacts {
  /** Available + reserved. */
  onHand: number;
  available: number;
  /** Units dispatched minus units returned by customers in the period. */
  sold: number;
  /** A sale happened in the period (also when it was returned later). */
  hadSale: boolean;
  periodDays: number;
  /** Days since the product first arrived; null when it never arrived. */
  daysSinceFirstReceipt: number | null;
  minStock: number;
  maxStock: number;
}

export interface StockVerdict {
  averagePerDay: number;
  daysOfCover: number | null;
  movement: Movement;
  overstock: number;
  risk: StockoutRisk;
}

const r2 = (n: number) => Math.round(n * 100) / 100;

export function analyseStock(f: StockFacts): StockVerdict {
  const sold = Math.max(0, f.sold);
  const known = f.daysSinceFirstReceipt ?? f.periodDays;
  const averageDays = Math.min(f.periodDays, Math.max(ANALYSIS.minAverageDays, known));
  const perDay = sold / averageDays;
  const cover = perDay > 0 ? Math.max(0, f.available) / perDay : null;

  let movement: Movement;
  if (sold > 0) {
    const sellThrough = sold / (sold + Math.max(0, f.onHand));
    movement = sellThrough >= ANALYSIS.fastSellThrough ? 'Fast' : sellThrough < ANALYSIS.slowSellThrough ? 'Slow' : 'Normal';
  } else if (f.onHand <= 0) movement = 'No stock';
  else if (f.hadSale) movement = 'Slow';
  else movement = known < f.periodDays ? 'New' : 'Dead';

  let risk: StockoutRisk;
  if (f.available <= 0) risk = perDay > 0 || f.minStock > 0 ? 'Out of stock' : 'None';
  else if (cover !== null && cover <= ANALYSIS.highRiskDays) risk = 'High';
  else if ((cover !== null && cover <= ANALYSIS.mediumRiskDays) || (f.minStock > 0 && f.available <= f.minStock)) risk = 'Medium';
  else risk = perDay > 0 ? 'Low' : 'None';

  const ceiling = f.maxStock > 0 ? f.maxStock : perDay > 0 ? perDay * ANALYSIS.overstockDays : Infinity;
  return {
    averagePerDay: r2(perDay),
    daysOfCover: cover === null ? null : Math.round(cover * 10) / 10,
    movement,
    overstock: Number.isFinite(ceiling) ? r2(Math.max(0, f.onHand - ceiling)) : 0,
    risk,
  };
}

export const AGING_BUCKETS = [
  { key: 'd0', label: '0-30 days', upTo: 30 },
  { key: 'd31', label: '31-60 days', upTo: 60 },
  { key: 'd61', label: '61-90 days', upTo: 90 },
  { key: 'd91', label: '91-180 days', upTo: 180 },
  { key: 'd181', label: 'Over 180 days', upTo: Infinity },
] as const;
export type AgingKey = (typeof AGING_BUCKETS)[number]['key'];

/** Whole days since the goods were first received (transfers and returns keep that date). */
export function ageInDays(receivedAt: Date, now: Date): number {
  return Math.max(0, Math.floor((now.getTime() - receivedAt.getTime()) / 86_400_000));
}
export function agingBucket(days: number): AgingKey {
  return AGING_BUCKETS.find((b) => days <= b.upTo)!.key;
}
