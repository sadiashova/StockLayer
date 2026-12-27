// Tax on sales and purchase orders (decision D95). The API and the web app use the same
// function, so the preview in a form and the saved order cannot show different amounts.

/** Money with 2 decimals, half up. The first rounding removes floating point noise (1.005 -> 1.01). */
export function roundMoney(n: number): number {
  return Math.round(Number((n * 100).toFixed(4))) / 100;
}

export interface OrderTotals {
  /** Sum of quantity x price, without tax. */
  subtotal: number;
  taxRatePercent: number;
  taxAmount: number;
  total: number;
}

/** Prices are always without tax. The tax is calculated once, on the subtotal of the whole order. */
export function calculateOrderTotals(lines: readonly { quantity: number; unitPrice: number }[], taxRatePercent: number): OrderTotals {
  const subtotal = roundMoney(lines.reduce((sum, l) => sum + l.quantity * l.unitPrice, 0));
  const taxAmount = roundMoney((subtotal * taxRatePercent) / 100);
  return { subtotal, taxRatePercent, taxAmount, total: roundMoney(subtotal + taxAmount) };
}

/** What a new order needs to know about the organization (GET /organization/order-tax). */
export interface OrderTaxResponse {
  /** 0 when tax is switched off. */
  taxRatePercent: number;
}
