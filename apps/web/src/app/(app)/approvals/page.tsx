"use client";

import { useState } from "react";
import type { ApprovalSummary, Paginated, RoleChangeOptions } from "@stocklayer/shared";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Badge, Card, PageHeader } from "@/components/ui/card";
import { DataTable, type Column } from "@/components/ui/data-table";
import { Dialog } from "@/components/ui/dialog";
import { SelectField, TextField } from "@/components/ui/form";
import { useToast } from "@/components/ui/toast";
import { api, ApiError } from "@/lib/api";
import { formatDateTime } from "@/lib/format";
import { useSession } from "@/lib/session";
import { useApi } from "@/lib/use-api";

const TONE = { PENDING: "warning", APPROVED: "success", DENIED: "danger", CANCELLED: "neutral" } as const;
const LABEL = { PENDING: "Pending", APPROVED: "Approved", DENIED: "Denied", CANCELLED: "Cancelled" } as const;

export default function ApprovalsPage() {
  const { can } = useSession();
  const toast = useToast();
  const [status, setStatus] = useState("PENDING");
  const [page, setPage] = useState(1);
  const list = useApi<Paginated<ApprovalSummary>>("/approvals", { status, page, pageSize: 10 });
  const [creating, setCreating] = useState(false);
  const [deciding, setDeciding] = useState<{ item: ApprovalSummary; decision: "APPROVE" | "DENY" } | null>(null);

  async function cancel(item: ApprovalSummary) {
    try {
      await api(`/approvals/${item.id}/cancel`, { method: "POST" });
      toast("Request cancelled.");
      list.reload();
    } catch (err) {
      toast(err instanceof ApiError ? err.message : "Could not cancel.", "danger");
    }
  }

  const columns: Column<ApprovalSummary>[] = [
    {
      key: "summary",
      header: "Request",
      render: (a) => (
        <div className="min-w-0">
          <p className="font-medium">{a.summary}</p>
          <p className="text-xs text-muted">{a.typeLabel} · “{a.reason}”</p>
          {a.executionError && <p className="mt-1 text-xs font-medium text-danger">Last approval failed: {a.executionError}</p>}
        </div>
      ),
    },
    { key: "requestedBy", header: "Requested by", render: (a) => (<span>{a.requestedBy.name}<span className="block text-xs text-muted">{formatDateTime(a.createdAt)}</span></span>) },
    {
      key: "status",
      header: "Status",
      render: (a) => (
        <span>
          <Badge tone={TONE[a.status]}>{LABEL[a.status]}</Badge>
          {a.decidedBy && <span className="block text-xs text-muted">by {a.decidedBy.name}{a.decisionNote ? `: “${a.decisionNote}”` : ""}</span>}
        </span>
      ),
    },
    {
      key: "actions",
      header: "Actions",
      className: "text-right",
      render: (a) => (
        <div className="flex flex-wrap justify-end gap-2">
          {a.canDecide && (
            <>
              <Button size="sm" onClick={() => setDeciding({ item: a, decision: "APPROVE" })} aria-label={`Approve: ${a.summary}`}>Approve</Button>
              <Button size="sm" variant="secondary" onClick={() => setDeciding({ item: a, decision: "DENY" })} aria-label={`Deny: ${a.summary}`}>Deny</Button>
            </>
          )}
          {a.canCancel && <Button size="sm" variant="ghost" onClick={() => void cancel(a)}>Cancel</Button>}
          {a.status === "PENDING" && !a.canDecide && !a.canCancel && <span className="text-xs text-muted">Waiting for an approver</span>}
          {a.status === "PENDING" && a.canCancel && <span className="text-xs text-muted">Someone else must approve</span>}
        </div>
      ),
    },
  ];

  return (
    <>
      <PageHeader
        title="Approvals"
        description="Sensitive changes need a second person. Nobody can approve their own request."
        actions={can("approvals.request") ? <Button onClick={() => setCreating(true)}>New request</Button> : undefined}
      />
      <Card>
        <DataTable
          caption="Approval requests" columns={columns} rows={list.data?.items} rowKey={(a) => a.id}
          total={list.data?.total} page={page} pageSize={10} onPageChange={setPage}
          loading={list.loading} error={list.error} onRetry={list.reload}
          emptyTitle={status === "PENDING" ? "Nothing waiting for a decision" : "No requests"}
          emptyMessage={can("approvals.decide") ? "New requests from your team appear here." : "Requests you make appear here."}
          toolbar={
            <div className="sm:w-48">
              <SelectField label="Show" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }} placeholder="All requests" options={Object.entries(LABEL).map(([value, label]) => ({ value, label }))} />
            </div>
          }
        />
      </Card>
      {creating && <NewRequestDialog onClose={() => setCreating(false)} onCreated={() => { setCreating(false); toast("Request sent for approval."); list.reload(); }} />}
      {deciding && (
        <DecideDialog
          {...deciding}
          onClose={() => setDeciding(null)}
          onDone={(a) => { setDeciding(null); toast(a.status === "APPROVED" ? "Approved and applied." : "Request denied."); list.reload(); }}
        />
      )}
    </>
  );
}

