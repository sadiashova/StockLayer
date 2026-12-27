"use client";
import { useState } from "react";
import Link from "next/link";
import { ProductSelect } from "@/components/product-select";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, PageHeader } from "@/components/ui/card";
import { DataTable, type Column } from "@/components/ui/data-table";
import { ConfirmDialog, Dialog } from "@/components/ui/dialog";
import { SelectField, TextField } from "@/components/ui/form";
import { useToast } from "@/components/ui/toast";
import { api, ApiError, errorText } from "@/lib/api";
import { formatBdt } from "@/lib/format";
import { useSession } from "@/lib/session";
import { useApi } from "@/lib/use-api";

/** Smart replenishment: low-stock signal -> suggested quantity -> purchase order. */
type Rule = {
  id: string;
  minStock: string;
  maxStock: string;
  product: { id: string; sku: string; name: string; unitLabel: string };
  warehouse: { id: string; name: string; code: string };
};

type Suggestion = {
  productId: string;
  sku: string;
  name: string;
  warehouseId: string | null;
  warehouseName: string;
  inTransit: number;
  unitLabel: string;
  available: number;
  reserved: number;
  minStockLevel: number;
  maxStockLevel: number;
  pendingPoQty: number;
  avgCostPerUnit: number;
  suggestedQty: number;
};

const n = (v: number) => v.toLocaleString("en-US", { maximumFractionDigits: 2 });

export default function ReorderPage() {
  const { can } = useSession();
  const toast = useToast();
  const rules = useApi<{ items: Rule[] }>("/procurement/reorder-rules");
  const [editing, setEditing] = useState<Rule | "new" | null>(null);
  const [removing, setRemoving] = useState<Rule | null>(null);
  const [busy, setBusy] = useState(false);
  const [removeError, setRemoveError] = useState<string | null>(null);
  const canSet = can("inventory.manage");
  const data = useApi<{ items: Suggestion[] }>("/procurement/reorder-suggestions");

  const columns: Column<Suggestion>[] = [
    { key: "product", header: "Product", render: (s) => <span><span className="block font-medium">{s.name}</span><span className="text-xs text-muted">{s.sku}</span></span> },
    { key: "warehouse", header: "Warehouse", render: (s) => s.warehouseName },
    { key: "available", header: "Available", render: (s) => <span className="tabular-nums text-danger">{n(s.available)} {s.unitLabel}</span> },
    { key: "min", header: "Min / max", render: (s) => <span className="tabular-nums">{n(s.minStockLevel)} / {n(s.maxStockLevel)}</span> },
    { key: "pending", header: "Ordered / in transit", render: (s) => <span className="tabular-nums">{n(s.pendingPoQty)} / {n(s.inTransit)}</span> },
    { key: "suggested", header: "Suggested order", render: (s) => <span className="font-semibold tabular-nums">{n(s.suggestedQty)} {s.unitLabel}</span> },
    { key: "cost", header: "Est. cost", render: (s) => <span className="tabular-nums">{formatBdt(s.suggestedQty * s.avgCostPerUnit)}</span> },
    {
      key: "actions",
      header: "Actions",
      className: "text-right",
      render: (s) =>
        can("procurement.manage") && s.suggestedQty > 0 ? (
          <Link
            href={`/procurement/purchase-orders?productId=${s.productId}&qty=${s.suggestedQty}${s.warehouseId ? `&warehouseId=${s.warehouseId}` : ""}`}
            className="inline-flex h-8 items-center rounded-md bg-primary px-3 text-sm font-medium text-primary-fg hover:bg-primary-hover"
          >
            Create PO
          </Link>
        ) : s.suggestedQty === 0 ? (
          <span className="text-xs text-muted">Enough already ordered</span>
        ) : null,
    },
  ];

  const ruleColumns: Column<Rule>[] = [
    { key: "product", header: "Product", render: (r) => <span><span className="block font-medium">{r.product.name}</span><span className="text-xs text-muted">{r.product.sku}</span></span> },
    { key: "warehouse", header: "Warehouse", render: (r) => `${r.warehouse.name} (${r.warehouse.code})` },
    { key: "min", header: "Minimum", render: (r) => `${n(Number(r.minStock))} ${r.product.unitLabel}` },
    { key: "max", header: "Maximum", render: (r) => `${n(Number(r.maxStock))} ${r.product.unitLabel}` },
    ...(canSet
      ? [{
          key: "actions", header: "Actions", className: "text-right",
          render: (r: Rule) => (
            <div className="flex flex-wrap justify-end gap-2">
              <Button size="sm" variant="secondary" onClick={() => setEditing(r)}>Edit</Button>
              <Button size="sm" variant="ghost" onClick={() => setRemoving(r)}>Remove</Button>
            </div>
          ),
        }]
      : []),
  ];

  async function remove() {
    if (!removing) return;
    setBusy(true); setRemoveError(null);
    try {
      await api(`/procurement/reorder-rules/${removing.id}`, { method: "DELETE" });
      setRemoving(null); rules.reload(); data.reload();
      toast("Limit removed. The product's own limits count again.");
    } catch (err) { setRemoveError(errorText(err)); } finally { setBusy(false); }
  }

  return (
    <>
      <PageHeader
        title="Reorder suggestions"
        description="Products at or below their minimum level. Suggested order = maximum − (available + already ordered + in transit). Reserved units are already left out of “available”."
      />
      <Card>
        <DataTable
          caption="Reorder suggestions"
          columns={columns}
          rows={data.data?.items}
          rowKey={(s) => `${s.productId}:${s.warehouseId}`}
          loading={data.loading}
          error={data.error}
          onRetry={data.reload}
          emptyTitle="Nothing to reorder"
          emptyMessage="Every product with a minimum level is above it. Set minimum and maximum levels on the Products page."
        />
      </Card>
      <Card className="mt-6">
        <CardHeader title="Limits per warehouse" description="A limit here counts for that warehouse alone. All other warehouses together use the limits of the product." />
        <DataTable
          caption="Limits per warehouse"
          columns={ruleColumns}
          rows={rules.data?.items}
          rowKey={(r) => r.id}
          loading={rules.loading}
          error={rules.error}
          onRetry={rules.reload}
          emptyTitle="No warehouse limits yet"
          emptyMessage="The minimum and maximum of each product count for all warehouses together."
          toolbar={canSet ? <Button onClick={() => setEditing("new")}>Set a limit</Button> : undefined}
        />
      </Card>
      {editing && (
        <RuleDialog
          rule={editing === "new" ? null : editing}
          onClose={() => setEditing(null)}
          onSaved={() => { setEditing(null); rules.reload(); data.reload(); toast("Limit saved."); }}
        />
      )}
      <ConfirmDialog
        open={removing !== null}
        title="Remove this limit?"
        message={removing ? `${removing.product.name} in ${removing.warehouse.name} will use the product's own limits again.` : ""}
        confirmLabel="Remove"
        tone="danger"
        busy={busy}
        error={removeError}
        onConfirm={() => void remove()}
        onCancel={() => { setRemoving(null); setRemoveError(null); }}
      />
    </>
  );
}

