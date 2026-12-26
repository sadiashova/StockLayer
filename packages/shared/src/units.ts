// Units of measurement. Every stored quantity is in the product's BASE unit (e.g. pcs).
// Bigger units only convert what a person types: 2 carton x 24 = 48 pcs.

export interface UnitRule {
  name: string;
  /** Base units in one of this unit; always more than 1. */
  factor: number;
}

/** Quantity in base units, rounded to the 4 decimals the database keeps. */
export function toBaseQuantity(quantity: number, factor: number): number {
  return Math.round(quantity * factor * 10_000) / 10_000;
}

/** 130 pcs with carton = 120 and box = 10 becomes "1 carton + 1 box". The biggest unit comes first. */
export function describeInUnits(quantity: number, baseUnit: string, units: readonly UnitRule[]): string {
  let left = Math.abs(quantity);
  const parts: string[] = [];
  for (const u of [...units].sort((a, b) => b.factor - a.factor)) {
    if (!(u.factor > 1)) continue;
    const count = Math.floor(left / u.factor + 1e-9);
    if (count > 0) {
      parts.push(`${count.toLocaleString('en-US')} ${u.name}`);
      left = Math.max(0, Math.round((left - count * u.factor) * 10_000) / 10_000);
    }
  }
  if (left > 0 || parts.length === 0) parts.push(`${left.toLocaleString('en-US', { maximumFractionDigits: 4 })} ${baseUnit}`);
  return `${quantity < 0 ? '-' : ''}${parts.join(' + ')}`;
}
