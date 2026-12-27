"use client";
import { Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";
import { calculateOrderTotals, type OrderTaxResponse, type OrderTotals } from "@stocklayer/shared";
import { OrderTotalsSummary, TotalCell } from "@/components/order-totals";
import { BaseQuantity, baseQuantity, ProductSelect, UnitSelect, type PickedProduct } from "@/components/product-select";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Badge, Card, PageHeader } from "@/components/ui/card";
import { DataTable, type Column } from "@/components/ui/data-table";
import { ConfirmDialog, Dialog } from "@/components/ui/dialog";
import { SelectField, TextField } from "@/components/ui/form";
import { useToast } from "@/components/ui/toast";
import { api, ApiError, errorText } from "@/lib/api";
import { formatBdt, formatDate, formatDateTime } from "@/lib/format";
import { useSession } from "@/lib/session";
import { useApi } from "@/lib/use-api";

/**
 * Purchase orders (Member 3, integration): draft -> issue -> receive goods
 * (partial or full). Each receipt adds stock, a FIFO cost layer and updates the
 * average cost in one step on the server.
 */
type PoRow = {
  id: string;
  poNumber: string;
  status: string;
  expectedAt: string | null;
  createdAt: string;
  supplier: { id: string; name: string };
  warehouse: { id: string; name: string };
  items: { orderedQty: string; receivedQty: string; unitCost: string }[];
} & OrderTotals;

type PoDetail = Omit<PoRow, "items"> & {
  note: string | null;
  items: {
    id: string;
    orderedQty: string;
    receivedQty: string;
    unitCost: string;
    product: { id: string; sku: string; name: string; unitLabel: string; units: PickedProduct["units"]; hasExpiry: boolean; hasBatch: boolean };
  }[];
  grns: { id: string; grnNumber: string; receivedAt: string; costLayers: { productId: string; receivedQty: string; unitCost: string }[] }[];
};

const statusTone = { DRAFT: "neutral", ISSUED: "info", PARTIAL: "warning", COMPLETED: "success", CANCELLED: "danger" } as const;
const statusOptions = ["DRAFT", "ISSUED", "PARTIAL", "COMPLETED", "CANCELLED"].map((s) => ({ value: s, label: s.charAt(0) + s.slice(1).toLowerCase() }));
const n = (v: string | number) => Number(v).toLocaleString("en-US", { maximumFractionDigits: 2 });

