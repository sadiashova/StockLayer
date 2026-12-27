"use client";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Badge, Card, PageHeader } from "@/components/ui/card";
import { DataTable, type Column } from "@/components/ui/data-table";
import { Dialog } from "@/components/ui/dialog";
import { TextField, SelectField } from "@/components/ui/form";
import { Alert } from "@/components/ui/alert";
import { useToast } from "@/components/ui/toast";
import { api, ApiError, errorText } from "@/lib/api";
import { useSession } from "@/lib/session";
import { useApi } from "@/lib/use-api";
import { formatDateTime } from "@/lib/format";

type ReturnRow = {
  id: string;
  returnNumber: string;
  status: string;
  salesOrder: { id: string; orderNumber: string; customerName: string } | null;
  _count: { items: number };
  createdAt: string;
};

type ReturnDetail = ReturnRow & {
  warehouseId: string | null;
  items: {
    id: string;
    quantityReturned: string;
    disposition: string;
    note: string | null;
    product: { id: string; sku: string; name: string; unitLabel: string };
  }[];
};

type WarehouseOption = { id: string; name: string; code: string };

const statusTone = {
  REQUESTED: "warning",
  INSPECTED: "info",
  RESTOCKED: "success",
  QUARANTINED: "danger",
  DISPOSED: "danger",
} as const;

export default function ReturnsPage() {
  const { can } = useSession();
  const toast = useToast();

  const returns = useApi<ReturnRow[]>("/inventory/returns");
  const warehouses = useApi<WarehouseOption[]>("/inventory/warehouses");

  const [creating, setCreating] = useState(false);
  const [inspecting, setInspecting] = useState<ReturnDetail | null>(null);

  const warehouseOptions = (warehouses.data ?? []).map((w) => ({
    value: w.id,
    label: `${w.name} (${w.code})`,
  }));

  async function openInspect(row: ReturnRow) {
    try {
      const detail = await api<ReturnDetail>(`/inventory/returns/${row.id}`);
      setInspecting(detail);
    } catch (err) {
      toast(err instanceof ApiError ? err.message : "Could not load return.", "danger");
    }
  }

  const columns: Column<ReturnRow>[] = [
    {
      key: "returnNumber",
      header: "Return #",
      render: (r) => <span className="font-mono text-xs font-medium">{r.returnNumber}</span>,
    },
    {
      key: "status",
      header: "Status",
      render: (r) => (
        <Badge tone={statusTone[r.status as keyof typeof statusTone] ?? "warning"}>
          {r.status}
        </Badge>
      ),
    },
    { key: "order", header: "Sales order", render: (r) => r.salesOrder?.orderNumber ?? "—" },
    { key: "items", header: "Items", render: (r) => r._count.items },
    { key: "createdAt", header: "Created", render: (r) => formatDateTime(r.createdAt) },
    {
      key: "actions",
      header: "Actions",
      className: "text-right",
      render: (r) =>
        r.status === "REQUESTED" && can("inventory.manage") ? (
          <Button size="sm" variant="secondary" onClick={() => void openInspect(r)}>
            Inspect
          </Button>
        ) : null,
    },
  ];

  return (
    <>
      <PageHeader
        title="Product Returns"
        description="Record goods sent back from a sales order, then inspect them: restock (at the cost they were sold for), damaged or quarantine."
        actions={
          can("sales.manage") ? (
            <Button onClick={() => setCreating(true)}>Create return</Button>
          ) : undefined
        }
      />
      <Card>
        <DataTable
          caption="Product returns"
          columns={columns}
          rows={returns.data}
          rowKey={(r) => r.id}
          loading={returns.loading}
          error={returns.error}
          onRetry={returns.reload}
          emptyTitle="No returns yet"
          emptyMessage="Returns will appear here when customers send products back."
        />
      </Card>

      {creating && (
        <CreateReturnDialog
          warehouseOptions={warehouseOptions}
          onClose={() => setCreating(false)}
          onSaved={() => {
            setCreating(false);
            returns.reload();
            toast("Return request created.");
          }}
        />
      )}

      {inspecting && (
        <InspectReturnDialog
          ret={inspecting}
          onClose={() => setInspecting(null)}
          onSaved={() => {
            setInspecting(null);
            returns.reload();
            toast("Inspection recorded.");
          }}
        />
      )}
    </>
  );
}

type SoldOrder = {
  id: string;
  orderNumber: string;
  customerName: string;
  status: string;
  warehouse: { id: string; name: string };
  items: {
    id: string;
    quantityDispatched: string;
    unitPrice: string;
    product: { id: string; sku: string; name: string; unitLabel: string };
  }[];
};

/**
 * A return always starts from a sales order: pick the order, then enter how many
 * units of each dispatched line came back (the API refuses more than was sent).
 */
