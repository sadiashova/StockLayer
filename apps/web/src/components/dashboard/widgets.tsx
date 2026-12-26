"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import type { DashboardWidgets, PermissionKey } from "@stocklayer/shared";
import { EmptyState } from "@/components/ui/states";
import { formatBdt } from "@/lib/format";
import { SimpleBarChart } from "./sample-bar-chart";

/**
 * DASHBOARD WIDGETS (live data from GET /dashboard -> widgets).
 * The API sends a block only when the user may read that area; the
 * `permission` here just decides whether to draw the frame at all.
 */
export interface DashboardWidget {
  id: string;
  title: string;
  slot: "inventory" | "procurement";
  owner: "Member 2" | "Member 3";
  permission: PermissionKey;
  sample: boolean;
  /** Grid width on large screens. */
  wide?: boolean;
  render: (data: DashboardWidgets) => ReactNode;
}

const qty = (n: number) => n.toLocaleString("en-US", { maximumFractionDigits: 2 });

export const DASHBOARD_WIDGETS: DashboardWidget[] = [
  {
    id: "low-stock",
    title: "Low stock items",
    slot: "inventory",
    owner: "Member 2",
    permission: "inventory.read",
    sample: false,
    render: ({ inventory }) =>
      !inventory || inventory.lowStock.length === 0 ? (
        <EmptyState title="No low stock" message="Every product is above its minimum level." />
      ) : (
        <>
          <ul className="divide-y divide-border text-sm">
            {inventory.lowStock.map((p) => (
              <li key={`${p.productId}:${p.name}`} className="flex items-center justify-between gap-3 py-2">
                <span className="min-w-0">
                  <span className="block truncate font-medium">{p.name}</span>
                  <span className="text-xs text-muted">{p.sku}</span>
                </span>
                <span className="shrink-0 text-right tabular-nums">
                  {qty(p.available)} {p.unitLabel} <span className="text-xs text-muted">/ min {qty(p.minStockLevel)}</span>
                </span>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-xs text-muted">
            {inventory.lowStockCount} product(s) at or below minimum.{" "}
            <Link href="/procurement/reorder" className="font-medium text-primary underline">
              See reorder suggestions
            </Link>
          </p>
        </>
      ),
  },
  {
    id: "stock-value",
    title: "Stock value by warehouse (FIFO cost)",
    slot: "inventory",
    owner: "Member 2",
    permission: "inventory.read",
    sample: false,
    render: ({ inventory }) =>
      !inventory || inventory.stockValueByWarehouse.length === 0 ? (
        <EmptyState title="No warehouses yet" message="Add a warehouse and receive goods to see stock value." />
      ) : (
        <SimpleBarChart data={inventory.stockValueByWarehouse} valueLabel="Stock value" format={formatBdt} />
      ),
  },
  {
    id: "open-pos",
    title: "Open purchase orders",
    slot: "procurement",
    owner: "Member 3",
    permission: "procurement.read",
    sample: false,
    render: ({ procurement }) =>
      !procurement ? null : (
        <dl className="grid grid-cols-2 gap-4 text-sm">
          <div>
            <dt className="text-muted">Drafts (not issued)</dt>
            <dd className="text-2xl font-semibold tabular-nums">{procurement.draft}</dd>
          </div>
          <div>
            <dt className="text-muted">Waiting for delivery</dt>
            <dd className="text-2xl font-semibold tabular-nums">{procurement.waitingDelivery}</dd>
          </div>
          <div className="col-span-2">
            <dt className="text-muted">Value still to receive</dt>
            <dd className="text-lg font-semibold tabular-nums">{formatBdt(procurement.openValue)}</dd>
          </div>
        </dl>
      ),
  },
  {
    id: "gross-profit",
    title: "Gross profit by month (FIFO)",
    slot: "procurement",
    owner: "Member 3",
    permission: "finance.read",
    sample: false,
    render: ({ finance }) =>
      !finance ? null : (
        <>
          <p className="mb-2 text-sm text-muted">
            Last 30 days: revenue <span className="font-semibold text-fg tabular-nums">{formatBdt(finance.revenue30Days)}</span>, gross
            profit <span className="font-semibold text-fg tabular-nums">{formatBdt(finance.grossProfit30Days)}</span>
          </p>
          <SimpleBarChart data={finance.profitByMonth} valueLabel="Gross profit" format={formatBdt} />
        </>
      ),
  },
];
