"use client";

import { useState } from "react";
import type { AuditLogEntry, Paginated } from "@stocklayer/shared";
import { ExportButton } from "@/components/export-button";
import { Badge, Card, PageHeader } from "@/components/ui/card";
import { DataTable, SearchBox, type Column } from "@/components/ui/data-table";
import { Dialog } from "@/components/ui/dialog";
import { SelectField, TextField } from "@/components/ui/form";
import { Button } from "@/components/ui/button";
import { formatDateTime } from "@/lib/format";
import { useApi, useDebounced } from "@/lib/use-api";

const ACTION_GROUPS = [
  { value: "auth.", label: "Login and logout" },
  { value: "user.", label: "Users" },
  { value: "organization.", label: "Organization" },
  { value: "subscription.", label: "Subscription" },
  { value: "approval.", label: "Approvals" },
  { value: "plan.", label: "Plan limits" },
  { value: "access.", label: "Access denied" },
  { value: "stock.", label: "Stock" },
  { value: "report.", label: "Report exports" },
];

export default function AuditPage() {
  const [q, setQ] = useState("");
  const [action, setAction] = useState("");
  const [outcome, setOutcome] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [page, setPage] = useState(1);
  const [dir, setDir] = useState<"asc" | "desc">("desc");
  const [open, setOpen] = useState<AuditLogEntry | null>(null);
  const search = useDebounced(q);
  const reset = <T,>(set: (v: T) => void) => (v: T) => {
    set(v);
    setPage(1);
  };

  const logs = useApi<Paginated<AuditLogEntry>>("/audit-logs", { q: search, action, outcome, from, to, page, pageSize: 20, sort: "createdAt", dir });

  const columns: Column<AuditLogEntry>[] = [
    { key: "createdAt", header: "When", sortable: true, render: (l) => <span className="whitespace-nowrap">{formatDateTime(l.createdAt)}</span> },
    { key: "action", header: "Action", render: (l) => <span className="font-mono text-xs">{l.action}</span> },
    { key: "outcome", header: "Result", render: (l) => <Badge tone={l.outcome === "SUCCESS" ? "success" : "danger"}>{l.outcome === "SUCCESS" ? "Success" : "Failed"}</Badge> },
    { key: "actor", header: "By", render: (l) => (l.actor ? <span title={l.actor.email}>{l.actor.name}</span> : <span className="text-muted">System / unknown</span>) },
    { key: "entity", header: "Record", render: (l) => (l.entityType ? `${l.entityType}${l.entityId ? ` · ${l.entityId.slice(0, 8)}` : ""}` : "—") },
    {
      key: "details",
      header: "Details",
      className: "text-right",
      render: (l) => (
        <Button size="sm" variant="ghost" onClick={() => setOpen(l)} aria-label={`Details of ${l.action} at ${formatDateTime(l.createdAt)}`}>
          View
        </Button>
      ),
    },
  ];

  const filtered = Boolean(q || action || outcome || from || to);

  return (
    <>
      <PageHeader title="Audit log" description="Who did what and when in your organization. Failed attempts are recorded too. Entries cannot be edited or deleted."
        actions={<ExportButton path="/audit-logs/export" query={{ q: search, action, outcome, from, to }} />}
      />
      <Card>
        <DataTable
          caption="Audit log"
          columns={columns}
          rows={logs.data?.items}
          rowKey={(l) => l.id}
          total={logs.data?.total}
          page={page}
          pageSize={20}
          onPageChange={setPage}
          sort="createdAt"
          dir={dir}
          onSortChange={(_, d) => reset(setDir)(d)}
          loading={logs.loading}
          error={logs.error}
          onRetry={logs.reload}
          emptyTitle={filtered ? "No entries match these filters" : "No activity yet"}
          emptyMessage={filtered ? "Try a wider date range or clear the filters." : "Actions such as logins and user changes will appear here."}
          toolbar={
            <>
              <SearchBox value={q} onChange={reset(setQ)} label="Search" placeholder="Action, record id, email" />
              <div className="sm:w-48">
                <SelectField label="Area" value={action} onChange={(e) => reset(setAction)(e.target.value)} placeholder="All areas" options={ACTION_GROUPS} />
              </div>
              <div className="sm:w-36">
                <SelectField label="Result" value={outcome} onChange={(e) => reset(setOutcome)(e.target.value)} placeholder="All" options={[{ value: "SUCCESS", label: "Success" }, { value: "FAILURE", label: "Failed" }]} />
              </div>
              <div className="sm:w-40">
                <TextField label="From" type="date" value={from} onChange={(e) => reset(setFrom)(e.target.value)} />
              </div>
              <div className="sm:w-40">
                <TextField label="To" type="date" value={to} min={from || undefined} onChange={(e) => reset(setTo)(e.target.value)} />
              </div>
            </>
          }
        />
      </Card>
      {open && (
        <Dialog open onClose={() => setOpen(null)} title={open.action} description={formatDateTime(open.createdAt)}>
          <dl className="grid grid-cols-[8rem_1fr] gap-x-3 gap-y-2 text-sm">
            <dt className="text-muted">Result</dt>
            <dd>{open.outcome}</dd>
            {open.errorMessage && (
              <>
                <dt className="text-muted">Reason</dt>
                <dd className="break-words">{open.errorMessage}</dd>
              </>
            )}
            <dt className="text-muted">By</dt>
            <dd>{open.actor ? `${open.actor.name} (${open.actor.email})` : "System / unknown"}</dd>
            <dt className="text-muted">Record</dt>
            <dd className="break-all">{open.entityType ? `${open.entityType} ${open.entityId ?? ""}` : "—"}</dd>
            <dt className="text-muted">IP address</dt>
            <dd>{open.ip ?? "—"}</dd>
            <dt className="text-muted">Request id</dt>
            <dd className="break-all font-mono text-xs">{open.requestId ?? "—"}</dd>
          </dl>
          {open.metadata != null && (
            <pre className="mt-4 max-h-60 overflow-auto rounded-md bg-surface-2 p-3 text-xs">{JSON.stringify(open.metadata, null, 2)}</pre>
          )}
        </Dialog>
      )}
    </>
  );
}