function RuleDialog({ rule, onClose, onSaved }: { rule: Rule | null; onClose: () => void; onSaved: () => void }) {
  const warehouses = useApi<{ id: string; name: string; code: string }[]>("/inventory/warehouses");
  const [form, setForm] = useState({
    productId: rule?.product.id ?? "", warehouseId: rule?.warehouse.id ?? "",
    min: rule ? String(Number(rule.minStock)) : "", max: rule ? String(Number(rule.maxStock)) : "",
  });
  const [fields, setFields] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!form.productId || !form.warehouseId || form.min === "" || form.max === "") return setError("Fill in all fields.");
    if (Number(form.max) < Number(form.min)) return setFields({ maxStock: "The maximum must be at least the minimum." });
    setBusy(true); setError(null); setFields({});
    try {
      await api("/procurement/reorder-rules", { method: "PUT", body: { productId: form.productId, warehouseId: form.warehouseId, minStock: Number(form.min), maxStock: Number(form.max) } });
      onSaved();
    } catch (err) {
      setError(errorText(err));
      setFields(err instanceof ApiError ? err.fields : {});
    } finally { setBusy(false); }
  }

  return (
    <Dialog open onClose={onClose} title={rule ? `${rule.product.name} in ${rule.warehouse.name}` : "Set a limit"}>
      <form onSubmit={(e) => void submit(e)} className="flex flex-col gap-4" noValidate>
        {error && <Alert tone="danger">{error}</Alert>}
        {!rule && (
          <>
            <ProductSelect value={form.productId} onChange={(productId) => setForm({ ...form, productId })} required />
            <SelectField label="Warehouse" value={form.warehouseId} onChange={(e) => setForm({ ...form, warehouseId: e.target.value })} placeholder="Select warehouse" options={(warehouses.data ?? []).map((w) => ({ value: w.id, label: `${w.name} (${w.code})` }))} required />
          </>
        )}
        <div className="grid gap-3 sm:grid-cols-2">
          <TextField label="Minimum" type="number" min="0" step="any" value={form.min} onChange={(e) => setForm({ ...form, min: e.target.value })} error={fields.minStock} hint="0 = no low-stock signal here." required />
          <TextField label="Maximum" type="number" min="0" step="any" value={form.max} onChange={(e) => setForm({ ...form, max: e.target.value })} error={fields.maxStock} hint="Order up to this level." required />
        </div>
        <div className="flex justify-end gap-2 pt-2">
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button type="submit" loading={busy}>Save limit</Button>
        </div>
      </form>
    </Dialog>
  );
}
