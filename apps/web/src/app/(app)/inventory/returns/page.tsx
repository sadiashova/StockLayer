"use client";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Badge, Card, PageHeader } from "@/components/ui/card";
import { DataTable, type Column } from "@/components/ui/data-table";
import { Dialog } from "@/components/ui/dialog";
import { TextField, SelectField } from "@/components/ui/form";
import { Alert } from "@/components/ui/alert";
import { useToast } from "@/components/ui/toast";
import { api, ApiError } from "@/lib/api";
import { useSession } from "@/lib/session";
import { useApi } from "@/lib/use-api";
import { formatDateTime } from "@/lib/format";

type ReturnRow = {
  id: string;
  returnNumber: string;
  status: string;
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
type ProductOption = { id: string; sku: string; name: string };

const statusTone = {
  REQUESTED: "warning",
  INSPECTED: "info",
  RESTOCKED: "success",
  QUARANTINED: "danger",
  DISPOSED: "danger",
} as const;

type ReturnItem = { productId: string; quantityReturned: string; note: string };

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
        description="Record and inspect returned products."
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

function CreateReturnDialog({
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
  const [salesOrderId, setSalesOrderId] = useState("");
  const [items, setItems] = useState<ReturnItem[]>([{ productId: "", quantityReturned: "", note: "" }]);
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  function updateItem(i: number, field: keyof ReturnItem, value: string) {
    setItems((prev) => prev.map((item, idx) => (idx === i ? { ...item, [field]: value } : item)));
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!warehouseId) { setError("Warehouse is required."); return; }
    const validItems = items.filter((it) => it.productId && parseFloat(it.quantityReturned) > 0);
    if (!validItems.length) { setError("Add at least one item with a positive quantity."); return; }
    setBusy(true); setError(null);
    try {
      await api("/inventory/returns", {
        method: "POST",
        body: {
          warehouseId,
          salesOrderId: salesOrderId || undefined,
          note: note || undefined,
          items: validItems.map((it) => ({
            productId: it.productId,
            quantityReturned: parseFloat(it.quantityReturned),
            note: it.note || undefined,
          })),
        },
      });
      onSaved();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Something went wrong.");
    } finally { setBusy(false); }
  }

  return (
    <Dialog open onClose={onClose} title="Create return">
      <form onSubmit={(e) => void submit(e)} className="flex flex-col gap-4">
        {error && <Alert tone="danger">{error}</Alert>}
        <SelectField
          label="Return to warehouse"
          value={warehouseId}
          onChange={(e) => setWarehouseId(e.target.value)}
          placeholder="Select warehouse"
          options={warehouseOptions}
          required
        />
        <TextField
          label="Sales order ID (optional)"
          value={salesOrderId}
          onChange={(e) => setSalesOrderId(e.target.value)}
          hint="Link to the original sales order if known"
          data-autofocus
        />
        <div className="flex flex-col gap-2">
          <p className="text-sm font-medium">Returned items</p>
          {items.map((item, i) => (
            <div key={i} className="rounded-lg border border-border p-3 flex flex-col gap-2">
              <div className="flex gap-2 items-end">
                <div className="flex-1">
                  <SelectField
                    label="Product"
                    value={item.productId}
                    onChange={(e) => updateItem(i, "productId", e.target.value)}
                    placeholder="Select product"
                    options={productOptions}
                  />
                </div>
                <div className="w-28">
                  <TextField
                    label="Qty"
                    type="number"
                    value={item.quantityReturned}
                    onChange={(e) => updateItem(i, "quantityReturned", e.target.value)}
                  />
                </div>
                {items.length > 1 && (
                  <Button
                    variant="ghost"
                    size="sm"
                    type="button"
                    onClick={() => setItems((prev) => prev.filter((_, idx) => idx !== i))}
                  >
                    ✕
                  </Button>
                )}
              </div>
              <TextField
                label="Item note"
                value={item.note}
                onChange={(e) => updateItem(i, "note", e.target.value)}
                hint="Reason for return"
              />
            </div>
          ))}
          <Button
            variant="secondary"
            size="sm"
            type="button"
            onClick={() => setItems((prev) => [...prev, { productId: "", quantityReturned: "", note: "" }])}
          >
            + Add item
          </Button>
        </div>
        <TextField label="Overall note" value={note} onChange={(e) => setNote(e.target.value)} />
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
      setError(err instanceof ApiError ? err.message : "Something went wrong.");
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
