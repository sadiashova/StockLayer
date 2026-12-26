import type { PermissionKey } from "@stocklayer/shared";
import type { ReportDefinition } from "@/components/report-view";

type Item = ReportDefinition & { permission: PermissionKey };

export const INVENTORY_REPORTS: Item[] = [
  {
    key: "summary", label: "Inventory summary", permission: "inventory.read", path: "/inventory/reports/summary",
    description: "What is in each warehouse now, what is on the way, and what came in and went out.",
    filters: [{ kind: "dates" }, { kind: "warehouse" }],
    empty: "No stock yet for these filters.",
  },
  {
    key: "sales", label: "Sales", permission: "sales.read", path: "/inventory/reports/sales",
    description: "Dispatched sales minus customer returns.",
    filters: [
      { kind: "dates" }, { kind: "warehouse" },
      { kind: "select", name: "groupBy", label: "Group by", initial: "product", options: [
        { value: "product", label: "Product" }, { value: "customer", label: "Customer" },
        { value: "warehouse", label: "Warehouse" }, { value: "day", label: "Day" },
      ] },
    ],
    empty: "No goods were dispatched in this period.",
  },
  {
    key: "expiry", label: "Expiry", permission: "inventory.read", path: "/inventory/reports/expiry",
    description: "Batches that expired or expire soon and are still on the shelf.",
    filters: [
      { kind: "warehouse" },
      { kind: "select", name: "days", label: "Near expiry means", initial: "30", options: [7, 30, 60, 90, 180].map((d) => ({ value: String(d), label: `within ${d} days` })) },
      { kind: "select", name: "status", label: "Show", initial: "attention", options: [
        { value: "attention", label: "Expired and near expiry" }, { value: "expired", label: "Expired only" },
        { value: "near", label: "Near expiry only" }, { value: "all", label: "All with a date" },
      ] },
    ],
    empty: "No batch has expired or will expire in this window.",
  },
];
