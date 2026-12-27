import type { OrderTotals } from "@stocklayer/shared";
import { formatMoney } from "@/lib/format";

/** Subtotal, tax and total of an order. Prices are always without tax. */
export function OrderTotalsSummary({ totals, label = "Order totals" }: { totals: OrderTotals; label?: string }) {
  return (
    <dl aria-label={label} className="ml-auto grid w-full max-w-xs grid-cols-[1fr_auto] gap-x-6 gap-y-1 text-sm tabular-nums">
      <dt className="text-muted">Subtotal</dt>
      <dd className="text-right">{formatMoney(totals.subtotal)}</dd>
      <dt className="text-muted">Tax ({totals.taxRatePercent}%)</dt>
      <dd className="text-right">{formatMoney(totals.taxAmount)}</dd>
      <dt className="border-t border-border pt-1 font-semibold">Total</dt>
      <dd className="border-t border-border pt-1 text-right font-semibold">{formatMoney(totals.total)}</dd>
    </dl>
  );
}

/** Table cell: the total, and how much of it is tax. */
export function TotalCell({ totals }: { totals: OrderTotals }) {
  return (
    <span className="tabular-nums">
      {formatMoney(totals.total)}
      {totals.taxAmount > 0 && <span className="block text-xs text-muted">incl. {formatMoney(totals.taxAmount)} tax</span>}
    </span>
  );
}
