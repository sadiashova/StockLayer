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

const days = (label: string) => ({
  kind: "select" as const, name: "days", label, initial: "90",
  options: [30, 60, 90, 180].map((d) => ({ value: String(d), label: `${d} days` })),
});
const groupBy = (...options: string[]) => ({
  kind: "select" as const, name: "groupBy", label: "Group by", initial: options[0]!,
  options: options.map((o) => ({ value: o, label: o.charAt(0).toUpperCase() + o.slice(1) })),
});

export const PROCUREMENT_REPORTS: Item[] = [
  {
    key: "purchases", label: "Purchases", permission: "procurement.read", path: "/procurement/reports/purchases",
    description: "Goods received minus goods sent back.",
    filters: [{ kind: "dates" }, { kind: "warehouse" }, groupBy("supplier", "product", "month")],
    empty: "No goods were received in this period.",
  },
  {
    key: "suppliers", label: "Suppliers", permission: "procurement.read", path: "/procurement/reports/suppliers",
    description: "Orders, delivery on time, and goods sent back per supplier.",
    filters: [{ kind: "dates" }, { kind: "warehouse" }],
    empty: "No suppliers yet.",
  },
  {
    key: "low-stock", label: "Low stock", permission: "procurement.read", path: "/procurement/reports/low-stock",
    description: "Products at or below their minimum, with a suggested order.",
    filters: [],
    empty: "Every product with a minimum is above it.",
  },
  {
    key: "analysis", label: "Stock analysis", permission: "procurement.read", path: "/procurement/reports/analysis",
    description: "Fast and slow movers, days of cover, overstock and stockout risk.",
    filters: [{ kind: "warehouse" }, days("Look back")],
    empty: "No products yet.",
  },
  {
    key: "aging", label: "Stock aging", permission: "procurement.read", path: "/procurement/reports/aging",
    description: "How long the stock has been here.",
    filters: [{ kind: "warehouse" }, { kind: "select", name: "measure", label: "Show", initial: "quantity", options: [{ value: "quantity", label: "Quantity" }, { value: "value", label: "Value" }] }],
    empty: "No stock on hand.",
  },
  {
    key: "dead-stock", label: "Dead stock", permission: "procurement.read", path: "/procurement/reports/dead-stock",
    description: "Old stock that nobody bought.",
    filters: [{ kind: "warehouse" }, days("No sale for")],
    empty: "No dead stock for this period.",
  },
  {
    key: "financial", label: "Financial summary", permission: "finance.read", path: "/procurement/reports/financial",
    description: "Sales, cost, gross profit, purchases, payments, stock value and what is owed.",
    filters: [{ kind: "dates" }],
    empty: "Nothing to show.",
  },
  {
    key: "profitability", label: "Profitability", permission: "finance.read", path: "/procurement/reports/profitability",
    description: "Gross profit and margin.",
    filters: [{ kind: "dates" }, { kind: "warehouse" }, groupBy("product", "category", "customer", "warehouse")],
    empty: "No goods were dispatched in this period.",
  },
];
