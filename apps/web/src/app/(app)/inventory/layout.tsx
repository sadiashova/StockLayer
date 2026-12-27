"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/cn";
import type { ReactNode } from "react";

const tabs = [
  { href: "/inventory/products", label: "Products" },
  { href: "/inventory/warehouses", label: "Warehouses" },
  { href: "/inventory/stock", label: "Stock" },
  { href: "/inventory/transfers", label: "Transfers" },
  { href: "/inventory/sales", label: "Sales Orders" },
  { href: "/inventory/returns", label: "Returns" },
  { href: "/inventory/reconciliation", label: "Reconciliation" },
  { href: "/inventory/reports", label: "Reports" },
];

export default function InventoryLayout({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  return (
    <div className="space-y-6">
      <nav className="flex gap-1 overflow-x-auto border-b border-border" aria-label="Inventory sections">
        {tabs.map((tab) => {
          const active = pathname.startsWith(tab.href);
          return (
            <Link
              key={tab.href}
              href={tab.href}
              className={cn(
                "whitespace-nowrap px-4 py-2.5 text-sm font-medium transition-colors",
                active
                  ? "border-b-2 border-primary text-primary"
                  : "text-muted hover:text-fg",
              )}
              aria-current={active ? "page" : undefined}
            >
              {tab.label}
            </Link>
          );
        })}
      </nav>
      {children}
    </div>
  );
}
