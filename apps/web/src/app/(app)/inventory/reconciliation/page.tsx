"use client";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Badge, Card, PageHeader } from "@/components/ui/card";
import { DataTable, type Column } from "@/components/ui/data-table";
import { ConfirmDialog, Dialog } from "@/components/ui/dialog";
import { TextField, SelectField } from "@/components/ui/form";
import { Alert } from "@/components/ui/alert";
import { useToast } from "@/components/ui/toast";
import { api, ApiError } from "@/lib/api";
import { useSession } from "@/lib/session";
import { useApi } from "@/lib/use-api";
import { formatDateTime } from "@/lib/format";

type ReconciliationRow = {
  id: string;
  status: string;
  warehouse: { id: string; name: string };
  _count: { lines: number };
  createdAt: string;
  approvedAt: string | null;
};

type WarehouseOption = { id: string; name: string; code: string };
type ProductOption = { id: string; sku: string; name: string };

const statusTone = {
  DRAFT: "warning",
  PENDING_APPROVAL: "info",
  APPROVED: "success",
  REJECTED: "danger",
} as const;

type CountLine = { productId: string; countedQuantity: string; note: string };

export default function ReconciliationPage() {
  const { can } = useSession();
  const toast = useToast();

  const reconciliations = useApi<ReconciliationRow[]>("/inventory/reconciliation");
  const warehouses = useApi<WarehouseOption[]>("/inventory/warehouses");

  const [creating, setCreating] = useState(false);
  const [approving, setApproving] = useState<ReconciliationRow | null>(null);
  const [rejecting, setRejecting] = useState<ReconciliationRow | null>(null);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const warehouseOptions = (warehouses.data ?? []).map((w) => ({
    value: w.id,
    label: `${w.name} (${w.code})`,
  }));

  async function approve() {
    if (!approving) return;
    setBusy(true); setActionError(null);
    try {
      await api(`/inventory/reconciliation/${approving.id}/approve`, { method: "PATCH" });
      toast("Reconciliation approved. Stock balances updated.");
      setApproving(null);
      reconciliations.reload();
    } catch (err) {
      setActionError(err instanceof ApiError ? err.message : "Something went wrong.");
    } finally { setBusy(false); }
  }

  async function reject() {
    if (!rejecting) return;
    setBusy(true); setActionError(null);
    try {
      await api(`/inventory/reconciliation/${rejecting.id}/reject`, { method: "PATCH" });
      toast("Reconciliation rejected. No changes made.");
      setRejecting(null);
      reconciliations.reload();
    } catch (err) {
      setActionError(err instanceof ApiError ? err.message : "Something went wrong.");
    } finally { setBusy(false); }
  }

  const columns: Column<ReconciliationRow>[] = [
    {
      key: "warehouse",
      header: "Warehouse",
      render: (r) => r.warehouse.name,
    },
    {
      key: "status",
      header: "Status",
      render: (r) => (
        <Badge tone={statusTone[r.status as keyof typeof statusTone] ?? "warning"}>
          {r.status.replace(/_/g, " ")}
        </Badge>
      ),
    },
    { key: "lines", header: "Lines", render: (r) => r._count.lines },
    { key: "createdAt", header: "Created", render: (r) => formatDateTime(r.createdAt) },
    {
      key: "approvedAt",
      header: "Approved",
      render: (r) => (r.approvedAt ? formatDateTime(r.approvedAt) : "—"),
    },
    {
      key: "actions",
      header: "Actions",
      className: "text-right",
      render: (r) =>
        r.status === "PENDING_APPROVAL" && can("stock.adjust") ? (
          <div className="flex justify-end gap-2">
            <Button size="sm" variant="secondary" onClick={() => setApproving(r)}>
              Approve
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setRejecting(r)}>
              Reject
            </Button>
          </div>
        ) : null,
    },
  ];

  return (
    <>
      <PageHeader
        title="Stock Reconciliation"
        description="Compare physical counts against system stock and apply corrections."
        actions={
          can("stock.adjust") ? (
            <Button onClick={() => setCreating(true)}>Start count</Button>
          ) : undefined
        }
      />
      <Card>
        <DataTable
          caption="Stock reconciliations"
          columns={columns}
          rows={reconciliations.data}
          rowKey={(r) => r.id}
          loading={reconciliations.loading}
          error={reconciliations.error}
          onRetry={reconciliations.reload}
          emptyTitle="No reconciliations yet"
          emptyMessage="Start a physical count to compare actual stock against system records."
          emptyAction={
            can("stock.adjust") ? (
              <Button size="sm" onClick={() => setCreating(true)}>Start count</Button>
            ) : undefined
          }
        />
      </Card>

      {creating && (
        <StartCountDialog
          warehouseOptions={warehouseOptions}
          onClose={() => setCreating(false)}
          onSaved={() => {
            setCreating(false);
            reconciliations.reload();
            toast("Physical count submitted for approval.");
          }}
        />
      )}

      <ConfirmDialog
        open={approving !== null}
        title="Approve this reconciliation?"
        message="Stock balances will be updated immediately based on the variance lines. This cannot be undone."
        confirmLabel="Approve and apply"
        tone="primary"
        busy={busy}
        error={actionError}
        onConfirm={() => void approve()}
        onCancel={() => { setApproving(null); setActionError(null); }}
      />

      <ConfirmDialog
        open={rejecting !== null}
        title="Reject this reconciliation?"
        message="No stock changes will be made. The count will be marked as rejected."
        confirmLabel="Reject"
        tone="danger"
        busy={busy}
        error={actionError}
        onConfirm={() => void reject()}
        onCancel={() => { setRejecting(null); setActionError(null); }}
      />
    </>
  );
}

