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

export const reorderRuleSchema = z
  .object({ productId: z.uuid(), warehouseId: z.uuid(), minStock: z.number().min(0).max(10_000_000), maxStock: z.number().min(0).max(10_000_000) })
  .refine((r) => r.maxStock >= r.minStock, { path: ['maxStock'], message: 'The maximum must be at least the minimum.' });

const dhakaToday = () => new Date(Date.now() + 6 * 3_600_000).toISOString().slice(0, 10);

export const createPaymentSchema = z.object({
  supplierId: z.uuid(),
  amount: z
    .number()
    .positive()
    .max(1_000_000_000)
    .refine((n) => Math.abs(n * 100 - Math.round(n * 100)) < 1e-6, 'Use at most 2 decimals.'),
  method: z.enum(['CASH', 'BANK_TRANSFER', 'CHEQUE', 'MOBILE_BANKING']),
  reference: z.string().trim().max(100).optional(),
  /** Day of the payment in Asia/Dhaka; empty = now. */
  paidAt: z.iso.date().refine((d) => d <= dhakaToday(), 'The payment date cannot be in the future.').optional(),
  note: z.string().trim().max(500).optional(),
});
export const voidPaymentSchema = z.object({ reason: z.string().trim().min(3, 'Write why the payment is wrong.').max(300) });
export const paymentListQuerySchema = z.object({ supplierId: z.uuid().optional() });
export const statementQuerySchema = z.object({ supplierId: z.uuid() });

export const createPurchaseReturnSchema = z.object({
  goodsReceiptNoteId: z.uuid(),
  reason: z.string().trim().min(3, 'Write why the goods go back.').max(300),
  items: z.array(z.object({ costLayerId: z.uuid(), quantity, unit: unitName })).min(1).max(100),
});

// ── Reports ───────────────────────────────────────────────────────────────────

const groupedReport = <T extends [string, ...string[]]>(groups: T) =>
  z
    .object({ from: z.iso.date().optional(), to: z.iso.date().optional(), warehouseId: z.uuid().optional(), groupBy: z.enum(groups).default(groups[0] as never) })
    .refine((q) => !q.from || !q.to || q.from <= q.to, { path: ['to'], message: '"To" must be on or after "From".' });
export const purchaseReportSchema = groupedReport(['supplier', 'product', 'month']);
export const profitabilityReportSchema = groupedReport(['product', 'category', 'customer', 'warehouse']);
export const analysisReportSchema = z.object({ warehouseId: z.uuid().optional(), days: z.coerce.number().int().min(7).max(365).default(90) });
export const agingReportSchema = z.object({ warehouseId: z.uuid().optional(), measure: z.enum(['quantity', 'value']).default('quantity') });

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
export type ReorderRuleInput = z.infer<typeof reorderRuleSchema>;
export type CreatePaymentInput = z.infer<typeof createPaymentSchema>;
export type PaymentListQuery = z.infer<typeof paymentListQuerySchema>;
export type CreatePurchaseReturnInput = z.infer<typeof createPurchaseReturnSchema>;
export type PurchaseReportQuery = z.infer<typeof purchaseReportSchema>;
export type ProfitabilityReportQuery = z.infer<typeof profitabilityReportSchema>;
export type AnalysisReportQuery = z.infer<typeof analysisReportSchema>;
export type AgingReportQuery = z.infer<typeof agingReportSchema>;
export type ProfitQuery = z.infer<typeof profitQuerySchema>;
