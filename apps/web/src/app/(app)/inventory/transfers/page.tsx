"use client";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Badge, Card, PageHeader } from "@/components/ui/card";
import { DataTable, type Column } from "@/components/ui/data-table";
import { ConfirmDialog, Dialog } from "@/components/ui/dialog";
import { SelectField, TextField } from "@/components/ui/form";
import { BaseQuantity, ProductSelect, UnitSelect, type PickedProduct } from "@/components/product-select";
import { Alert } from "@/components/ui/alert";
import { useToast } from "@/components/ui/toast";
import { api, ApiError, errorText } from "@/lib/api";
import { formatDateTime } from "@/lib/format";
import { useSession } from "@/lib/session";
import { useApi } from "@/lib/use-api";

/**
 * Inter-warehouse transfers (integration): request -> approve (by someone else)
 * -> dispatch -> receive (also in parts) -> received, or close short with a note.
 */
type TransferRow = {
  id: string;
  status: string;
  requestedById: string | null;
  note: string | null;
  fromWarehouse: { id: string; name: string; code: string };
  toWarehouse: { id: string; name: string; code: string };
  _count: { items: number };
  createdAt: string;
};

type TransferDetail = Omit<TransferRow, "_count"> & {
  discrepancyNote: string | null;
  items: {
    id: string;
    quantityRequested: string;
    quantityDispatched: string;
    quantityReceived: string;
    quantityDiscrepancy: string;
    product: { id: string; sku: string; name: string; unitLabel: string };
  }[];
};

type WarehouseOption = { id: string; name: string; code: string };

const statusTone = {
  DRAFT: "neutral",
  PENDING_APPROVAL: "warning",
  APPROVED: "info",
  DISPATCHED: "info",
  PARTIALLY_RECEIVED: "warning",
  RECEIVED: "success",
  CLOSED_SHORT: "danger",
  CANCELLED: "neutral",
} as const;

const label = (s: string) => s.replaceAll("_", " ").toLowerCase().replace(/^./, (c) => c.toUpperCase());
const n = (v: string | number) => Number(v).toLocaleString("en-US", { maximumFractionDigits: 2 });

