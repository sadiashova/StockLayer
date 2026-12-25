"use client";

import { useState } from "react";
import { LIMITED_RESOURCES, type PlanInfo, type SubscriptionOverview } from "@stocklayer/shared";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/dialog";
import { useToast } from "@/components/ui/toast";
import { api, ApiError } from "@/lib/api";
import { useSession } from "@/lib/session";
import { Alert } from "@/components/ui/alert";
import { Badge, Card, CardHeader, PageHeader } from "@/components/ui/card";
import { ErrorState, LoadingState } from "@/components/ui/states";
import { cn } from "@/lib/cn";
import { formatBdt, formatDate } from "@/lib/format";
import { useApi } from "@/lib/use-api";

const LABELS = { users: "Users", warehouses: "Warehouses", products: "Products" } as const;
const STATUS = { TRIALING: ["Free trial", "info"], ACTIVE: ["Active", "success"], EXPIRED: ["Expired (read-only)", "danger"] } as const;

function UsageBar({ label, used, limit }: { label: string; used: number | null; limit: number }) {
  const pct = used === null ? 0 : Math.min(100, Math.round((used / Math.max(limit, 1)) * 100));
  const full = used !== null && used >= limit;
  return (
    <div>
      <div className="mb-1 flex justify-between text-sm">
        <span className="font-medium">{label}</span>
        <span className={cn(full && "font-semibold text-danger")}>
          {used === null ? `limit ${limit}` : `${used} of ${limit}`}
        </span>
      </div>
      <div
        className="h-2 rounded-full bg-surface-2"
        role="meter"
        aria-label={`${label} used`}
        aria-valuemin={0}
        aria-valuemax={limit}
        aria-valuenow={used ?? 0}
      >
        <div className={cn("h-2 rounded-full", full ? "bg-danger" : pct >= 80 ? "bg-warning" : "bg-primary")} style={{ width: `${pct}%` }} />
      </div>
      {used === null && <p className="mt-1 text-xs text-muted">Counted once the inventory module (Member 2) is installed.</p>}
      {full && <p className="mt-1 text-xs text-danger">Limit reached: upgrade to add more.</p>}
    </div>
  );
}

type PlanAction = { plan: PlanInfo; kind: "pay" | "upgrade" | "downgrade" } | { kind: "cancel" };

