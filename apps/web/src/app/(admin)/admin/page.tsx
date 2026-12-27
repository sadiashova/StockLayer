"use client";

import { useState } from "react";
import { suspendOrgSchema, type AdminOrganizationRow, type AdminOverview, type FailedLoginGroup, type Paginated } from "@stocklayer/shared";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Badge, Card, CardHeader, PageHeader } from "@/components/ui/card";
import { DataTable, SearchBox, type Column } from "@/components/ui/data-table";
import { ConfirmDialog, Dialog } from "@/components/ui/dialog";
import { SelectField, TextField } from "@/components/ui/form";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/states";
import { useToast } from "@/components/ui/toast";
import { api, ApiError } from "@/lib/api";
import { formatDate, formatDateTime } from "@/lib/format";
import { useApi, useDebounced } from "@/lib/use-api";

const SUB_TONE = { TRIALING: "info", ACTIVE: "success", EXPIRED: "danger" } as const;

function Tile({ label, value, hint }: { label: string; value: number | string; hint?: string }) {
  return (
    <div className="rounded-xl border border-border bg-surface p-5 shadow-sm">
      <p className="text-sm text-muted">{label}</p>
      <p className="mt-1 text-3xl font-semibold tabular-nums">{value}</p>
      {hint && <p className="mt-1 text-xs text-muted">{hint}</p>}
    </div>
  );
}

