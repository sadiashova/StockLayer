import { z } from 'zod';

// One shape for every report. The page and the CSV file are made from the same object,
// so the numbers on the screen and in the file cannot be different.

export type ReportColumnType = 'text' | 'number' | 'money' | 'percent' | 'date' | 'datetime';

export interface ReportColumn {
  key: string;
  label: string;
  type: ReportColumnType;
}

export type ReportCell = string | number | null;
export type ReportRow = Record<string, ReportCell>;

export interface ReportTable {
  key: string;
  title: string;
  organization: string;
  currency: string;
  /** ISO time when the numbers were read. */
  generatedAt: string;
  /** The filters that were used, in words, e.g. { label: "From", value: "2026-12-01" }. */
  filters: { label: string; value: string }[];
  /** Formulas and assumptions the reader needs. */
  notes: string[];
  columns: ReportColumn[];
  rows: ReportRow[];
  totals: ReportRow | null;
}

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use the format YYYY-MM-DD.');

/** Optional date range (whole days, Asia/Dhaka) and warehouse. */
export const reportFilterSchema = z
  .object({ from: day.optional(), to: day.optional(), warehouseId: z.uuid().optional() })
  .refine((q) => !q.from || !q.to || q.from <= q.to, { path: ['to'], message: '"To" must be on or after "From".' });
export type ReportFilter = z.infer<typeof reportFilterSchema>;

// ---------- Large stock adjustments ----------

/** A manual adjustment above either limit needs a second person (decision D83). */
export const LARGE_ADJUSTMENT = { units: 100, value: 50_000 } as const;

/** True when the adjustment must go to the approval workflow. Exactly on the limit is still allowed. */
export function isLargeAdjustment(quantityChange: number, unitCost: number): boolean {
  const units = Math.abs(quantityChange);
  return units > LARGE_ADJUSTMENT.units || units * unitCost > LARGE_ADJUSTMENT.value;
}

export const salesReportFilterSchema = z
  .object({
    from: day.optional(),
    to: day.optional(),
    warehouseId: z.uuid().optional(),
    groupBy: z.enum(['product', 'customer', 'day', 'warehouse']).default('product'),
  })
  .refine((q) => !q.from || !q.to || q.from <= q.to, { path: ['to'], message: '"To" must be on or after "From".' });
export type SalesReportFilter = z.infer<typeof salesReportFilterSchema>;

export const expiryReportFilterSchema = z.object({
  warehouseId: z.uuid().optional(),
  /** Batches that expire within this many days count as "near expiry". */
  days: z.coerce.number().int().min(1).max(730).default(30),
  status: z.enum(['attention', 'expired', 'near', 'all']).default('attention'),
});
export type ExpiryReportFilter = z.infer<typeof expiryReportFilterSchema>;
