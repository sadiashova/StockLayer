/**
 * Request body for POST /procurement/costing/wac
 */
export interface CalculateWacDto {
  currentQty: number;
  currentAvgCost: number;
  receiptQty: number;
  receiptUnitCost: number;
}
