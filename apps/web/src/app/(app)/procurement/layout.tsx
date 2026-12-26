"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import type { PermissionKey } from "@stocklayer/shared";
import { cn } from "@/lib/cn";
import { useSession } from "@/lib/session";

const tabs: { href: string; label: string; permission: PermissionKey }[] = [
  { href: "/procurement/purchase-orders", label: "Purchase orders", permission: "procurement.read" },
  { href: "/procurement/returns", label: "Returns to supplier", permission: "procurement.read" },
  { href: "/procurement/suppliers", label: "Suppliers", permission: "procurement.read" },
  { href: "/procurement/reorder", label: "Reorder", permission: "procurement.read" },
  { href: "/procurement/payments", label: "Supplier payments", permission: "finance.read" },
  { href: "/procurement/finance", label: "Valuation & profit", permission: "finance.read" },
  { href: "/procurement/reports", label: "Reports", permission: "procurement.read" },
];

export default function ProcurementLayout({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const { can } = useSession();
  const visible = tabs.filter((t) => can(t.permission));
  return (
    <div className="space-y-6">
      <nav className="flex gap-1 overflow-x-auto border-b border-border" aria-label="Procurement and finance sections">
        {visible.map((tab) => {
          const active = pathname.startsWith(tab.href);
          return (
            <Link
              key={tab.href}
              href={tab.href}
              className={cn(
                "whitespace-nowrap px-4 py-2.5 text-sm font-medium transition-colors",
                active ? "border-b-2 border-primary text-primary" : "text-muted hover:text-fg",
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
