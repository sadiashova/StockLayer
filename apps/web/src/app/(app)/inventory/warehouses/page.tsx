"use client";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Badge, Card, PageHeader } from "@/components/ui/card";
import { DataTable, type Column } from "@/components/ui/data-table";
import { ConfirmDialog, Dialog } from "@/components/ui/dialog";
import { TextField } from "@/components/ui/form";
import { Alert } from "@/components/ui/alert";
import { useToast } from "@/components/ui/toast";
import { api, ApiError } from "@/lib/api";
import { useSession } from "@/lib/session";
import { useApi } from "@/lib/use-api";

type WarehouseRow = {
  id: string;
  name: string;
  code: string;
  address: string;
  isActive: boolean;
  _count: { stockBalances: number };
};

type FormState = { name: string; code: string; address: string };
const emptyForm: FormState = { name: "", code: "", address: "" };

export default function WarehousesPage() {
  const { can } = useSession();
  const toast = useToast();
  const canManage = can("warehouses.manage");

  const warehouses = useApi<WarehouseRow[]>("/inventory/warehouses");

  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<WarehouseRow | null>(null);
  const [deactivating, setDeactivating] = useState<WarehouseRow | null>(null);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  async function deactivate() {
    if (!deactivating) return;
    setBusy(true);
    setActionError(null);
    try {
      await api(`/inventory/warehouses/${deactivating.id}/deactivate`, { method: "PATCH" });
      toast(`${deactivating.name} deactivated.`);
      setDeactivating(null);
      warehouses.reload();
    } catch (err) {
      setActionError(err instanceof ApiError ? err.message : "Something went wrong.");
    } finally {
      setBusy(false);
    }
  }

  const columns: Column<WarehouseRow>[] = [
    {
      key: "name",
      header: "Name",
      sortable: true,
      render: (w) => <span className="font-medium">{w.name}</span>,
    },
    { key: "code", header: "Code", render: (w) => <span className="font-mono text-xs">{w.code}</span> },
    { key: "address", header: "Address", render: (w) => w.address || "—" },
    {
      key: "stock",
      header: "Stock lines",
      render: (w) => w._count.stockBalances.toLocaleString(),
    },
    {
      key: "status",
      header: "Status",
      render: (w) => (
        <Badge tone={w.isActive ? "success" : "danger"}>
          {w.isActive ? "Active" : "Inactive"}
        </Badge>
      ),
    },
  ];

  if (canManage) {
    columns.push({
      key: "actions",
      header: "Actions",
      className: "text-right",
      render: (w) => (
        <div className="flex justify-end gap-2">
          <Button size="sm" variant="secondary" onClick={() => setEditing(w)}>
            Edit
          </Button>
          {w.isActive && (
            <Button size="sm" variant="ghost" onClick={() => setDeactivating(w)}>
              Deactivate
            </Button>
          )}
        </div>
      ),
    });
  }

  return (
    <>
      <PageHeader
        title="Warehouses"
        description="Physical locations that hold your stock."
        actions={
          canManage ? <Button onClick={() => setAdding(true)}>Add warehouse</Button> : undefined
        }
      />
      <Card>
        <DataTable
          caption="Warehouses"
          columns={columns}
          rows={warehouses.data}
          rowKey={(w) => w.id}
          loading={warehouses.loading}
          error={warehouses.error}
          onRetry={warehouses.reload}
          emptyTitle="No warehouses yet"
          emptyMessage="Add at least two warehouses to enable stock transfers."
          emptyAction={
            canManage ? (
              <Button size="sm" onClick={() => setAdding(true)}>Add warehouse</Button>
            ) : undefined
          }
        />
      </Card>

      {adding && (
        <WarehouseDialog
          title="Add warehouse"
          onClose={() => setAdding(false)}
          onSaved={() => { setAdding(false); warehouses.reload(); toast("Warehouse added."); }}
        />
      )}

      {editing && (
        <WarehouseDialog
          title="Edit warehouse"
          initial={editing}
          warehouseId={editing.id}
          onClose={() => setEditing(null)}
          onSaved={() => { setEditing(null); warehouses.reload(); toast("Warehouse updated."); }}
        />
      )}

      <ConfirmDialog
        open={deactivating !== null}
        title={`Deactivate ${deactivating?.name ?? ""}?`}
        message="The warehouse must have zero available stock before it can be deactivated."
        confirmLabel="Deactivate warehouse"
        tone="danger"
        busy={busy}
        error={actionError}
        onConfirm={() => void deactivate()}
        onCancel={() => { setDeactivating(null); setActionError(null); }}
      />
    </>
  );
}

function WarehouseDialog({
  title,
  initial,
  warehouseId,
  onClose,
  onSaved,
}: {
  title: string;
  initial?: WarehouseRow;
  warehouseId?: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [form, setForm] = useState<FormState>(
    initial ? { name: initial.name, code: initial.code, address: initial.address } : emptyForm,
  );
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!form.name || !form.code) { setError("Name and code are required."); return; }
    setBusy(true);
    setError(null);
    try {
      if (warehouseId) {
        await api(`/inventory/warehouses/${warehouseId}`, { method: "PATCH", body: form });
      } else {
        await api("/inventory/warehouses", { method: "POST", body: form });
      }
      onSaved();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Something went wrong.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open onClose={onClose} title={title}>
      <form onSubmit={(e) => void submit(e)} className="flex flex-col gap-4">
        {error && <Alert tone="danger">{error}</Alert>}
        <TextField label="Name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required data-autofocus />
        <TextField label="Code" value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} required hint="Short unique code, e.g. WH-01" />
        <TextField label="Address" value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} />
        <div className="flex justify-end gap-2 pt-2">
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button type="submit" loading={busy}>{warehouseId ? "Save changes" : "Add warehouse"}</Button>
        </div>
      </form>
    </Dialog>
  );
}
