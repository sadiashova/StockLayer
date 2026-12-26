"use client";
import { useState } from "react";
import { ExportButton } from "@/components/export-button";
import { Card, CardHeader, PageHeader } from "@/components/ui/card";
import { DataTable, type Column } from "@/components/ui/data-table";
import { TextField } from "@/components/ui/form";
import { EmptyState, ErrorState } from "@/components/ui/states";
import { Skeleton } from "@/components/ui/spinner";
import { formatBdt } from "@/lib/format";
import { useApi } from "@/lib/use-api";

/**
 * Finance (Member 3, integration): stock value under FIFO and WAC side by side,
 * and revenue / COGS / gross profit for a period. Read-only (finance.read).
 */
type ValuationRow = {
  productId: string;
  sku: string;
  name: string;
  unitLabel: string;
  warehouseId: string;
  warehouseName: string;
  quantity: number;
  avgCostPerUnit: number;
  fifoValue: number;
  wacValue: number;
  difference: number;
};
type Valuation = { items: ValuationRow[]; totals: { quantity: number; fifoValue: number; wacValue: number } };

type ProfitRow = {
  productId: string;
  sku: string;
  name: string;
  quantity: number;
  revenue: number;
  fifoCogs: number;
  wacCogs: number;
  grossProfitFifo: number;
  grossProfitWac: number;
};
type Profit = {
  totals: { revenue: number; fifoCogs: number; wacCogs: number; grossProfitFifo: number; grossProfitWac: number; marginFifoPercent: number; marginWacPercent: number };
  items: ProfitRow[];
};

const n = (v: number) => v.toLocaleString("en-US", { maximumFractionDigits: 2 });

function Tile({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="rounded-xl border border-border bg-surface p-4 shadow-sm">
      <p className="text-sm text-muted">{label}</p>
      <p className="mt-1 text-2xl font-semibold tabular-nums">{value}</p>
      {hint && <p className="mt-1 text-xs text-muted">{hint}</p>}
    </div>
  );
}

export default function FinancePage() {
  const valuation = useApi<Valuation>("/finance/valuation");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const profit = useApi<Profit>("/finance/profit", { from: from || undefined, to: to || undefined });

  const valuationColumns: Column<ValuationRow>[] = [
    { key: "product", header: "Product", render: (r) => <span><span className="block font-medium">{r.name}</span><span className="text-xs text-muted">{r.sku}</span></span> },
    { key: "warehouse", header: "Warehouse", render: (r) => r.warehouseName },
    { key: "qty", header: "On hand", render: (r) => <span className="tabular-nums">{n(r.quantity)} {r.unitLabel}</span> },
    { key: "fifo", header: "FIFO value", render: (r) => <span className="tabular-nums">{formatBdt(r.fifoValue)}</span> },
    { key: "wac", header: "WAC value", render: (r) => <span className="tabular-nums">{formatBdt(r.wacValue)}</span> },
    { key: "avg", header: "Avg cost", render: (r) => <span className="tabular-nums">{formatBdt(r.avgCostPerUnit)}</span> },
    { key: "diff", header: "FIFO − WAC", render: (r) => <span className="tabular-nums">{formatBdt(r.difference)}</span> },
  ];

  const profitColumns: Column<ProfitRow>[] = [
    { key: "product", header: "Product", render: (r) => <span><span className="block font-medium">{r.name}</span><span className="text-xs text-muted">{r.sku}</span></span> },
    { key: "qty", header: "Units sold (net)", render: (r) => <span className="tabular-nums">{n(r.quantity)}</span> },
    { key: "revenue", header: "Revenue", render: (r) => <span className="tabular-nums">{formatBdt(r.revenue)}</span> },
    { key: "fifo", header: "COGS (FIFO)", render: (r) => <span className="tabular-nums">{formatBdt(r.fifoCogs)}</span> },
    { key: "wac", header: "COGS (WAC)", render: (r) => <span className="tabular-nums">{formatBdt(r.wacCogs)}</span> },
    { key: "gp", header: "Gross profit (FIFO)", render: (r) => <span className="font-medium tabular-nums">{formatBdt(r.grossProfitFifo)}</span> },
  ];

  return (
    <>
      <PageHeader
        title="Valuation & profit"
        description="FIFO values stock at the cost of the oldest units still on the shelf; WAC uses the weighted average cost. With receipts at different prices the two differ."
      />

      <section aria-labelledby="valuation-heading" className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="valuation-heading" className="text-lg font-semibold">Stock valuation</h2>
          <ExportButton path="/finance/valuation/export" label="Export valuation" />
        </div>
        {valuation.error ? (
          <ErrorState message={valuation.error} onRetry={valuation.reload} />
        ) : !valuation.data ? (
          <div className="grid gap-4 sm:grid-cols-3" role="status" aria-label="Loading valuation">
            {[0, 1, 2].map((i) => <Skeleton key={i} className="h-24" />)}
          </div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-3">
            <Tile label="Stock value (FIFO)" value={formatBdt(valuation.data.totals.fifoValue)} />
            <Tile label="Stock value (WAC)" value={formatBdt(valuation.data.totals.wacValue)} />
            <Tile label="Units on hand" value={n(valuation.data.totals.quantity)} hint="available + reserved, all warehouses" />
          </div>
        )}
        <Card>
          <DataTable
            caption="Stock valuation by product and warehouse"
            columns={valuationColumns}
            rows={valuation.data?.items}
            rowKey={(r) => `${r.productId}:${r.warehouseId}`}
            loading={valuation.loading}
            error={valuation.error}
            onRetry={valuation.reload}
            emptyTitle="No stock to value"
            emptyMessage="Receive goods on a purchase order to see their value here."
          />
        </Card>
      </section>

      <section aria-labelledby="profit-heading" className="mt-8 flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="profit-heading" className="text-lg font-semibold">Revenue, COGS and gross profit</h2>
          <ExportButton path="/finance/profit/export" query={{ from, to }} label="Export profit" />
        </div>
        <Card>
          <CardHeader title="Period" description="Leave empty for all time. Customer returns are subtracted." />
          <div className="grid gap-3 sm:grid-cols-2">
            <TextField label="From" type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
            <TextField label="To" type="date" value={to} onChange={(e) => setTo(e.target.value)} />
          </div>
        </Card>
        {profit.error ? (
          <ErrorState message={profit.error} onRetry={profit.reload} />
        ) : !profit.data ? (
          <div className="grid gap-4 sm:grid-cols-4" role="status" aria-label="Loading profit">
            {[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-24" />)}
          </div>
        ) : profit.data.items.length === 0 ? (
          <EmptyState title="No sales in this period" message="Dispatched sales orders appear here with their cost and profit." />
        ) : (
          <>
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <Tile label="Revenue" value={formatBdt(profit.data.totals.revenue)} />
              <Tile label="COGS (FIFO)" value={formatBdt(profit.data.totals.fifoCogs)} hint={`WAC: ${formatBdt(profit.data.totals.wacCogs)}`} />
              <Tile label="Gross profit (FIFO)" value={formatBdt(profit.data.totals.grossProfitFifo)} hint={`${n(profit.data.totals.marginFifoPercent)}% margin`} />
              <Tile label="Gross profit (WAC)" value={formatBdt(profit.data.totals.grossProfitWac)} hint={`${n(profit.data.totals.marginWacPercent)}% margin`} />
            </div>
            <Card>
              <DataTable caption="Profit by product" columns={profitColumns} rows={profit.data.items} rowKey={(r) => r.productId} />
            </Card>
          </>
        )}
      </section>
    </>
  );
}
