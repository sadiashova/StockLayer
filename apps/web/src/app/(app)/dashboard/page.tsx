"use client";

import { Suspense } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import type { DashboardSummary } from "@stocklayer/shared";
import { DASHBOARD_WIDGETS } from "@/components/dashboard/widgets";
import { WidgetFrame } from "@/components/dashboard/widget-frame";
import { Alert } from "@/components/ui/alert";
import { Card, CardHeader, PageHeader } from "@/components/ui/card";
import { EmptyState, ErrorState } from "@/components/ui/states";
import { Skeleton } from "@/components/ui/spinner";
import { formatDateTime } from "@/lib/format";
import { useSession } from "@/lib/session";
import { useApi } from "@/lib/use-api";

function StatTile({ label, value, hint, href }: { label: string; value: string; hint?: string; href?: string }) {
  const body = (
    <>
      <p className="text-sm text-muted">{label}</p>
      <p className="mt-1 text-3xl font-semibold tabular-nums">{value}</p>
      {hint && <p className="mt-1 text-xs text-muted">{hint}</p>}
    </>
  );
  return href ? (
    <Link href={href} className="block rounded-xl border border-border bg-surface p-5 shadow-sm hover:bg-surface-2">
      {body}
    </Link>
  ) : (
    <div className="rounded-xl border border-border bg-surface p-5 shadow-sm">{body}</div>
  );
}

function DashboardContent() {
  const { me, can } = useSession();
  const params = useSearchParams();
  const { data, error, reload } = useApi<DashboardSummary>("/dashboard");
  if (!me) return null;
  const sub = me.subscription;
  const widgets = DASHBOARD_WIDGETS.filter((w) => can(w.permission));
  const stepsLeft = data?.gettingStarted.filter((s) => !s.done).length ?? 0;

  return (
    <>
      <PageHeader title="Dashboard" description={`Welcome, ${me.user.name}. Here is ${me.organization?.name ?? "your organization"} today.`} />
      {params.get("welcome") === "1" && (
        <Alert tone="success" title="Your organization is ready" className="mb-6">
          {me.organization?.name} was created and your {sub?.trialDaysLeft}-day trial has started.
        </Alert>
      )}

      {error ? (
        <ErrorState message={error} onRetry={reload} />
      ) : !data ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4" role="status" aria-label="Loading dashboard">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-28" />
          ))}
        </div>
      ) : (
        <div className="flex flex-col gap-6">
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatTile
              label="Team members"
              value={String(data.users.active)}
              hint={data.users.invited ? `${data.users.invited} invitation(s) pending` : "All invitations accepted"}
              href={can("users.read") ? "/users" : undefined}
            />
            <StatTile
              label="User seats used"
              value={`${data.usage.users.used ?? 0} / ${data.usage.users.limit}`}
              hint={sub ? `${sub.planName} plan` : undefined}
              href={can("subscription.read") ? "/subscription" : undefined}
            />
            <StatTile
              label="Plan status"
              value={sub?.effectiveStatus === "TRIALING" ? `${sub.trialDaysLeft} days` : sub?.effectiveStatus === "EXPIRED" ? "Expired" : "Active"}
              hint={sub?.effectiveStatus === "TRIALING" ? "left in your free trial" : sub?.effectiveStatus === "EXPIRED" ? "read-only until a plan is chosen" : `${sub?.planName ?? ""} plan`}
              href={can("subscription.read") ? "/subscription" : undefined}
            />
            <StatTile
              label="Pending approvals"
              value={String(data.pendingApprovals)}
              hint={data.pendingApprovals ? "waiting for a decision" : "nothing waiting"}
              href={can("approvals.request") || can("approvals.decide") ? "/approvals" : undefined}
            />
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader title="Getting started" description={stepsLeft ? `${stepsLeft} step(s) left` : "All done. Nice work!"} />
              <ol className="flex flex-col gap-2 text-sm">
                {data.gettingStarted.map((s) => (
                  <li key={s.key} className="flex items-center gap-3">
                    <span aria-hidden="true" className={s.done ? "text-success" : "text-muted"}>
                      {s.done ? "✓" : "○"}
                    </span>
                    <span className="sr-only">{s.done ? "Done:" : "To do:"}</span>
                    {s.done ? <span className="text-muted line-through">{s.label}</span> : <Link href={s.href} className="text-primary underline">{s.label}</Link>}
                  </li>
                ))}
              </ol>
            </Card>
            {data.recentActivity && (
              <Card>
                <CardHeader title="Recent activity" action={<Link href="/audit" className="text-sm font-medium text-primary underline">Open audit log</Link>} />
                {data.recentActivity.length === 0 ? (
                  <EmptyState title="No activity yet" />
                ) : (
                  <ul className="divide-y divide-border text-sm">
                    {data.recentActivity.map((a) => (
                      <li key={a.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                        <span>
                          <span className="font-mono text-xs">{a.action}</span>
                          {a.outcome === "FAILURE" && <span className="ml-2 text-xs font-medium text-danger">failed</span>}
                          <span className="block text-xs text-muted">{a.actor?.name ?? "System"}</span>
                        </span>
                        <span className="text-xs text-muted">{formatDateTime(a.createdAt)}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </Card>
            )}
          </div>

          {widgets.length > 0 && (
            <div>
              <h2 className="mb-3 text-lg font-semibold">Inventory and finance</h2>
              <div className="grid gap-6 md:grid-cols-2">
                {widgets.map((w) => (
                  <WidgetFrame key={w.id} title={w.title} owner={w.owner} sample={w.sample}>
                    {w.render(data.widgets)}
                  </WidgetFrame>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </>
  );
}

export default function DashboardPage() {
  return (
    <Suspense>
      <DashboardContent />
    </Suspense>
  );
}
