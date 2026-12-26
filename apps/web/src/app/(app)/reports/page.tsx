"use client";

import { useState } from "react";
import type { PermissionKey, SubscriptionUsageReport, UserActivityRow } from "@stocklayer/shared";
import Link from "next/link";
import { ExportButton } from "@/components/export-button";
import { Badge, Card, CardHeader, PageHeader } from "@/components/ui/card";
import { DataTable, type Column } from "@/components/ui/data-table";
import { TextField } from "@/components/ui/form";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/states";
import { formatDateTime } from "@/lib/format";
import { useSession } from "@/lib/session";
import { useApi } from "@/lib/use-api";

/** YYYY-MM-DD in Asia/Dhaka. */
function dhakaDate(offsetDays = 0): string {
  return new Date(Date.now() + 6 * 3600_000 + offsetDays * 86_400_000).toISOString().slice(0, 10);
}

const BUSINESS: { href: string; title: string; text: string; permission: PermissionKey }[] = [
  { href: "/inventory/reports", title: "Inventory reports", text: "Inventory summary, sales, expiry and near expiry", permission: "inventory.read" },
  { href: "/procurement/reports", title: "Procurement & finance reports", text: "Purchases, suppliers, low stock, stock analysis, aging, dead stock, financial, profitability", permission: "procurement.read" },
  { href: "/procurement/finance", title: "Valuation & profit", text: "Stock value (FIFO and WAC), revenue, COGS and gross profit", permission: "finance.read" },
];

const LABELS: Record<string, string> = { users: "Users", warehouses: "Warehouses", products: "Products" };

export default function ReportsPage() {
  const { can } = useSession();
  const [from, setFrom] = useState(dhakaDate(-29));
  const [to, setTo] = useState(dhakaDate());
  const valid = Boolean(from && to && from <= to);
  const activity = useApi<UserActivityRow[]>(valid ? "/reports/user-activity" : null, { from, to });
  const usage = useApi<SubscriptionUsageReport>("/reports/subscription-usage");

  const columns: Column<UserActivityRow>[] = [
    { key: "name", header: "User", render: (r) => (<span><span className="font-medium">{r.name}</span><span className="block text-xs text-muted">{r.email}</span></span>) },
    { key: "role", header: "Role", render: (r) => r.role ?? "—" },
    { key: "status", header: "Status", render: (r) => <Badge tone={r.status === "ACTIVE" ? "success" : r.status === "INVITED" ? "info" : "danger"}>{r.status.toLowerCase()}</Badge> },
    { key: "logins", header: "Logins", className: "text-right tabular-nums", render: (r) => r.logins },
    { key: "failed", header: "Failed logins", className: "text-right tabular-nums", render: (r) => (r.failedLogins ? <span className="font-semibold text-danger">{r.failedLogins}</span> : 0) },
    { key: "actions", header: "Actions", className: "text-right tabular-nums", render: (r) => r.actions },
    { key: "last", header: "Last active", render: (r) => formatDateTime(r.lastActiveAt) },
  ];

  return (
    <>
      <PageHeader title="Reports" description="Business reports, user activity and subscription usage. Every report can be downloaded as CSV." />
      <Card className="mb-6">
        <CardHeader title="Business reports" />
        <ul className="grid gap-3 sm:grid-cols-2">
          {BUSINESS.filter((b) => can(b.permission)).map((b) => (
            <li key={b.href}>
              <Link href={b.href} className="block rounded-lg border border-border p-4 hover:bg-surface-2">
                <span className="font-medium">{b.title}</span>
                <span className="mt-1 block text-sm text-muted">{b.text}</span>
              </Link>
            </li>
          ))}
        </ul>
      </Card>
      <Card>
        <CardHeader title="User activity" description="Logins, failed logins and actions per user (days in Asia/Dhaka)." />
        <DataTable
          caption="User activity" columns={columns} rows={valid ? activity.data : []} rowKey={(r) => r.userId}
          loading={activity.loading} error={activity.error} onRetry={activity.reload}
          emptyTitle={valid ? "No users" : "Choose a valid date range"} emptyMessage={valid ? undefined : '"From" must be on or before "To".'}
          toolbar={
            <>
              <div className="sm:w-44"><TextField label="From" type="date" value={from} max={to} onChange={(e) => setFrom(e.target.value)} /></div>
              <div className="sm:w-44"><TextField label="To" type="date" value={to} min={from} onChange={(e) => setTo(e.target.value)} /></div>
              <ExportButton path="/reports/user-activity/export" query={{ from, to }} label="Export user activity" disabled={!valid} />
            </>
          }
        />
      </Card>
      <Card className="mt-6">
        <CardHeader title="Subscription usage" />
        {usage.error ? <ErrorState message={usage.error} onRetry={usage.reload} /> : !usage.data ? <LoadingState rows={3} /> : (
          <>
            <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
              <p className="text-sm">{usage.data.planName} plan · {usage.data.status.toLowerCase()}</p>
              <ExportButton path="/reports/subscription-usage/export" label="Export usage" />
            </div>
            <table className="w-full text-sm">
              <caption className="sr-only">Usage against plan limits</caption>
              <thead className="text-left text-xs text-muted">
                <tr><th scope="col" className="py-1">Resource</th><th scope="col" className="py-1 text-right">Used</th><th scope="col" className="py-1 text-right">Limit</th><th scope="col" className="py-1 text-right">Used %</th></tr>
              </thead>
              <tbody className="divide-y divide-border">
                {usage.data.rows.map((r) => (
                  <tr key={r.resource}>
                    <td className="py-2">{LABELS[r.resource] ?? r.resource}</td>
                    <td className="py-2 text-right tabular-nums">{r.used ?? "not counted yet"}</td>
                    <td className="py-2 text-right tabular-nums">{r.limit.toLocaleString("en-US")}</td>
                    <td className={"py-2 text-right tabular-nums " + ((r.percent ?? 0) >= 100 ? "font-semibold text-danger" : "")}>{r.percent === null ? "—" : `${r.percent}%`}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <h3 className="mb-2 mt-6 text-sm font-semibold">Plan history</h3>
            {usage.data.planChanges.length === 0 ? <EmptyState title="No plan changes yet" /> : (
              <ul className="divide-y divide-border text-sm">
                {usage.data.planChanges.map((c, i) => (
                  <li key={i} className="flex flex-wrap justify-between gap-2 py-2">
                    <span className="font-mono text-xs">{c.action}</span>
                    <span className="text-xs text-muted">{formatDateTime(c.at)}</span>
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </Card>
    </>
  );
}
