import { z } from 'zod';

export const adjustStockSchema = z.object({
  productId: z.string().uuid(),
  warehouseId: z.string().uuid(),
  quantityChange: z.number().refine((n) => n !== 0, 'Quantity change cannot be zero.'),
  /** Cost per unit for a stock increase; defaults to the product's average cost. */
  unitCost: z.number().min(0).optional(),
  note: z.string().max(500).optional(),
});
export type AdjustStockInput = z.infer<typeof adjustStockSchema>;
