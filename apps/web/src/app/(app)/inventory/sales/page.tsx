"use client";
import { useState } from "react";
import { calculateOrderTotals, type OrderTaxResponse, type OrderTotals } from "@stocklayer/shared";
import { OrderTotalsSummary, TotalCell } from "@/components/order-totals";
import { Button } from "@/components/ui/button";
import { Badge, Card, PageHeader } from "@/components/ui/card";
import { DataTable, type Column } from "@/components/ui/data-table";
import { ConfirmDialog, Dialog } from "@/components/ui/dialog";
import { CheckboxField, TextField, SelectField } from "@/components/ui/form";
import { BaseQuantity, baseQuantity, ProductSelect, UnitSelect, type PickedProduct } from "@/components/product-select";
import { Alert } from "@/components/ui/alert";
import { useToast } from "@/components/ui/toast";
import { api, ApiError, errorText } from "@/lib/api";
import { useSession } from "@/lib/session";
import { useApi } from "@/lib/use-api";
import { formatDateTime } from "@/lib/format";

type SalesOrderRow = {
  id: string;
  orderNumber: string;
  customerName: string;
  status: string;
  warehouse: { id: string; name: string };
  _count: { items: number };
  createdAt: string;
} & OrderTotals;

type SalesOrderDetail = SalesOrderRow & {
  items: {
    id: string;
    quantityOrdered: string;
    quantityReserved: string;
    quantityDispatched: string;
    quantityBackordered: string;
    unitPrice: string;
    status: string;
    product: { id: string; sku: string; name: string; unitLabel: string };
  }[];
};

type WarehouseOption = { id: string; name: string; code: string };

const statusTone = {
  DRAFT: "warning",
  CONFIRMED: "info",
  PARTIALLY_FULFILLED: "warning",
  FULFILLED: "success",
  CANCELLED: "danger",
} as const;

type OrderItem = { productId: string; quantityOrdered: string; unitPrice: string; unit: string; product: PickedProduct | null };