function PurchaseOrdersContent() {
  const { can } = useSession();
  const toast = useToast();
  const params = useSearchParams();
  const [status, setStatus] = useState("");
  const orders = useApi<PoRow[]>("/procurement/purchase-orders", { status: status || undefined });
  // Opened from a reorder suggestion (?productId=&qty=): start a new PO with that product and quantity.
  const [creating, setCreating] = useState<{ productId: string; qty: string } | null>(() => {
    const productId = params.get("productId");
    return productId && can("procurement.manage") ? { productId, qty: params.get("qty") ?? "", warehouseId: params.get("warehouseId") ?? "" } : null;
  });
  const [receiving, setReceiving] = useState<PoDetail | null>(null);
  const [viewing, setViewing] = useState<PoDetail | null>(null);
  const [confirm, setConfirm] = useState<{ row: PoRow; action: "issue" | "cancel" } | null>(null);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  async function load(id: string) {
    try {
      return await api<PoDetail>(`/procurement/purchase-orders/${id}`);
    } catch (err) {
      toast(err instanceof ApiError ? err.message : "Could not load the purchase order.", "danger");
      return null;
    }
  }

  async function runAction() {
    if (!confirm) return;
    setBusy(true);
    setActionError(null);
    try {
      await api(`/procurement/purchase-orders/${confirm.row.id}/${confirm.action}`, { method: "PATCH" });
      toast(confirm.action === "issue" ? `${confirm.row.poNumber} issued to the supplier.` : `${confirm.row.poNumber} cancelled.`);
      setConfirm(null);
      orders.reload();
    } catch (err) {
      setActionError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  const columns: Column<PoRow>[] = [
    { key: "poNumber", header: "PO #", render: (r) => <span className="font-mono text-xs font-medium">{r.poNumber}</span> },
    { key: "supplier", header: "Supplier", render: (r) => r.supplier.name },
    { key: "warehouse", header: "Deliver to", render: (r) => r.warehouse.name },
    { key: "status", header: "Status", render: (r) => <Badge tone={statusTone[r.status as keyof typeof statusTone] ?? "neutral"}>{r.status}</Badge> },
    {
      key: "received",
      header: "Received",
      render: (r) => {
        const ordered = r.items.reduce((s, i) => s + Number(i.orderedQty), 0);
        const received = r.items.reduce((s, i) => s + Number(i.receivedQty), 0);
        return <span className="tabular-nums">{n(received)} / {n(ordered)}</span>;
      },
    },
    { key: "total", header: "Total", render: (r) => <TotalCell totals={r} /> },
    { key: "createdAt", header: "Created", render: (r) => formatDate(r.createdAt) },
    {
      key: "actions",
      header: "Actions",
      className: "text-right",
      render: (r) => (
        <div className="flex flex-wrap justify-end gap-2">
          <Button size="sm" variant="ghost" onClick={() => void load(r.id).then((d) => d && setViewing(d))}>View</Button>
          {can("procurement.manage") && r.status === "DRAFT" && <Button size="sm" onClick={() => setConfirm({ row: r, action: "issue" })}>Issue</Button>}
          {can("procurement.manage") && (r.status === "ISSUED" || r.status === "PARTIAL") && (
            <Button size="sm" variant="secondary" onClick={() => void load(r.id).then((d) => d && setReceiving(d))}>Receive goods</Button>
          )}
          {can("procurement.manage") && (r.status === "DRAFT" || r.status === "ISSUED") && (
            <Button size="sm" variant="ghost" onClick={() => setConfirm({ row: r, action: "cancel" })}>Cancel</Button>
          )}
        </div>
      ),
    },
  ];

  return (
    <>
      <PageHeader
        title="Purchase orders"
        description="Order from suppliers and receive goods. Received goods go straight into stock with their cost."
        actions={can("procurement.manage") ? <Button onClick={() => setCreating({ productId: "", qty: "" })}>New purchase order</Button> : undefined}
      />
      <Card>
        <DataTable
          caption="Purchase orders"
          columns={columns}
          rows={orders.data}
          rowKey={(r) => r.id}
          loading={orders.loading}
          error={orders.error}
          onRetry={orders.reload}
          toolbar={
            <div className="w-48">
              <SelectField label="Status" value={status} onChange={(e) => setStatus(e.target.value)} placeholder="All" options={statusOptions} />
            </div>
          }
          emptyTitle={status ? "No purchase orders with this status" : "No purchase orders yet"}
          emptyMessage="Create a purchase order to buy stock from a supplier."
        />
      </Card>

      {creating && (
        <CreatePoDialog
          initial={creating}
          onClose={() => setCreating(null)}
          onSaved={(po) => {
            setCreating(null);
            orders.reload();
            toast(`${po.poNumber} saved as a draft. Issue it when it is ready.`);
          }}
        />
      )}
      {receiving && (
        <ReceiveDialog
          po={receiving}
          onClose={() => setReceiving(null)}
          onSaved={(msg) => {
            setReceiving(null);
            orders.reload();
            toast(msg);
          }}
        />
      )}
      {viewing && <ViewDialog po={viewing} onClose={() => setViewing(null)} />}
      <ConfirmDialog
        open={confirm !== null}
        title={confirm?.action === "issue" ? `Issue ${confirm.row.poNumber}?` : `Cancel ${confirm?.row.poNumber ?? ""}?`}
        message={confirm?.action === "issue" ? "The order is sent to the supplier and goods can then be received against it." : "The purchase order will be cancelled. This cannot be undone."}
        confirmLabel={confirm?.action === "issue" ? "Issue" : "Cancel order"}
        tone={confirm?.action === "cancel" ? "danger" : "primary"}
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

type PoLine = { productId: string; qty: string; unit: string; unitCost: string; product: PickedProduct | null };
const emptyLine: PoLine = { productId: "", qty: "", unit: "", unitCost: "", product: null };

function CreatePoDialog({
  initial,
  onClose,
  onSaved,
}: {
  initial: { productId: string; qty: string; warehouseId?: string };
  onClose: () => void;
  onSaved: (po: PoDetail) => void;
}) {
  const suppliers = useApi<{ items: { id: string; name: string; isActive: boolean }[] }>("/procurement/suppliers");
  const warehouses = useApi<{ id: string; name: string; code: string }[]>("/inventory/warehouses");
  const [supplierId, setSupplierId] = useState("");
  const [warehouseId, setWarehouseId] = useState(initial.warehouseId ?? "");
  const [expectedAt, setExpectedAt] = useState("");
  const [note, setNote] = useState("");
  const [items, setItems] = useState<PoLine[]>([{ ...emptyLine, productId: initial.productId, qty: initial.qty }]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const tax = useApi<OrderTaxResponse>("/organization/order-tax");
  const totals = calculateOrderTotals(
    items.map((l) => ({ quantity: baseQuantity(l.product, l.unit, l.qty), unitPrice: Number(l.unitCost) || 0 })),
    tax.data?.taxRatePercent ?? 0,
  );

  const set = (i: number, patch: Partial<(typeof items)[number]>) => setItems((p) => p.map((x, j) => (j === i ? { ...x, ...patch } : x)));

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const lines = items.filter((l) => l.productId && Number(l.qty) > 0 && l.unitCost !== "" && Number(l.unitCost) >= 0);
    if (!supplierId || !warehouseId) return setError("Choose a supplier and the warehouse to deliver to.");
    if (lines.length === 0) return setError("Add at least one product with a quantity and a unit cost.");
    setBusy(true);
    setError(null);
    try {
      const po = await api<PoDetail>("/procurement/purchase-orders", {
        method: "POST",
        body: {
          supplierId,
          warehouseId,
          expectedAt: expectedAt || undefined,
          note: note || undefined,
          items: lines.map((l) => ({ productId: l.productId, orderedQty: Number(l.qty), unit: l.unit || undefined, unitCost: Number(l.unitCost) })),
        },
      });
      onSaved(po);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open onClose={onClose} title="New purchase order">
      <form onSubmit={(e) => void submit(e)} className="flex flex-col gap-4" noValidate>
        {suppliers.data && suppliers.data.items.length === 0 && (
          <Alert tone="info">No suppliers yet. Add one on the Suppliers tab first.</Alert>
        )}
        <div className="grid gap-3 sm:grid-cols-2">
          <SelectField
            label="Supplier"
            value={supplierId}
            onChange={(e) => setSupplierId(e.target.value)}
            placeholder="Select supplier"
            options={(suppliers.data?.items ?? []).filter((s) => s.isActive).map((s) => ({ value: s.id, label: s.name }))}
            required
          />
          <SelectField
            label="Deliver to"
            value={warehouseId}
            onChange={(e) => setWarehouseId(e.target.value)}
            placeholder="Select warehouse"
            options={(warehouses.data ?? []).map((w) => ({ value: w.id, label: `${w.name} (${w.code})` }))}
            required
          />
        </div>
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1 text-sm font-medium">Products</legend>
          {items.map((item, i) => (
            <div key={i} className="flex flex-col gap-2 rounded-lg border border-border p-3">
              <ProductSelect
                value={item.productId}
                onChange={(productId, product) => {
                  const avg = Number(product?.avgCostPerUnit ?? 0);
                  set(i, { productId, product, unit: "", unitCost: item.unitCost || (avg > 0 ? String(avg) : "") });
                }}
              />
              <div className="flex flex-wrap items-end gap-2">
                <div className="w-28"><TextField label="Quantity" type="number" min="0" step="any" inputMode="decimal" value={item.qty} onChange={(e) => set(i, { qty: e.target.value })} /></div>
                <UnitSelect product={item.product} value={item.unit} onChange={(unit) => set(i, { unit })} />
                <div className="w-36"><TextField label={item.unit ? `Unit cost (৳ / ${item.product?.unitLabel})` : "Unit cost (৳)"} type="number" min="0" step="any" inputMode="decimal" value={item.unitCost} onChange={(e) => set(i, { unitCost: e.target.value })} /></div>
                {items.length > 1 && (
                  <Button variant="ghost" size="sm" aria-label={`Remove line ${i + 1}`} onClick={() => setItems((p) => p.filter((_, j) => j !== i))}>✕</Button>
                )}
              </div>
              <BaseQuantity product={item.product} unit={item.unit} quantity={item.qty} />
            </div>
          ))}
          <Button variant="secondary" size="sm" onClick={() => setItems((p) => [...p, emptyLine])}>+ Add product</Button>
        </fieldset>
        {tax.error ? <Alert tone="warning">The tax rate could not be loaded. The saved order will still have the right tax.</Alert> : tax.data && <OrderTotalsSummary totals={totals} />}
        <p className="text-xs text-muted">Costs are without tax.</p>
        <div className="grid gap-3 sm:grid-cols-2">
          <TextField label="Expected delivery (optional)" type="date" value={expectedAt} onChange={(e) => setExpectedAt(e.target.value)} />
          <TextField label="Note (optional)" value={note} onChange={(e) => setNote(e.target.value)} />
        </div>
        {/* Next to the button: at the top of a long form the message would be out of view. */}
        {error && <Alert tone="danger">{error}</Alert>}
        <div className="flex justify-end gap-2 pt-2">
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button type="submit" loading={busy}>Save draft</Button>
        </div>
      </form>
    </Dialog>
  );
}

function ReceiveDialog({ po, onClose, onSaved }: { po: PoDetail; onClose: () => void; onSaved: (message: string) => void }) {
  const open = po.items.filter((i) => Number(i.orderedQty) > Number(i.receivedQty));
  const [lines, setLines] = useState(
    Object.fromEntries(open.map((i) => [i.id, { qty: String(Number(i.orderedQty) - Number(i.receivedQty)), unit: "", unitCost: "", batch: "", expiresAt: "" }])),
  );
  const [grnNumber, setGrnNumber] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [fields, setFields] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const set = (id: string, patch: Partial<(typeof lines)[string]>) => setLines((p) => ({ ...p, [id]: { ...p[id]!, ...patch } }));

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const chosen = open.filter((i) => Number(lines[i.id]?.qty) > 0);
    if (chosen.length === 0) return setError("Enter how many units arrived for at least one product.");
    setBusy(true);
    setError(null);
    try {
      const res = await api<{ grnNumber: string; updatedPoStatus: string }>(`/procurement/purchase-orders/${po.id}/grn`, {
        method: "POST",
        body: {
          grnNumber: grnNumber || undefined,
          lines: chosen.map((i) => {
            const l = lines[i.id]!;
            return {
              productId: i.product.id,
              receiveNowQty: Number(l.qty),
              unit: l.unit || undefined,
              unitCost: l.unitCost === "" ? undefined : Number(l.unitCost),
              batchNumber: l.batch || undefined,
              expiresAt: l.expiresAt || undefined,
            };
          }),
        },
      });
      onSaved(`${res.grnNumber} recorded. ${po.poNumber} is now ${res.updatedPoStatus.toLowerCase()}.`);
    } catch (err) {
      setError(errorText(err));
      setFields(err instanceof ApiError ? err.fields : {});
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open onClose={onClose} title={`Receive goods for ${po.poNumber}`} description={`Into ${po.warehouse.name}. Enter only what really arrived; the rest stays open.`}>
      <form onSubmit={(e) => void submit(e)} className="flex flex-col gap-4" noValidate>
        {error && <Alert tone="danger">{error}</Alert>}
        <TextField label="Goods receipt number (optional)" value={grnNumber} onChange={(e) => setGrnNumber(e.target.value)} hint="Leave empty to get the next number automatically." error={fields.grnNumber} />
        {open.map((i) => {
          const l = lines[i.id]!;
          const needsBatch = i.product.hasBatch || i.product.hasExpiry;
          return (
            <div key={i.id} className="flex flex-col gap-2 rounded-lg border border-border p-3">
              <p className="text-sm">
                <span className="font-medium">{i.product.name}</span>{" "}
                <span className="text-xs text-muted">
                  ordered {n(i.orderedQty)} · received {n(i.receivedQty)} · at {formatBdt(Number(i.unitCost))} each
                </span>
              </p>
              <div className="grid gap-2 sm:grid-cols-2">
                <TextField label="Arrived now" type="number" min="0" inputMode="decimal" value={l.qty} onChange={(e) => set(i.id, { qty: e.target.value })} />
                <TextField label="Actual unit cost (optional)" type="number" min="0" inputMode="decimal" value={l.unitCost} onChange={(e) => set(i.id, { unitCost: e.target.value })} hint={`Per ${i.product.unitLabel}, only if the invoice price differs.`} />
                <UnitSelect product={i.product} value={l.unit} onChange={(unit) => set(i.id, { unit, qty: "" })} />
                <BaseQuantity product={i.product} unit={l.unit} quantity={l.qty} />
              </div>
              {needsBatch && (
                <div className="grid gap-2 sm:grid-cols-2">
                  <TextField label="Batch number" value={l.batch} onChange={(e) => set(i.id, { batch: e.target.value })} required />
                  <TextField label={i.product.hasExpiry ? "Expiry date" : "Expiry date (optional)"} type="date" value={l.expiresAt} onChange={(e) => set(i.id, { expiresAt: e.target.value })} required={i.product.hasExpiry} />
                </div>
              )}
            </div>
          );
        })}
        <div className="flex justify-end gap-2 pt-2">
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button type="submit" loading={busy}>Record receipt</Button>
        </div>
      </form>
    </Dialog>
  );
}

function ViewDialog({ po, onClose }: { po: PoDetail; onClose: () => void }) {
  return (
    <Dialog open onClose={onClose} title={po.poNumber} description={`${po.supplier.name} → ${po.warehouse.name}${po.expectedAt ? ` · expected ${formatDate(po.expectedAt)}` : ""}`}>
      <div className="flex flex-col gap-4 text-sm">
        <table className="w-full">
          <caption className="sr-only">Lines of {po.poNumber}</caption>
          <thead>
            <tr className="text-left text-xs text-muted">
              <th scope="col" className="py-1">Product</th>
              <th scope="col" className="py-1 text-right">Ordered</th>
              <th scope="col" className="py-1 text-right">Received</th>
              <th scope="col" className="py-1 text-right">Unit cost</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {po.items.map((i) => (
              <tr key={i.id}>
                <td className="py-1.5">{i.product.name}</td>
                <td className="py-1.5 text-right tabular-nums">{n(i.orderedQty)}</td>
                <td className="py-1.5 text-right tabular-nums">{n(i.receivedQty)}</td>
                <td className="py-1.5 text-right tabular-nums">{formatBdt(Number(i.unitCost))}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <OrderTotalsSummary totals={po} />
        <div>
          <p className="mb-1 font-medium">Goods receipts</p>
          {po.grns.length === 0 ? (
            <p className="text-muted">Nothing received yet.</p>
          ) : (
            <ul className="divide-y divide-border">
              {po.grns.map((g) => (
                <li key={g.id} className="flex justify-between gap-2 py-1.5">
                  <span className="font-mono text-xs">{g.grnNumber}</span>
                  <span className="text-muted">{n(g.costLayers.reduce((s, l) => s + Number(l.receivedQty), 0))} units · {formatDateTime(g.receivedAt)}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="flex justify-end">
          <Button variant="secondary" onClick={onClose}>Close</Button>
        </div>
      </div>
    </Dialog>
  );
}

export default function PurchaseOrdersPage() {
  return (
    <Suspense>
      <PurchaseOrdersContent />
    </Suspense>
  );
}