function CreateReturnDialog({
  warehouseOptions,
  onClose,
  onSaved,
}: {
  warehouseOptions: { value: string; label: string }[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const fulfilled = useApi<{ id: string; orderNumber: string; customerName: string }[]>("/inventory/sales", { status: "FULFILLED" });
  const partial = useApi<{ id: string; orderNumber: string; customerName: string }[]>("/inventory/sales", { status: "PARTIALLY_FULFILLED" });
  const orderOptions = [...(fulfilled.data ?? []), ...(partial.data ?? [])].map((o) => ({
    value: o.id,
    label: `${o.orderNumber}${o.customerName ? ` — ${o.customerName}` : ""}`,
  }));

  const [order, setOrder] = useState<SoldOrder | null>(null);
  const [warehouseId, setWarehouseId] = useState("");
  const [qty, setQty] = useState<Record<string, string>>({});
  const [itemNotes, setItemNotes] = useState<Record<string, string>>({});
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function pickOrder(id: string) {
    setOrder(null);
    setQty({});
    if (!id) return;
    try {
      setOrder(await api<SoldOrder>(`/inventory/sales/${id}`));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not load the order.");
    }
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!order) { setError("Choose the sales order the goods came from."); return; }
    const lines = order.items.filter((i) => parseFloat(qty[i.id] ?? "") > 0);
    if (!lines.length) { setError("Enter a returned quantity for at least one line."); return; }
    setBusy(true); setError(null);
    try {
      await api("/inventory/returns", {
        method: "POST",
        body: {
          salesOrderId: order.id,
          warehouseId: warehouseId || undefined,
          note: note || undefined,
          items: lines.map((i) => ({
            salesOrderItemId: i.id,
            quantityReturned: parseFloat(qty[i.id]!),
            note: itemNotes[i.id] || undefined,
          })),
        },
      });
      onSaved();
    } catch (err) {
      setError(errorText(err));
    } finally { setBusy(false); }
  }

  return (
    <Dialog open onClose={onClose} title="Create return">
      <form onSubmit={(e) => void submit(e)} className="flex flex-col gap-4" noValidate>
        {error && <Alert tone="danger">{error}</Alert>}
        <SelectField
          label="Sales order"
          value={order?.id ?? ""}
          onChange={(e) => void pickOrder(e.target.value)}
          placeholder={fulfilled.loading ? "Loading…" : orderOptions.length ? "Select the order" : "No dispatched orders yet"}
          options={orderOptions}
          required
        />
        {order && (
          <>
            <SelectField
              label="Return to warehouse"
              value={warehouseId}
              onChange={(e) => setWarehouseId(e.target.value)}
              placeholder={`Same as the sale (${order.warehouse.name})`}
              options={warehouseOptions}
            />
            <div className="flex flex-col gap-2">
              <p className="text-sm font-medium">Returned items</p>
              {order.items.filter((i) => Number(i.quantityDispatched) > 0).map((i) => (
                <div key={i.id} className="flex flex-col gap-2 rounded-lg border border-border p-3">
                  <p className="text-sm">
                    <span className="font-medium">{i.product.name}</span>{" "}
                    <span className="text-xs text-muted">dispatched {Number(i.quantityDispatched).toLocaleString()} {i.product.unitLabel}</span>
                  </p>
                  <div className="grid gap-2 sm:grid-cols-[8rem_1fr]">
                    <TextField
                      label="Qty returned"
                      type="number"
                      min="0"
                      inputMode="decimal"
                      value={qty[i.id] ?? ""}
                      onChange={(e) => setQty((p) => ({ ...p, [i.id]: e.target.value }))}
                    />
                    <TextField
                      label="Reason"
                      value={itemNotes[i.id] ?? ""}
                      onChange={(e) => setItemNotes((p) => ({ ...p, [i.id]: e.target.value }))}
                    />
                  </div>
                </div>
              ))}
            </div>
            <TextField label="Overall note" value={note} onChange={(e) => setNote(e.target.value)} />
          </>
        )}
        <div className="flex justify-end gap-2 pt-2">
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button type="submit" loading={busy}>Create return</Button>
        </div>
      </form>
    </Dialog>
  );
}

function InspectReturnDialog({
  ret,
  onClose,
  onSaved,
}: {
  ret: ReturnDetail;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [dispositions, setDispositions] = useState<Record<string, string>>(
    Object.fromEntries(ret.items.map((i) => [i.id, "AVAILABLE"])),
  );
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setError(null);
    try {
      await api(`/inventory/returns/${ret.id}/inspect`, {
        method: "PATCH",
        body: {
          items: ret.items.map((item) => ({
            returnItemId: item.id,
            disposition: dispositions[item.id] ?? "AVAILABLE",
          })),
        },
      });
      onSaved();
    } catch (err) {
      setError(errorText(err));
    } finally { setBusy(false); }
  }

  return (
    <Dialog open onClose={onClose} title={`Inspect return ${ret.returnNumber}`} description="Decide what to do with each returned item.">
      <form onSubmit={(e) => void submit(e)} className="flex flex-col gap-4">
        {error && <Alert tone="danger">{error}</Alert>}
        {ret.items.map((item) => (
          <div key={item.id} className="rounded-lg border border-border p-3 flex flex-col gap-2">
            <p className="font-medium text-sm">
              {item.product.name}{" "}
              <span className="text-xs text-muted font-mono">{item.product.sku}</span>
            </p>
            <p className="text-xs text-muted">
              Returned: {Number(item.quantityReturned).toLocaleString()} {item.product.unitLabel}
              {item.note ? ` · Note: ${item.note}` : ""}
            </p>
            <SelectField
              label="Disposition"
              value={dispositions[item.id] ?? "AVAILABLE"}
              onChange={(e) =>
                setDispositions((prev) => ({ ...prev, [item.id]: e.target.value }))
              }
              options={[
                { value: "AVAILABLE", label: "Restock — back to available" },
                { value: "DAMAGED", label: "Damaged — record as damaged stock" },
                { value: "QUARANTINED", label: "Quarantine — hold for review" },
              ]}
            />
          </div>
        ))}
        <div className="flex justify-end gap-2 pt-2">
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button type="submit" loading={busy}>Save inspection</Button>
        </div>
      </form>
    </Dialog>
  );
}