export default function SalesPage() {
  const { can } = useSession();
  const toast = useToast();

  const orders = useApi<SalesOrderRow[]>("/inventory/sales");
  const warehouses = useApi<WarehouseOption[]>("/inventory/warehouses");

  const [creating, setCreating] = useState(false);
  const [fulfilling, setFulfilling] = useState<SalesOrderDetail | null>(null);
  const [cancelling, setCancelling] = useState<SalesOrderRow | null>(null);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const warehouseOptions = (warehouses.data ?? []).map((w) => ({
    value: w.id,
    label: `${w.name} (${w.code})`,
  }));

  async function cancelOrder() {
    if (!cancelling) return;
    setBusy(true); setActionError(null);
    try {
      await api(`/inventory/sales/${cancelling.id}/cancel`, { method: "PATCH" });
      toast(`Order ${cancelling.orderNumber} cancelled.`);
      setCancelling(null);
      orders.reload();
    } catch (err) {
      setActionError(errorText(err));
    } finally { setBusy(false); }
  }

  async function openFulfill(row: SalesOrderRow) {
    try {
      const detail = await api<SalesOrderDetail>(`/inventory/sales/${row.id}`);
      setFulfilling(detail);
    } catch (err) {
      toast(err instanceof ApiError ? err.message : "Could not load order.", "danger");
    }
  }

  const columns: Column<SalesOrderRow>[] = [
    {
      key: "orderNumber",
      header: "Order #",
      render: (o) => <span className="font-mono text-xs font-medium">{o.orderNumber}</span>,
    },
    {
      key: "customer",
      header: "Customer",
      render: (o) => o.customerName || "—",
    },
    {
      key: "warehouse",
      header: "Warehouse",
      render: (o) => o.warehouse.name,
    },
    {
      key: "status",
      header: "Status",
      render: (o) => (
        <Badge tone={statusTone[o.status as keyof typeof statusTone] ?? "warning"}>
          {o.status.replace(/_/g, " ")}
        </Badge>
      ),
    },
    { key: "items", header: "Items", render: (o) => o._count.items },
    { key: "total", header: "Total", render: (o) => <TotalCell totals={o} /> },
    { key: "createdAt", header: "Created", render: (o) => formatDateTime(o.createdAt) },
    {
      key: "actions",
      header: "Actions",
      className: "text-right",
      render: (o) => (
        <div className="flex flex-wrap justify-end gap-2">
          {(o.status === "CONFIRMED" || o.status === "PARTIALLY_FULFILLED") && can("sales.manage") && (
            <Button size="sm" variant="secondary" onClick={() => void openFulfill(o)}>
              Fulfill
            </Button>
          )}
          {(o.status === "CONFIRMED" || o.status === "DRAFT" || o.status === "PARTIALLY_FULFILLED") && can("sales.manage") && (
            <Button size="sm" variant="ghost" onClick={() => setCancelling(o)}>
              Cancel
            </Button>
          )}
        </div>
      ),
    },
  ];

  return (
    <>
      <PageHeader
        title="Sales Orders"
        description="Create orders (stock is reserved at once; short stock is refused unless you allow a backorder) and dispatch them."
        actions={
          can("sales.manage") ? (
            <Button onClick={() => setCreating(true)}>New order</Button>
          ) : undefined
        }
      />
      <Card>
        <DataTable
          caption="Sales orders"
          columns={columns}
          rows={orders.data}
          rowKey={(o) => o.id}
          loading={orders.loading}
          error={orders.error}
          onRetry={orders.reload}
          emptyTitle="No sales orders yet"
          emptyMessage="Create a sales order to reserve and dispatch stock."
          emptyAction={
            can("sales.manage") ? (
              <Button size="sm" onClick={() => setCreating(true)}>New order</Button>
            ) : undefined
          }
        />
      </Card>

      {creating && (
        <CreateSalesOrderDialog
          warehouseOptions={warehouseOptions}
          onClose={() => setCreating(false)}
          onSaved={(backordered) => {
            setCreating(false);
            orders.reload();
            toast(backordered > 0 ? `Order created. ${backordered} unit(s) are on backorder.` : "Sales order created and stock reserved.");
          }}
        />
      )}

      {fulfilling && (
        <FulfillOrderDialog
          order={fulfilling}
          onClose={() => setFulfilling(null)}
          onSaved={(message) => {
            setFulfilling(null);
            orders.reload();
            toast(message);
          }}
        />
      )}

      <ConfirmDialog
        open={cancelling !== null}
        title={`Cancel order ${cancelling?.orderNumber ?? ""}?`}
        message="Reserved stock will be released back to available."
        confirmLabel="Cancel order"
        tone="danger"
        busy={busy}
        error={actionError}
        onConfirm={() => void cancelOrder()}
        onCancel={() => { setCancelling(null); setActionError(null); }}
      />
    </>
  );
}

const emptyItem: OrderItem = { productId: "", quantityOrdered: "", unitPrice: "", unit: "", product: null };