export default function SubscriptionPage() {
  const { data, error, reload, setData } = useApi<SubscriptionOverview>("/subscription");
  const { can, refresh } = useSession();
  const toast = useToast();
  const [action, setAction] = useState<PlanAction | null>(null);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  async function run() {
    if (!action) return;
    setBusy(true);
    setActionError(null);
    try {
      const next =
        action.kind === "cancel"
          ? await api<SubscriptionOverview>("/subscription/pending-change", { method: "DELETE" })
          : await api<SubscriptionOverview>(action.kind === "pay" ? "/subscription/demo-payment" : "/subscription/change-plan", {
              method: "POST",
              body: { planCode: action.plan.code },
            });
      setData(next);
      void refresh(); // banners (trial, read-only) use the session
      toast(
        action.kind === "pay" ? `Demo payment done: you are on the ${action.plan.name} plan.`
        : action.kind === "upgrade" ? `Upgraded to ${action.plan.name}. The new limits apply now.`
        : action.kind === "downgrade" ? `Downgrade to ${action.plan.name} scheduled for the end of this period.`
        : "Scheduled change cancelled.",
      );
      setAction(null);
    } catch (err) {
      setActionError(err instanceof ApiError ? err.message : "Something went wrong.");
    } finally {
      setBusy(false);
    }
  }
  if (error) return <ErrorState message={error} onRetry={reload} />;
  if (!data) return <LoadingState rows={6} label="Loading subscription" />;
  const s = data.subscription;
  const [statusLabel, statusTone] = STATUS[s.effectiveStatus];
  const manage = can("subscription.manage");
  const currentPrice = data.plans.find((p) => p.code === s.planCode)?.priceMonthlyBdt ?? 0;
  const buttonFor = (p: PlanInfo) => {
    if (!manage) return null;
    if (s.effectiveStatus !== "ACTIVE") {
      return <Button className="mt-4" onClick={() => setAction({ plan: p, kind: "pay" })}>Choose {p.name} (demo payment)</Button>;
    }
    if (p.code === s.planCode) return null;
    if (p.code === s.pendingPlanCode) return <p className="mt-4 text-sm text-muted">Starts {formatDate(s.pendingEffectiveAt)}</p>;
    return p.priceMonthlyBdt > currentPrice ? (
      <Button className="mt-4" onClick={() => setAction({ plan: p, kind: "upgrade" })}>Upgrade now</Button>
    ) : (
      <Button className="mt-4" variant="secondary" onClick={() => setAction({ plan: p, kind: "downgrade" })}>Downgrade at period end</Button>
    );
  };

  return (
    <>
      <PageHeader title="Subscription" description="Your plan, how much of it you use, and the other plans." />
      <p className="mb-4 text-xs text-muted">Plan names, prices and limits are demo assumptions chosen by the team (not from the brief).</p>
      {s.readOnly && (
        <Alert tone="danger" title="Your trial has ended" className="mb-4">
          Everyone can still log in and view data, but nothing can be created or changed until the Owner chooses a plan.
        </Alert>
      )}
      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-1">
          <CardHeader title={`${s.planName} plan`} action={<Badge tone={statusTone}>{statusLabel}</Badge>} />
          <dl className="grid grid-cols-2 gap-y-2 text-sm">
            {s.effectiveStatus === "TRIALING" && (
              <>
                <dt className="text-muted">Trial ends</dt>
                <dd>
                  {formatDate(s.trialEndsAt)} ({s.trialDaysLeft} day{s.trialDaysLeft === 1 ? "" : "s"} left)
                </dd>
              </>
            )}
            {s.currentPeriodEnd && (
              <>
                <dt className="text-muted">Current period ends</dt>
                <dd>{formatDate(s.currentPeriodEnd)}</dd>
              </>
            )}
            {s.pendingPlanCode && (
              <>
                <dt className="text-muted">Scheduled change</dt>
                <dd>
                  {s.pendingPlanCode} on {formatDate(s.pendingEffectiveAt)}
                  {manage && (
                    <Button size="sm" variant="ghost" className="ml-2" onClick={() => setAction({ kind: "cancel" })}>
                      Cancel change
                    </Button>
                  )}
                </dd>
              </>
            )}
          </dl>
        </Card>
        <Card className="lg:col-span-2">
          <CardHeader title="Usage" description="Limits are checked by the server every time something is created." />
          <div className="flex flex-col gap-4">
            {LIMITED_RESOURCES.map((r) => (
              <UsageBar key={r} label={LABELS[r]} used={data.usage[r].used} limit={data.usage[r].limit} />
            ))}
          </div>
        </Card>
      </div>

      <h2 className="mb-3 mt-8 text-lg font-semibold">Compare plans</h2>
      <ul className="grid gap-4 md:grid-cols-3">
        {data.plans.map((p) => {
          const current = p.code === s.planCode;
          return (
            <li key={p.code} className={cn("flex flex-col rounded-xl border bg-surface p-5", current ? "border-primary ring-2 ring-primary/30" : "border-border")}>
              <div className="flex items-center justify-between">
                <h3 className="text-lg font-semibold">{p.name}</h3>
                {current && <Badge tone="info">Current plan</Badge>}
              </div>
              <p className="mt-2 text-2xl font-semibold">
                {formatBdt(p.priceMonthlyBdt)}
                <span className="text-sm font-normal text-muted"> / month</span>
              </p>
              <ul className="mt-4 flex flex-col gap-1 text-sm">
                {LIMITED_RESOURCES.map((r) => (
                  <li key={r}>
                    Up to <strong>{p.limits[r].toLocaleString("en-US")}</strong> {LABELS[r].toLowerCase()}
                  </li>
                ))}
                {p.features.map((f) => (
                  <li key={f} className="text-muted">
                    ✓ {f}
                  </li>
                ))}
              </ul>
              <div className="mt-auto">{buttonFor(p)}</div>
            </li>
          );
        })}
      </ul>
      {manage && (
        <p className="mt-4 text-xs text-muted">
          Demo only: no real payment is taken. Upgrades apply immediately; downgrades start at the end of the current
          period. If you use more than a smaller plan allows, your data is kept but you cannot add more.
        </p>
      )}
      <ConfirmDialog
        open={action !== null}
        title={
          !action ? "" : action.kind === "pay" ? `Pay for the ${action.plan.name} plan (demo)?`
          : action.kind === "upgrade" ? `Upgrade to ${action.plan.name}?`
          : action.kind === "downgrade" ? `Downgrade to ${action.plan.name}?`
          : "Cancel the scheduled change?"
        }
        message={
          !action ? "" : action.kind === "pay" ? `DEMO PAYMENT: no money is charged. Your organization becomes active on ${action.plan.name} (${formatBdt(action.plan.priceMonthlyBdt)}/month) for 30 days.`
          : action.kind === "upgrade" ? `The ${action.plan.name} limits apply immediately (${formatBdt(action.plan.priceMonthlyBdt)}/month, demo).`
          : action.kind === "downgrade" ? `You keep your current plan until ${formatDate(s.currentPeriodEnd)}. After that the ${action.plan.name} limits apply; existing data is kept.`
          : "You will stay on your current plan."
        }
        confirmLabel={!action ? "" : action.kind === "pay" ? "Confirm demo payment" : action.kind === "upgrade" ? "Upgrade now" : action.kind === "downgrade" ? "Schedule downgrade" : "Cancel change"}
        tone={action?.kind === "downgrade" ? "danger" : "primary"}
        busy={busy}
        error={actionError}
        onConfirm={() => void run()}
        onCancel={() => { setAction(null); setActionError(null); }}
      />
    </>
  );
}
