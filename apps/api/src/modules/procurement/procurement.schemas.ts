import { z } from 'zod';
import { unitName } from '../inventory/products/units.js';

// Request bodies for the procurement and finance endpoints (Zod, checked by ZodValidationPipe).
// organizationId is NEVER part of a body: it comes from the logged-in session only.

const money = z.number().min(0).max(1_000_000_000);
const quantity = z.number().positive().max(10_000_000);

export const createSupplierSchema = z.object({
  name: z.string().trim().min(1).max(200),
  contactName: z.string().trim().max(200).optional(),
  email: z.string().trim().email().max(200).optional(),
  phone: z.string().trim().max(40).optional(),
  address: z.string().trim().max(500).optional(),
});
export const updateSupplierSchema = createSupplierSchema.partial().extend({ isActive: z.boolean().optional() });

export const createPurchaseOrderSchema = z.object({
  supplierId: z.string().uuid(),
  warehouseId: z.string().uuid(),
  /** Optional: a number like PO-2026-00001 is given when empty. */
  poNumber: z.string().trim().min(1).max(50).optional(),
  expectedAt: z.coerce.date().optional(),
  note: z.string().max(500).optional(),
  items: z
    .array(z.object({ productId: z.string().uuid(), orderedQty: quantity, unit: unitName, unitCost: money }))
    .min(1)
    .max(100),
});

export const receiveGrnSchema = z.object({
  /** Optional: a number like GRN-2026-00001 is given when empty. A used number is refused (409). */
  grnNumber: z.string().trim().min(1).max(50).optional(),
  receivedAt: z.coerce.date().optional(),
  note: z.string().max(500).optional(),
  lines: z
    .array(
      z.object({
        productId: z.string().uuid(),
        receiveNowQty: quantity,
        /** Unit of receiveNowQty, e.g. "carton". unitCost is always per base unit. */
        unit: unitName,
        /** Overrides the PO line unit cost when given. */
        unitCost: money.optional(),
        batchNumber: z.string().trim().min(1).max(100).optional(),
        expiresAt: z.coerce.date().optional(),
      }),
    )
    .min(1)
    .max(100),
});

export const purchaseOrderListQuerySchema = z.object({
  status: z.enum(['DRAFT', 'ISSUED', 'PARTIAL', 'COMPLETED', 'CANCELLED']).optional(),
});

/** "2026-12-27" means the whole day in Asia/Dhaka; a full date-time is used as it is. */
const reportDate = (end: boolean) =>
  z.preprocess(
    (v) => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? `${v}T${end ? '23:59:59.999' : '00:00:00'}+06:00` : v),
    z.coerce.date().optional(),
  );

export const profitQuerySchema = z
  .object({ from: reportDate(false), to: reportDate(true) })
  .refine((q) => !q.from || !q.to || q.from <= q.to, { message: '"from" must be before "to".', path: ['from'] });

// Stateless calculators kept from Member 3's first version.
export const calculateFifoSchema = z.object({
  issueQty: quantity,
  layers: z
    .array(z.object({ id: z.string().min(1).max(100), remainingQty: quantity, unitCost: money, receivedAt: z.coerce.date() }))
    .min(1)
    .max(500),
});
export const calculateWacSchema = z.object({
  currentQty: z.number().min(0),
  currentAvgCost: money,
  receiptQty: quantity,
  receiptUnitCost: money,
});
export const reorderSuggestionSchema = z.object({
  maxStock: quantity,
  availableStock: z.number().min(0),
  reservedStock: z.number().min(0).optional(),
  pendingPoQty: z.number().min(0).optional(),
});

export type CreateSupplierInput = z.infer<typeof createSupplierSchema>;
export type UpdateSupplierInput = z.infer<typeof updateSupplierSchema>;
export type CreatePurchaseOrderInput = z.infer<typeof createPurchaseOrderSchema>;
export type ReceiveGrnInput = z.infer<typeof receiveGrnSchema>;
export type PurchaseOrderListQuery = z.infer<typeof purchaseOrderListQuerySchema>;
export type ProfitQuery = z.infer<typeof profitQuerySchema>;