export default function AdminPage() {
  const toast = useToast();
  const overview = useApi<AdminOverview>("/admin/overview");
  const failed = useApi<FailedLoginGroup[]>("/admin/failed-logins");
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);
  const search = useDebounced(q);
  const orgs = useApi<Paginated<AdminOrganizationRow>>("/admin/organizations", { q: search, status, page, pageSize: 10 });

  const [suspendFor, setSuspendFor] = useState<AdminOrganizationRow | null>(null);
  const [reactivateFor, setReactivateFor] = useState<AdminOrganizationRow | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const refreshAll = () => {
    orgs.reload();
    overview.reload();
  };

  async function reactivate() {
    if (!reactivateFor) return;
    setBusy(true);
    setErr(null);
    try {
      await api(`/admin/organizations/${reactivateFor.id}/reactivate`, { method: "POST" });
      toast(`${reactivateFor.name} is active again.`);
      setReactivateFor(null);
      refreshAll();
    } catch (e) {
      setErr(e instanceof ApiError ? e.message : "Something went wrong.");
    } finally {
      setBusy(false);
    }
  }

  const columns: Column<AdminOrganizationRow>[] = [
    { key: "name", header: "Organization", render: (o) => (<div><p className="font-medium">{o.name}</p><p className="text-xs text-muted">{o.email}</p></div>) },
    { key: "status", header: "Status", render: (o) => (
      <div>
        <Badge tone={o.status === "ACTIVE" ? "success" : "danger"}>{o.status === "ACTIVE" ? "Active" : "Suspended"}</Badge>
        {o.suspendedReason && <p className="mt-1 text-xs text-muted">{o.suspendedReason}</p>}
      </div>
    ) },
    { key: "plan", header: "Plan", render: (o) => (o.planName ? <span>{o.planName} {o.subscriptionStatus && <Badge tone={SUB_TONE[o.subscriptionStatus]}>{o.subscriptionStatus.toLowerCase()}</Badge>}</span> : "—") },
    { key: "users", header: "Users", render: (o) => o.userCount },
    { key: "createdAt", header: "Registered", render: (o) => formatDate(o.createdAt) },
    { key: "actions", header: "Actions", className: "text-right", render: (o) =>
      o.status === "ACTIVE" ? (
        <Button size="sm" variant="danger" onClick={() => setSuspendFor(o)} aria-label={`Suspend ${o.name}`}>Suspend</Button>
      ) : (
        <Button size="sm" variant="secondary" onClick={() => { setErr(null); setReactivateFor(o); }} aria-label={`Reactivate ${o.name}`}>Reactivate</Button>
      ) },
  ];

  const o = overview.data;
  return (
    <>
      <PageHeader title="Platform administration" description="Super Admin view across all organizations. Every change here is written to the audit log." />
      {overview.error ? <ErrorState message={overview.error} onRetry={overview.reload} /> : !o ? <LoadingState rows={2} /> : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <Tile label="Organizations" value={o.organizations.total} hint={`${o.organizations.suspended} suspended · ${o.organizations.newLast7Days} new this week`} />
          <Tile label="Subscriptions" value={o.subscriptions.ACTIVE} hint={`active · ${o.subscriptions.TRIALING} on trial · ${o.subscriptions.EXPIRED} expired`} />
          <Tile label="Users" value={o.users.total} hint={`${o.users.active} active`} />
          <Tile label="Failed logins (24 h)" value={o.failedLogins24h} hint={`${o.lockedAccounts} account(s) locked now`} />
        </div>
      )}

      <Card className="mt-6">
        <CardHeader title="Organizations" />
        <DataTable
          caption="Organizations" columns={columns} rows={orgs.data?.items} rowKey={(x) => x.id}
          total={orgs.data?.total} page={page} pageSize={10} onPageChange={setPage}
          loading={orgs.loading} error={orgs.error} onRetry={orgs.reload}
          emptyTitle="No organizations match" emptyMessage="Try another search or clear the status filter."
          toolbar={
            <>
              <SearchBox value={q} onChange={(v) => { setQ(v); setPage(1); }} label="Search organizations" placeholder="Name or email" />
              <div className="sm:w-44">
                <SelectField label="Status" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }} placeholder="All" options={[{ value: "ACTIVE", label: "Active" }, { value: "SUSPENDED", label: "Suspended" }]} />
              </div>
            </>
          }
        />
      </Card>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader title="Failed logins (last 24 hours)" description="Grouped by email; many failures can mean someone is guessing passwords." />
          {failed.error ? <ErrorState message={failed.error} onRetry={failed.reload} /> : !failed.data ? <LoadingState rows={3} /> : failed.data.length === 0 ? (
            <EmptyState title="No failed logins" />
          ) : (
            <ul className="divide-y divide-border text-sm">
              {failed.data.map((g) => (
                <li key={g.email} className="flex flex-wrap items-center justify-between gap-2 py-2">
                  <span>
                    <span className="font-medium">{g.email}</span> {g.locked && <Badge tone="danger">locked</Badge>}
                    <span className="block text-xs text-muted">{g.reasons.join(", ")} · last {formatDateTime(g.lastAttemptAt)} · {g.lastIp ?? "unknown IP"}</span>
                  </span>
                  <Badge tone={g.failures >= 5 ? "danger" : "warning"}>{g.failures} failed</Badge>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card>
          <CardHeader title="Recent admin actions" />
          {!o ? <LoadingState rows={3} /> : o.recentAdminActions.length === 0 ? <EmptyState title="No admin actions yet" /> : (
            <ul className="divide-y divide-border text-sm">
              {o.recentAdminActions.map((a) => (
                <li key={a.id} className="flex flex-wrap justify-between gap-2 py-2">
                  <span className="font-mono text-xs">{a.action}{a.outcome === "FAILURE" && <span className="ml-2 text-danger">failed</span>}</span>
                  <span className="text-xs text-muted">{formatDateTime(a.createdAt)}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      {suspendFor && (
        <SuspendDialog
          org={suspendFor}
          onClose={() => setSuspendFor(null)}
          onDone={() => {
            toast(`${suspendFor.name} is suspended.`);
            setSuspendFor(null);
            refreshAll();
          }}
        />
      )}
      <ConfirmDialog
        open={reactivateFor !== null}
        title={`Reactivate ${reactivateFor?.name ?? ""}?`}
        message="All users of this organization can log in and work again."
        confirmLabel="Reactivate organization"
        tone="primary"
        busy={busy}
        error={err}
        onConfirm={() => void reactivate()}
        onCancel={() => setReactivateFor(null)}
      />
    </>
  );
}

/** Suspension needs a reason and an explicit confirmation (BB-15). */
function SuspendDialog({ org, onClose, onDone }: { org: AdminOrganizationRow; onClose: () => void; onDone: () => void }) {
  const [reason, setReason] = useState("");
  const [fieldError, setFieldError] = useState<string | undefined>();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const parsed = suspendOrgSchema.safeParse({ reason });
    if (!parsed.success) {
      setFieldError(parsed.error.issues[0]?.message);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await api(`/admin/organizations/${org.id}/suspend`, { method: "POST", body: parsed.data });
      onDone();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Something went wrong.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open onClose={onClose} title={`Suspend ${org.name}?`} description={`All ${org.userCount} users of this organization will be blocked immediately, with a message to contact the platform administrator. No data is deleted.`}>
      <form onSubmit={(e) => void submit(e)} noValidate className="flex flex-col gap-4">
        {error && <Alert tone="danger">{error}</Alert>}
        <TextField label="Reason (shown in the audit log)" value={reason} onChange={(e) => setReason(e.target.value)} error={fieldError} required data-autofocus />
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="danger" loading={busy}>Suspend organization</Button>
        </div>
      </form>
    </Dialog>
  );
}
