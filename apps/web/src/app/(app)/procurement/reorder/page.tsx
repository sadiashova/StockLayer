"use client";
import Link from "next/link";
import { Card, PageHeader } from "@/components/ui/card";
import { DataTable, type Column } from "@/components/ui/data-table";
import { formatBdt } from "@/lib/format";
import { useSession } from "@/lib/session";
import { useApi } from "@/lib/use-api";

/** Smart replenishment: low-stock signal -> suggested quantity -> purchase order. */
type Suggestion = {
  productId: string;
  sku: string;
  name: string;
  unitLabel: string;
  available: number;
  reserved: number;
  minStockLevel: number;
  maxStockLevel: number;
  pendingPoQty: number;
  avgCostPerUnit: number;
  suggestedQty: number;
};

const n = (v: number) => v.toLocaleString("en-US", { maximumFractionDigits: 2 });

export default function ReorderPage() {
  const { can } = useSession();
  const data = useApi<{ items: Suggestion[] }>("/procurement/reorder-suggestions");

  const columns: Column<Suggestion>[] = [
    { key: "product", header: "Product", render: (s) => <span><span className="block font-medium">{s.name}</span><span className="text-xs text-muted">{s.sku}</span></span> },
    { key: "available", header: "Available", render: (s) => <span className="tabular-nums text-danger">{n(s.available)} {s.unitLabel}</span> },
    { key: "min", header: "Min / max", render: (s) => <span className="tabular-nums">{n(s.minStockLevel)} / {n(s.maxStockLevel)}</span> },
    { key: "pending", header: "Already ordered", render: (s) => <span className="tabular-nums">{n(s.pendingPoQty)}</span> },
    { key: "suggested", header: "Suggested order", render: (s) => <span className="font-semibold tabular-nums">{n(s.suggestedQty)} {s.unitLabel}</span> },
    { key: "cost", header: "Est. cost", render: (s) => <span className="tabular-nums">{formatBdt(s.suggestedQty * s.avgCostPerUnit)}</span> },
    {
      key: "actions",
      header: "Actions",
      className: "text-right",
      render: (s) =>
        can("procurement.manage") && s.suggestedQty > 0 ? (
          <Link
            href={`/procurement/purchase-orders?productId=${s.productId}&qty=${s.suggestedQty}`}
            className="inline-flex h-8 items-center rounded-md bg-primary px-3 text-sm font-medium text-primary-fg hover:bg-primary-hover"
          >
            Create PO
          </Link>
        ) : s.suggestedQty === 0 ? (
          <span className="text-xs text-muted">Enough already ordered</span>
        ) : null,
    },
  ];

  return (
    <>
      <PageHeader
        title="Reorder suggestions"
        description="Products at or below their minimum level. Suggested order = maximum level − (available + already ordered). Reserved units are already left out of “available”."
      />
      <Card>
        <DataTable
          caption="Reorder suggestions"
          columns={columns}
          rows={data.data?.items}
          rowKey={(s) => s.productId}
          loading={data.loading}
          error={data.error}
          onRetry={data.reload}
          emptyTitle="Nothing to reorder"
          emptyMessage="Every product with a minimum level is above it. Set minimum and maximum levels on the Products page."
        />
      </Card>
    </>
  );
}
