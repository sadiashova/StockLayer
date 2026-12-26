/**
 * Request body for POST /procurement/costing/fifo
 *
 * Accepts the cost layers in memory (no DB read) so callers can test FIFO
 * logic without persisted data.
 */
export interface CostLayerDto {
  id: string;
  remainingQty: number;
  unitCost: number;
  /** ISO-8601 string */
  receivedAt: string;
}

export interface CalculateFifoDto {
  layers: CostLayerDto[];
  issueQty: number;
}
