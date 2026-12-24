"use client";

import type { ReactNode } from "react";
import type { PermissionKey } from "@stocklayer/shared";
import { formatBdt } from "@/lib/format";
import { SimpleBarChart } from "./sample-bar-chart";

/**
 * DASHBOARD WIDGET SLOTS
 *
 * The dashboard shows every widget the user has permission for. Members 2 and 3:
 * replace the SAMPLE widgets of your slot with real ones (load data with useApi)
 * and set `sample: false`. Keep `permission` so users only see what they may read.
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
  render: () => ReactNode;
}

// ---- SAMPLE DATA (fake, for layout only) ------------------------------------
const SAMPLE_LOW_STOCK = [
  { sku: "RICE-25KG", name: "Miniket rice 25 kg", onHand: 4, reorderAt: 20 },
  { sku: "OIL-5L", name: "Soybean oil 5 L", onHand: 9, reorderAt: 15 },
  { sku: "SUGAR-1KG", name: "Sugar 1 kg", onHand: 12, reorderAt: 40 },
];
const SAMPLE_STOCK_VALUE = [
  { label: "Tejgaon", value: 1_250_000 },
  { label: "Mirpur", value: 820_000 },
  { label: "Savar", value: 430_000 },
];
const SAMPLE_PROFIT = [
  { label: "Jul", value: 180_000 },
  { label: "Aug", value: 210_000 },
  { label: "Sep", value: 195_000 },
  { label: "Oct", value: 240_000 },
  { label: "Nov", value: 262_000 },
];
// -----------------------------------------------------------------------------

export const DASHBOARD_WIDGETS: DashboardWidget[] = [
  {
    id: "low-stock",
    title: "Low stock items",
    slot: "inventory",
    owner: "Member 2",
    permission: "inventory.read",
    sample: true,
    render: () => (
      <ul className="divide-y divide-border text-sm">
        {SAMPLE_LOW_STOCK.map((p) => (
          <li key={p.sku} className="flex items-center justify-between gap-3 py-2">
            <span className="min-w-0">
              <span className="block truncate font-medium">{p.name}</span>
              <span className="text-xs text-muted">{p.sku}</span>
            </span>
            <span className="shrink-0 text-right tabular-nums">
              {p.onHand} <span className="text-xs text-muted">/ reorder at {p.reorderAt}</span>
            </span>
          </li>
        ))}
      </ul>
    ),
  },
  {
    id: "stock-value",
    title: "Stock value by warehouse",
    slot: "inventory",
    owner: "Member 2",
    permission: "inventory.read",
    sample: true,
    render: () => <SimpleBarChart data={SAMPLE_STOCK_VALUE} valueLabel="Stock value" format={formatBdt} />,
  },
  {
    id: "open-pos",
    title: "Open purchase orders",
    slot: "procurement",
    owner: "Member 3",
    permission: "procurement.read",
    sample: true,
    render: () => (
      <dl className="grid grid-cols-2 gap-4 text-sm">
        <div>
          <dt className="text-muted">Waiting for approval</dt>
          <dd className="text-2xl font-semibold">3</dd>
        </div>
        <div>
          <dt className="text-muted">Waiting for delivery</dt>
          <dd className="text-2xl font-semibold">5</dd>
        </div>
        <div className="col-span-2">
          <dt className="text-muted">Total value</dt>
          <dd className="text-lg font-semibold">{formatBdt(645_000)}</dd>
        </div>
      </dl>
    ),
  },
  {
    id: "gross-profit",
    title: "Gross profit by month",
    slot: "procurement",
    owner: "Member 3",
    permission: "finance.read",
    sample: true,
    render: () => <SimpleBarChart data={SAMPLE_PROFIT} valueLabel="Gross profit" format={formatBdt} />,
  },
];