function NewRequestDialog({ onClose, onCreated }: { onClose: () => void; onCreated: () => void }) {
  const options = useApi<RoleChangeOptions>("/approvals/types/user.role.change/options");
  const [form, setForm] = useState({ userId: "", roleId: "", reason: "" });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api("/approvals", { method: "POST", body: { type: "user.role.change", payload: { userId: form.userId, roleId: form.roleId }, reason: form.reason } });
      onCreated();
    } catch (err) {
      if (err instanceof ApiError) {
        setErrors(err.fields);
        setError(err.message);
      } else setError("Something went wrong.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open onClose={onClose} title="New approval request" description="Ask an approver to change a user's role. Members 2 and 3 will add more request types (transfers, purchase orders).">
      <form onSubmit={(e) => void submit(e)} noValidate className="flex flex-col gap-4">
        {error && <Alert tone="danger">{error}</Alert>}
        {options.error && <Alert tone="danger">{options.error}</Alert>}
        <SelectField label="User" value={form.userId} onChange={(e) => setForm({ ...form, userId: e.target.value })} placeholder="Choose a user" options={(options.data?.users ?? []).map((u) => ({ value: u.id, label: `${u.name} (${u.roleName ?? "no role"})` }))} error={errors["payload.userId"]} required data-autofocus />
        <SelectField label="New role" value={form.roleId} onChange={(e) => setForm({ ...form, roleId: e.target.value })} placeholder="Choose a role" options={(options.data?.roles ?? []).map((r) => ({ value: r.id, label: r.name }))} error={errors["payload.roleId"]} required />
        <TextField label="Reason" value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} error={errors.reason} required />
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button type="submit" loading={busy}>Send for approval</Button>
        </div>
      </form>
    </Dialog>
  );
}

function DecideDialog({ item, decision, onClose, onDone }: { item: ApprovalSummary; decision: "APPROVE" | "DENY"; onClose: () => void; onDone: (a: ApprovalSummary) => void }) {
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      onDone(await api<ApprovalSummary>(`/approvals/${item.id}/decision`, { method: "POST", body: { decision, note: note || undefined } }));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Something went wrong.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open onClose={onClose} title={decision === "APPROVE" ? "Approve this request?" : "Deny this request?"} description={item.summary}>
      <form onSubmit={(e) => void submit(e)} className="flex flex-col gap-4">
        {error && <Alert tone="danger">{error}</Alert>}
        <p className="text-sm">Requested by {item.requestedBy.name}: “{item.reason}”</p>
        <TextField label="Note (optional)" value={note} onChange={(e) => setNote(e.target.value)} data-autofocus />
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button type="submit" variant={decision === "APPROVE" ? "primary" : "danger"} loading={busy}>
            {decision === "APPROVE" ? "Approve and apply" : "Deny request"}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