export default function TransfersPage() {
  const { me, can } = useSession();
  const toast = useToast();
  const transfers = useApi<TransferRow[]>("/inventory/transfers");
  const warehouses = useApi<WarehouseOption[]>("/inventory/warehouses");

  const [creating, setCreating] = useState(false);
  const [receiving, setReceiving] = useState<TransferDetail | null>(null);
  const [closing, setClosing] = useState<TransferDetail | null>(null);
  const [confirm, setConfirm] = useState<{ row: TransferRow; action: "approve" | "reject" | "dispatch" } | null>(null);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  async function load(row: TransferRow) {
    try {
      return await api<TransferDetail>(`/inventory/transfers/${row.id}`);
    } catch (err) {
      toast(err instanceof ApiError ? err.message : "Could not load the transfer.", "danger");
      return null;
    }
  }

  async function runAction() {
    if (!confirm) return;
    setBusy(true);
    setActionError(null);
    try {
      await api(`/inventory/transfers/${confirm.row.id}/${confirm.action}`, { method: "PATCH", body: confirm.action === "reject" ? {} : undefined });
      toast(confirm.action === "approve" ? "Transfer approved." : confirm.action === "dispatch" ? "Transfer dispatched." : "Transfer cancelled.");
      setConfirm(null);
      transfers.reload();
    } catch (err) {
      setActionError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  const ownRequest = (r: TransferRow) => r.requestedById === me?.user.id;

  const columns: Column<TransferRow>[] = [
    { key: "route", header: "From → To", render: (r) => <span className="font-medium">{r.fromWarehouse.code} → {r.toWarehouse.code}</span> },
    { key: "status", header: "Status", render: (r) => <Badge tone={statusTone[r.status as keyof typeof statusTone] ?? "neutral"}>{label(r.status)}</Badge> },
    { key: "items", header: "Lines", render: (r) => r._count.items },
    { key: "createdAt", header: "Requested", render: (r) => formatDateTime(r.createdAt) },
    {
      key: "actions",
      header: "Actions",
      className: "text-right",
      render: (r) => (
        <div className="flex flex-wrap justify-end gap-2">
          {r.status === "PENDING_APPROVAL" && can("transfers.approve") && (
            ownRequest(r) ? (
              <span className="text-xs text-muted">Needs another approver</span>
            ) : (
              <Button size="sm" onClick={() => setConfirm({ row: r, action: "approve" })}>Approve</Button>
            )
          )}
          {(r.status === "PENDING_APPROVAL" || r.status === "APPROVED") && can("transfers.approve") && (
            <Button size="sm" variant="ghost" onClick={() => setConfirm({ row: r, action: "reject" })}>Cancel</Button>
          )}
          {r.status === "APPROVED" && can("inventory.manage") && (
            <Button size="sm" variant="secondary" onClick={() => setConfirm({ row: r, action: "dispatch" })}>Dispatch</Button>
          )}
          {(r.status === "DISPATCHED" || r.status === "PARTIALLY_RECEIVED") && can("inventory.manage") && (
            <Button size="sm" variant="secondary" onClick={() => void load(r).then((d) => d && setReceiving(d))}>Receive</Button>
          )}
          {(r.status === "DISPATCHED" || r.status === "PARTIALLY_RECEIVED") && can("transfers.approve") && (
            <Button size="sm" variant="ghost" onClick={() => void load(r).then((d) => d && setClosing(d))}>Close short</Button>
          )}
        </div>
      ),
    },
  ];

  const warehouseOptions = (warehouses.data ?? []).map((w) => ({ value: w.id, label: `${w.name} (${w.code})` }));

  return (
    <>
      <PageHeader
        title="Transfers"
        description="Move stock between warehouses. Someone other than the requester approves; stock keeps its original cost."
        actions={can("inventory.manage") ? <Button onClick={() => setCreating(true)}>Request transfer</Button> : undefined}
      />
      <Card>
        <DataTable
          caption="Stock transfers"
          columns={columns}
          rows={transfers.data}
          rowKey={(r) => r.id}
          loading={transfers.loading}
          error={transfers.error}
          onRetry={transfers.reload}
          emptyTitle="No transfers yet"
          emptyMessage="Request a transfer to move stock from one warehouse to another."
        />
      </Card>

      {creating && (
        <CreateTransferDialog
          warehouseOptions={warehouseOptions}
          onClose={() => setCreating(false)}
          onSaved={() => {
            setCreating(false);
            transfers.reload();
            toast("Transfer requested. Another manager must approve it.");
          }}
        />
      )}
      {receiving && (
        <ReceiveDialog
          transfer={receiving}
          onClose={() => setReceiving(null)}
          onSaved={() => {
            setReceiving(null);
            transfers.reload();
            toast("Receipt recorded.");
          }}
        />
      )}
      {closing && (
        <CloseShortDialog
          transfer={closing}
          onClose={() => setClosing(null)}
          onSaved={() => {
            setClosing(null);
            transfers.reload();
            toast("Transfer closed with a discrepancy.");
          }}
        />
      )}
      <ConfirmDialog
        open={confirm !== null}
        title={confirm?.action === "approve" ? "Approve transfer?" : confirm?.action === "dispatch" ? "Dispatch transfer?" : "Cancel transfer?"}
        message={
          confirm?.action === "dispatch"
            ? `Stock leaves ${confirm.row.fromWarehouse.name} now and is on the way to ${confirm.row.toWarehouse.name}.`
            : confirm?.action === "approve"
              ? "The transfer can then be dispatched."
              : "The transfer will be cancelled. No stock has moved yet."
        }
        confirmLabel={confirm?.action === "approve" ? "Approve" : confirm?.action === "dispatch" ? "Dispatch" : "Cancel transfer"}
        tone={confirm?.action === "reject" ? "danger" : "primary"}
        busy={busy}
        error={actionError}
        onConfirm={() => void runAction()}
        onCancel={() => {
          setConfirm(null);
          setActionError(null);
        }}
      />
    </>
  );
}

const emptyLine: { productId: string; quantity: string; unit: string; product: PickedProduct | null } = { productId: "", quantity: "", unit: "", product: null };

function CreateTransferDialog({
  warehouseOptions,
  onClose,
  onSaved,
}: {
  warehouseOptions: { value: string; label: string }[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const [fromWarehouseId, setFrom] = useState("");
  const [toWarehouseId, setTo] = useState("");
  const [items, setItems] = useState([emptyLine]);
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [fields, setFields] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const lines = items.filter((i) => i.productId && Number(i.quantity) > 0);
    if (!fromWarehouseId || !toWarehouseId) return setError("Choose both warehouses.");
    if (fromWarehouseId === toWarehouseId) return setError("Source and destination must be different.");
    if (lines.length === 0) return setError("Add at least one product with a quantity above 0.");
    setBusy(true);
    setError(null);
    try {
      await api("/inventory/transfers", {
        method: "POST",
        body: {
          fromWarehouseId,
          toWarehouseId,
          note: note || undefined,
          items: lines.map((l) => ({ productId: l.productId, quantityRequested: Number(l.quantity), unit: l.unit || undefined })),
        },
      });
      onSaved();
    } catch (err) {
      setError(errorText(err));
      setFields(err instanceof ApiError ? err.fields : {});
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open onClose={onClose} title="Request transfer">
      <form onSubmit={(e) => void submit(e)} className="flex flex-col gap-4" noValidate>
        {error && <Alert tone="danger">{error}</Alert>}
        <div className="grid gap-3 sm:grid-cols-2">
          <SelectField label="From warehouse" value={fromWarehouseId} onChange={(e) => setFrom(e.target.value)} placeholder="Select" options={warehouseOptions} required />
          <SelectField label="To warehouse" value={toWarehouseId} onChange={(e) => setTo(e.target.value)} placeholder="Select" options={warehouseOptions} error={fields.toWarehouseId} required />
        </div>
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1 text-sm font-medium">Products</legend>
          {items.map((item, i) => (
            <div key={i} className="flex flex-wrap items-end gap-2 rounded-lg border border-border p-3">
              <div className="min-w-0 flex-1">
                <ProductSelect
                  value={item.productId}
                  activeOnly={false}
                  onChange={(productId, product) => setItems((p) => p.map((x, j) => (j === i ? { ...x, productId, product, unit: "" } : x)))}
                />
              </div>
              <div className="w-28">
                <TextField
                  label="Quantity"
                  type="number"
                  min="0"
                  inputMode="decimal"
                  value={item.quantity}
                  onChange={(e) => setItems((p) => p.map((x, j) => (j === i ? { ...x, quantity: e.target.value } : x)))}
                />
              </div>
              <UnitSelect product={item.product} value={item.unit} onChange={(unit) => setItems((p) => p.map((x, j) => (j === i ? { ...x, unit } : x)))} />
              {items.length > 1 && (
                <Button variant="ghost" size="sm" aria-label={`Remove line ${i + 1}`} onClick={() => setItems((p) => p.filter((_, j) => j !== i))}>
                  ✕
                </Button>
              )}
              <div className="w-full"><BaseQuantity product={item.product} unit={item.unit} quantity={item.quantity} /></div>
            </div>
          ))}
          <Button variant="secondary" size="sm" onClick={() => setItems((p) => [...p, emptyLine])}>
            + Add product
          </Button>
        </fieldset>
        <TextField label="Note (optional)" value={note} onChange={(e) => setNote(e.target.value)} />
        <div className="flex justify-end gap-2 pt-2">
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button type="submit" loading={busy}>Request transfer</Button>
        </div>
      </form>
    </Dialog>
  );
}

function ReceiveDialog({ transfer, onClose, onSaved }: { transfer: TransferDetail; onClose: () => void; onSaved: () => void }) {
  const open = (i: TransferDetail["items"][number]) => Number(i.quantityDispatched) - Number(i.quantityReceived);
  const [qty, setQty] = useState<Record<string, string>>(Object.fromEntries(transfer.items.map((i) => [i.id, String(open(i))])));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const lines = transfer.items.filter((i) => Number(qty[i.id]) > 0).map((i) => ({ transferItemId: i.id, quantityReceived: Number(qty[i.id]) }));
    if (lines.length === 0) return setError("Enter how many units arrived.");
    setBusy(true);
    setError(null);
    try {
      await api(`/inventory/transfers/${transfer.id}/receive`, { method: "PATCH", body: { items: lines } });
      onSaved();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open onClose={onClose} title="Receive transfer" description={`At ${transfer.toWarehouse.name}. Enter what really arrived; you can receive the rest later.`}>
      <form onSubmit={(e) => void submit(e)} className="flex flex-col gap-4" noValidate>
        {error && <Alert tone="danger">{error}</Alert>}
        {transfer.items.map((i) => (
          <div key={i.id} className="flex flex-wrap items-end justify-between gap-2 rounded-lg border border-border p-3">
            <p className="min-w-0 text-sm">
              <span className="block font-medium">{i.product.name}</span>
              <span className="text-xs text-muted">
                Sent {n(i.quantityDispatched)} · received {n(i.quantityReceived)} · on the way {n(open(i))} {i.product.unitLabel}
              </span>
            </p>
            <div className="w-28">
              <TextField
                label="Arrived now"
                type="number"
                min="0"
                inputMode="decimal"
                value={qty[i.id] ?? ""}
                onChange={(e) => setQty((p) => ({ ...p, [i.id]: e.target.value }))}
              />
            </div>
          </div>
        ))}
        <div className="flex justify-end gap-2 pt-2">
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button type="submit" loading={busy}>Record receipt</Button>
        </div>
      </form>
    </Dialog>
  );
}

function CloseShortDialog({ transfer, onClose, onSaved }: { transfer: TransferDetail; onClose: () => void; onSaved: () => void }) {
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const missing = transfer.items.map((i) => ({ ...i, missing: Number(i.quantityDispatched) - Number(i.quantityReceived) })).filter((i) => i.missing > 0);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (note.trim().length < 3) return setError("Write what happened to the missing units.");
    setBusy(true);
    setError(null);
    try {
      await api(`/inventory/transfers/${transfer.id}/close-short`, { method: "PATCH", body: { note } });
      onSaved();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open onClose={onClose} title="Close transfer short" description="The missing units are recorded as a discrepancy and the transfer is closed.">
      <form onSubmit={(e) => void submit(e)} className="flex flex-col gap-4" noValidate>
        {error && <Alert tone="danger">{error}</Alert>}
        <ul className="divide-y divide-border rounded-lg border border-border text-sm">
          {missing.map((i) => (
            <li key={i.id} className="flex justify-between gap-2 p-3">
              <span>{i.product.name}</span>
              <span className="font-medium text-danger tabular-nums">{n(i.missing)} {i.product.unitLabel} missing</span>
            </li>
          ))}
        </ul>
        <TextField label="What happened?" value={note} onChange={(e) => setNote(e.target.value)} hint="For example: 10 bags torn in the truck." required data-autofocus />
        <div className="flex justify-end gap-2 pt-2">
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="danger" loading={busy}>Close short</Button>
        </div>
      </form>
    </Dialog>
  );
}
