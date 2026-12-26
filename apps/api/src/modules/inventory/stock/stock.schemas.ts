import { z } from 'zod';
import { unitName } from '../products/units.js';

/** What is applied and stored in an approval request: always base units. */
export const adjustStockSchema = z.strictObject({
  productId: z.string().uuid(),
  warehouseId: z.string().uuid(),
  quantityChange: z.number().refine((n) => n !== 0, 'Quantity change cannot be zero.'),
  /** Cost per unit for a stock increase; defaults to the product's average cost. */
  unitCost: z.number().min(0).optional(),
  note: z.string().max(500).optional(),
});
export type AdjustStockInput = z.infer<typeof adjustStockSchema>;

/** The request body: the quantity may be typed in a bigger unit. unitCost stays per base unit. */
export const adjustStockBodySchema = adjustStockSchema.extend({ unit: unitName });
export type AdjustStockBody = z.infer<typeof adjustStockBodySchema>;