function CreateSalesOrderDialog({
  warehouseOptions,
  onClose,
  onSaved,
}: {
  warehouseOptions: { value: string; label: string }[];
  onClose: () => void;
  onSaved: (backordered: number) => void;
}) {

  const [warehouseId, setWarehouseId] = useState("");
  const [customerName, setCustomerName] = useState("");
  const [items, setItems] = useState<OrderItem[]>([emptyItem]);
  const tax = useApi<OrderTaxResponse>("/organization/order-tax");
  const totals = calculateOrderTotals(
    items.map((it) => ({ quantity: baseQuantity(it.product, it.unit, it.quantityOrdered), unitPrice: Number(it.unitPrice) || 0 })),
    tax.data?.taxRatePercent ?? 0,
  );
  const [note, setNote] = useState("");
  const [allowBackorder, setAllowBackorder] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  function updateItem(i: number, patch: Partial<OrderItem>) {
    setItems((prev) => prev.map((item, idx) => (idx === i ? { ...item, ...patch } : item)));
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!warehouseId) { setError("Warehouse is required."); return; }
    const validItems = items.filter(
      (it) => it.productId && parseFloat(it.quantityOrdered) > 0 && parseFloat(it.unitPrice) >= 0,
    );
    if (!validItems.length) { setError("Add at least one item with a positive quantity and price."); return; }
    setBusy(true); setError(null);
    try {
      const created = await api<SalesOrderDetail>("/inventory/sales", {
        method: "POST",
        body: {
          warehouseId,
          customerName: customerName || undefined,
          note: note || undefined,
          allowBackorder,
          items: validItems.map((it) => ({
            productId: it.productId,
            quantityOrdered: parseFloat(it.quantityOrdered),
            unit: it.unit || undefined,
            unitPrice: parseFloat(it.unitPrice),
          })),
        },
      });
      onSaved(created.items.reduce((sum, i) => sum + Number(i.quantityBackordered), 0));
    } catch (err) {
      setError(errorText(err));
    } finally { setBusy(false); }
  }

  return (
    <Dialog open onClose={onClose} title="New sales order">
      <form onSubmit={(e) => void submit(e)} className="flex flex-col gap-4">
        <SelectField
          label="Warehouse"
          value={warehouseId}
          onChange={(e) => setWarehouseId(e.target.value)}
          placeholder="Select warehouse"
          options={warehouseOptions}
          required
        />
        <TextField
          label="Customer name"
          value={customerName}
          onChange={(e) => setCustomerName(e.target.value)}
          data-autofocus
        />
        <div className="flex flex-col gap-2">
          <p className="text-sm font-medium">Order items</p>
          {items.map((item, i) => (
            <div key={i} className="flex flex-col gap-2 rounded-lg border border-border p-3">
              <ProductSelect value={item.productId} onChange={(productId, product) => updateItem(i, { productId, product, unit: "" })} />
              <div className="flex flex-wrap items-end gap-2">
                <div className="w-24">
                  <TextField label="Qty" type="number" min="0" step="any" value={item.quantityOrdered} onChange={(e) => updateItem(i, { quantityOrdered: e.target.value })} />
                </div>
                <UnitSelect product={item.product} value={item.unit} onChange={(unit) => updateItem(i, { unit })} />
                <div className="w-32">
                  <TextField label={item.unit ? `Unit price / ${item.product?.unitLabel}` : "Unit price"} type="number" min="0" step="any" value={item.unitPrice} onChange={(e) => updateItem(i, { unitPrice: e.target.value })} />
                </div>
                {items.length > 1 && (
                  <Button variant="ghost" size="sm" type="button" aria-label={`Remove line ${i + 1}`} onClick={() => setItems((prev) => prev.filter((_, idx) => idx !== i))}>
                    ✕
                  </Button>
                )}
              </div>
              <BaseQuantity product={item.product} unit={item.unit} quantity={item.quantityOrdered} />
            </div>
          ))}
          <Button
            variant="secondary"
            size="sm"
            type="button"
            onClick={() => setItems((prev) => [...prev, emptyItem])}
          >
            + Add item
          </Button>
        </div>
        {tax.error ? <Alert tone="warning">The tax rate could not be loaded. The saved order will still have the right tax.</Alert> : tax.data && <OrderTotalsSummary totals={totals} />}
        <p className="text-xs text-muted">Prices are without tax.</p>
        <TextField label="Note" value={note} onChange={(e) => setNote(e.target.value)} />
        <CheckboxField
          label="Allow backorder"
          hint="If stock is short, reserve what is there and keep the rest as a backorder. Otherwise the order is refused."
          checked={allowBackorder}
          onChange={(e) => setAllowBackorder(e.target.checked)}
        />
        {/* Next to the button: at the top of a long form the message would be out of view. */}
        {error && <Alert tone="danger">{error}</Alert>}
        <div className="flex justify-end gap-2 pt-2">
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button type="submit" loading={busy}>Create order</Button>
        </div>
      </form>
    </Dialog>
  );
}

