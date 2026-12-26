/**
 * Request body for POST /procurement/purchase-orders
 *
 * Phase 3: replace with StandardSchemaValidationPipe + Zod/Valibot schema once
 * the validation library is added. organizationId will come from the JWT
 * session rather than the body.
 */
export interface CreatePurchaseOrderDto {
  /** Caller's tenant id — temporary until auth guards land in Phase 3. */
  organizationId: string;
  supplierId: string;
  warehouseId: string;
  poNumber: string;
  items: {
    productId: string;
    orderedQty: number;
    unitCost: number;
  }[];
}
