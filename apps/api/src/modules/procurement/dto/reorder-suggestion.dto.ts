/**
 * Request body for POST /procurement/costing/reorder-suggestion
 */
export interface ReorderSuggestionDto {
  maxStock: number;
  availableStock: number;
  reservedStock?: number;
  pendingPoQty?: number;
}