function FulfillOrderDialog({
  order,
  onClose,
  onSaved,
}: {
  order: SalesOrderDetail;
  onClose: () => void;
  onSaved: (message: string) => void;
}) {
  const backordered = order.items.reduce((sum, i) => sum + Number(i.quantityBackordered), 0);
  const [allocating, setAllocating] = useState(false);
  const [dispatched, setDispatched] = useState<Record<string, string>>(
    Object.fromEntries(order.items.map((i) => [i.id, ""])),
  );
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setError(null);
    try {
      await api(`/inventory/sales/${order.id}/fulfill`, {
        method: "PATCH",
        body: {
          items: order.items
            .filter((item) => parseFloat(dispatched[item.id] ?? "0") > 0)
            .map((item) => ({
              salesOrderItemId: item.id,
              quantityDispatched: parseFloat(dispatched[item.id] ?? "0"),
            })),
        },
      });
      onSaved("Dispatch recorded. Stock, cost and profit are updated.");
    } catch (err) {
      setError(errorText(err));
    } finally { setBusy(false); }
  }

  async function allocate() {
    setAllocating(true); setError(null);
    try {
      const updated = await api<SalesOrderDetail>(`/inventory/sales/${order.id}/allocate`, { method: "PATCH" });
      const left = updated.items.reduce((sum, i) => sum + Number(i.quantityBackordered), 0);
      onSaved(left > 0 ? `Stock allocated. ${left} unit(s) still on backorder.` : "All backordered units are now reserved.");
    } catch (err) {
      setError(errorText(err));
    } finally { setAllocating(false); }
  }

  return (
    <Dialog open onClose={onClose} title={`Fulfill order ${order.orderNumber}`} description="Enter the quantity dispatched for each item.">
      <form onSubmit={(e) => void submit(e)} className="flex flex-col gap-4">
        {error && <Alert tone="danger">{error}</Alert>}
        {backordered > 0 && (
          <Alert
            tone="warning"
            title={`${backordered.toLocaleString()} unit(s) on backorder`}
            action={<Button size="sm" variant="secondary" loading={allocating} onClick={() => void allocate()}>Allocate arrived stock</Button>}
          >
            When new stock has arrived, reserve it for this order first.
          </Alert>
        )}
        {order.items.map((item) => {
          const remaining = Number(item.quantityReserved) - Number(item.quantityDispatched);
          return (
            <div key={item.id} className="rounded-lg border border-border p-3 flex flex-col gap-2">
              <p className="font-medium text-sm">
                {item.product.name}{" "}
                <span className="text-xs text-muted font-mono">{item.product.sku}</span>
              </p>
              <p className="text-xs text-muted">
                Ordered: {Number(item.quantityOrdered).toLocaleString()} ·
                Reserved: {Number(item.quantityReserved).toLocaleString()} ·
                Already dispatched: {Number(item.quantityDispatched).toLocaleString()} ·
                {Number(item.quantityBackordered) > 0 ? ` Backordered: ${Number(item.quantityBackordered).toLocaleString()} ·` : ""}
                Remaining: {remaining.toLocaleString()} {item.product.unitLabel}
              </p>
              <TextField
                label={`Dispatch quantity (max ${remaining})`}
                type="number"
                value={dispatched[item.id] ?? ""}
                onChange={(e) =>
                  setDispatched((prev) => ({ ...prev, [item.id]: e.target.value }))
                }
              />
            </div>
          );
        })}
        <OrderTotalsSummary totals={order} />
        <div className="flex justify-end gap-2 pt-2">
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button type="submit" loading={busy}>Record dispatch</Button>
        </div>
      </form>
    </Dialog>
  );
}