function StartCountDialog({
  warehouseOptions,
  onClose,
  onSaved,
}: {
  warehouseOptions: { value: string; label: string }[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const products = useApi<{ items: ProductOption[] }>("/inventory/products", { pageSize: 200 });
  const productOptions = (products.data?.items ?? []).map((p) => ({
    value: p.id,
    label: `${p.sku} — ${p.name}`,
  }));

  const [warehouseId, setWarehouseId] = useState("");
  const [lines, setLines] = useState<CountLine[]>([{ productId: "", countedQuantity: "", note: "" }]);
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  function updateLine(i: number, field: keyof CountLine, value: string) {
    setLines((prev) => prev.map((line, idx) => (idx === i ? { ...line, [field]: value } : line)));
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!warehouseId) { setError("Warehouse is required."); return; }
    const validLines = lines.filter(
      (l) => l.productId && l.countedQuantity !== "" && parseFloat(l.countedQuantity) >= 0,
    );
    if (!validLines.length) { setError("Add at least one product count line."); return; }
    setBusy(true); setError(null);
    try {
      await api("/inventory/reconciliation", {
        method: "POST",
        body: {
          warehouseId,
          note: note || undefined,
          lines: validLines.map((l) => ({
            productId: l.productId,
            countedQuantity: parseFloat(l.countedQuantity),
            note: l.note || undefined,
          })),
        },
      });
      onSaved();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Something went wrong.");
    } finally { setBusy(false); }
  }

  return (
    <Dialog open onClose={onClose} title="Start physical count" description="Enter the quantity you physically counted for each product.">
      <form onSubmit={(e) => void submit(e)} className="flex flex-col gap-4">
        {error && <Alert tone="danger">{error}</Alert>}
        <SelectField
          label="Warehouse"
          value={warehouseId}
          onChange={(e) => setWarehouseId(e.target.value)}
          placeholder="Select warehouse"
          options={warehouseOptions}
          required
        />
        <div className="flex flex-col gap-2">
          <p className="text-sm font-medium">Count lines</p>
          {lines.map((line, i) => (
            <div key={i} className="rounded-lg border border-border p-3 flex flex-col gap-2">
              <div className="flex gap-2 items-end">
                <div className="flex-1">
                  <SelectField
                    label="Product"
                    value={line.productId}
                    onChange={(e) => updateLine(i, "productId", e.target.value)}
                    placeholder="Select product"
                    options={productOptions}
                  />
                </div>
                <div className="w-32">
                  <TextField
                    label="Counted qty"
                    type="number"
                    value={line.countedQuantity}
                    onChange={(e) => updateLine(i, "countedQuantity", e.target.value)}
                    hint="Physical count"
                  />
                </div>
                {lines.length > 1 && (
                  <Button
                    variant="ghost"
                    size="sm"
                    type="button"
                    onClick={() => setLines((prev) => prev.filter((_, idx) => idx !== i))}
                  >
                    ✕
                  </Button>
                )}
              </div>
              <TextField
                label="Note"
                value={line.note}
                onChange={(e) => updateLine(i, "note", e.target.value)}
                hint="Optional remark for this line"
              />
            </div>
          ))}
          <Button
            variant="secondary"
            size="sm"
            type="button"
            onClick={() => setLines((prev) => [...prev, { productId: "", countedQuantity: "", note: "" }])}
          >
            + Add product
          </Button>
        </div>
        <TextField label="Overall note" value={note} onChange={(e) => setNote(e.target.value)} />
        <div className="flex justify-end gap-2 pt-2">
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button type="submit" loading={busy}>Submit count</Button>
        </div>
      </form>
    </Dialog>
  );
}
