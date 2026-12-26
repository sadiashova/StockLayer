/**
 * Request body for POST /procurement/purchase-orders/:poId/grn
 *
 * Phase 3: organizationId moves to JWT claim; receivedAt defaults to now()
 * when omitted.
 */
export interface ReceiveGrnDto {
  organizationId: string;
  grnNumber: string;
  warehouseId: string;
  /** ISO-8601 string; defaults to current timestamp when absent. */
  receivedAt?: string;
  lines: {
    productId: string;
    receiveNowQty: number;
    /** Overrides the PO line unit cost when provided. */
    unitCost?: number;
  }[];
}
