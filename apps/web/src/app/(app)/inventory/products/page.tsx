"use client";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Badge, Card, PageHeader } from "@/components/ui/card";
import { DataTable, SearchBox, type Column } from "@/components/ui/data-table";
import { ConfirmDialog, Dialog } from "@/components/ui/dialog";
import { TextField, SelectField } from "@/components/ui/form";
import { Alert } from "@/components/ui/alert";
import { useToast } from "@/components/ui/toast";
import { api, ApiError, errorText } from "@/lib/api";
import { useSession } from "@/lib/session";
import { useApi, useDebounced } from "@/lib/use-api";

type ProductRow = {
  id: string;
  sku: string;
  name: string;
  status: "ACTIVE" | "INACTIVE" | "DISCONTINUED";
  unitLabel: string;
  minStockLevel: string;
  maxStockLevel: string;
  hasExpiry: boolean;
  hasBatch: boolean;
  units: { name: string; factor: string }[];
  category: { id: string; name: string } | null;
};

type CategoryRow = { id: string; name: string };

const statusTone = {
  ACTIVE: "success",
  INACTIVE: "warning",
  DISCONTINUED: "danger",
} as const;

type UnitRow = { name: string; factor: string };

type FormState = {
  units: UnitRow[];
  sku: string;
  name: string;
  categoryId: string;
  unitLabel: string;
  minStockLevel: string;
  maxStockLevel: string;
  hasExpiry: boolean;
  hasBatch: boolean;
};

const emptyForm: FormState = {
  units: [],
  sku: "",
  name: "",
  categoryId: "",
  unitLabel: "pcs",
  minStockLevel: "0",
  maxStockLevel: "0",
  hasExpiry: false,
  hasBatch: false,
};

export default function ProductsPage() {
  const { can } = useSession();
  const toast = useToast();
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);
  const search = useDebounced(q);
  const [sort, setSort] = useState<{ by: string; dir: "asc" | "desc" }>({ by: "name", dir: "asc" });

  const products = useApi<{ items: ProductRow[]; total: number; page: number; pageSize: number }>(
    "/inventory/products",
    { search, status, sort: sort.by, dir: sort.dir, page, pageSize: 20 },
  );
  const categories = useApi<{ items: CategoryRow[] }>("/inventory/products/categories");

  const canManage = can("inventory.manage");

  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<ProductRow | null>(null);
  const [statusChange, setStatusChange] = useState<{ product: ProductRow; to: "ACTIVE" | "INACTIVE" | "DISCONTINUED" } | null>(null);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  async function changeStatus() {
    if (!statusChange) return;
    setBusy(true);
    setActionError(null);
    try {
      await api(`/inventory/products/${statusChange.product.id}/status`, {
        method: "PATCH",
        body: { status: statusChange.to },
      });
      toast(`${statusChange.product.name} is now ${statusChange.to.toLowerCase()}.`);
      setStatusChange(null);
      products.reload();
    } catch (err) {
      setActionError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  const categoryOptions = (categories.data?.items ?? []).map((c) => ({
    value: c.id,
    label: c.name,
  }));

  const columns: Column<ProductRow>[] = [
    {
      key: "sku",
      header: "SKU",
      sortable: true,
      render: (p) => <span className="font-mono text-xs">{p.sku}</span>,
    },
    {
      key: "name",
      header: "Name",
      sortable: true,
      render: (p) => (
        <div>
          <p className="font-medium">{p.name}</p>
          {p.category && <p className="text-xs text-muted">{p.category.name}</p>}
        </div>
      ),
    },
    { key: "unitLabel", header: "Unit", render: (p) => (
      <span>
        {p.unitLabel}
        {p.units.map((u) => <span key={u.name} className="block text-xs text-muted">{u.name} = {Number(u.factor).toLocaleString()} {p.unitLabel}</span>)}
      </span>
    ) },
    {
      key: "minStockLevel",
      header: "Min Stock",
      render: (p) => Number(p.minStockLevel).toLocaleString(),
    },
    {
      key: "status",
      header: "Status",
      render: (p) => <Badge tone={statusTone[p.status]}>{p.status}</Badge>,
    },
  ];

  if (canManage) {
    columns.push({
      key: "actions",
      header: "Actions",
      className: "text-right",
      hideOnMobile: false,
      render: (p) => (
        <div className="flex flex-wrap justify-end gap-2">
          <Button size="sm" variant="secondary" onClick={() => setEditing(p)}>
            Edit
          </Button>
          {p.status === "ACTIVE" ? (
            <Button
              size="sm"
              variant="ghost"
              onClick={() => setStatusChange({ product: p, to: "INACTIVE" })}
            >
              Deactivate
            </Button>
          ) : (
            <Button
              size="sm"
              variant="ghost"
              onClick={() => setStatusChange({ product: p, to: "ACTIVE" })}
            >
              Activate
            </Button>
          )}
        </div>
      ),
    });
  }

  return (
    <>
      <PageHeader
        title="Products"
        description="Your product catalog with stock thresholds."
        actions={
          canManage ? <Button onClick={() => setAdding(true)}>Add product</Button> : undefined
        }
      />
      <Card>
        <DataTable
          caption="Products"
          columns={columns}
          rows={products.data?.items}
          rowKey={(p) => p.id}
          total={products.data?.total}
          page={page}
          pageSize={20}
          onPageChange={setPage}
          sort={sort.by}
          dir={sort.dir}
          onSortChange={(by, dir) => { setSort({ by, dir }); setPage(1); }}
          loading={products.loading}
          error={products.error}
          onRetry={products.reload}
          emptyTitle={q || status ? "No products match" : "No products yet"}
          emptyMessage={
            q || status
              ? "Try a different search or clear the filters."
              : "Add your first product to the catalog."
          }
          emptyAction={
            canManage ? (
              <Button size="sm" onClick={() => setAdding(true)}>
                Add product
              </Button>
            ) : undefined
          }
          toolbar={
            <>
              <SearchBox
                value={q}
                onChange={(v) => { setQ(v); setPage(1); }}
                label="Search products"
                placeholder="Name, SKU or barcode"
              />
              <div className="sm:w-44">
                <SelectField
                  label="Status"
                  value={status}
                  onChange={(e) => { setStatus(e.target.value); setPage(1); }}
                  placeholder="All statuses"
                  options={[
                    { value: "ACTIVE", label: "Active" },
                    { value: "INACTIVE", label: "Inactive" },
                    { value: "DISCONTINUED", label: "Discontinued" },
                  ]}
                />
              </div>
            </>
          }
        />
      </Card>

      {adding && (
        <ProductDialog
          title="Add product"
          categoryOptions={categoryOptions}
          onClose={() => setAdding(false)}
          onSaved={() => {
            setAdding(false);
            products.reload();
            toast("Product added.");
          }}
        />
      )}

      {editing && (
        <ProductDialog
          title="Edit product"
          initial={editing}
          categoryOptions={categoryOptions}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            products.reload();
            toast("Product updated.");
          }}
          productId={editing.id}
        />
      )}

      <ConfirmDialog
        open={statusChange !== null}
        title={
          statusChange?.to === "ACTIVE"
            ? `Activate ${statusChange.product.name}?`
            : `Deactivate ${statusChange?.product.name ?? ""}?`
        }
        message={
          statusChange?.to === "ACTIVE"
            ? "This product will appear in stock and order workflows."
            : "This product will be hidden from new stock and order entries."
        }
        confirmLabel={statusChange?.to === "ACTIVE" ? "Activate" : "Deactivate"}
        tone={statusChange?.to === "ACTIVE" ? "primary" : "danger"}
        busy={busy}
        error={actionError}
        onConfirm={() => void changeStatus()}
        onCancel={() => { setStatusChange(null); setActionError(null); }}
      />
    </>
  );
}

function ProductDialog({
  title,
  initial,
  categoryOptions,
  productId,
  onClose,
  onSaved,
}: {
  title: string;
  initial?: ProductRow;
  categoryOptions: { value: string; label: string }[];
  productId?: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [form, setForm] = useState<FormState>(
    initial
      ? {
          sku: initial.sku,
          name: initial.name,
          categoryId: initial.category?.id ?? "",
          unitLabel: initial.unitLabel,
          minStockLevel: initial.minStockLevel,
          maxStockLevel: initial.maxStockLevel,
          hasExpiry: initial.hasExpiry,
          hasBatch: initial.hasBatch,
          units: initial.units.map((u) => ({ name: u.name, factor: String(Number(u.factor)) })),
        }
      : emptyForm,
  );
  const [error, setError] = useState<string | null>(null);
  const [fields, setFields] = useState<Record<string, string>>({});
  const [savedId, setSavedId] = useState(productId);
  const [busy, setBusy] = useState(false);
  const setUnit = (i: number, patch: Partial<UnitRow>) => setForm({ ...form, units: form.units.map((u, j) => (j === i ? { ...u, ...patch } : u)) });

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!form.name.trim() || (savedId && !form.sku.trim())) {
      setError(savedId ? "SKU and name are required." : "Name is required.");
      return;
    }
    const units = form.units.filter((u) => u.name.trim() || u.factor);
    if (units.some((u) => !u.name.trim() || !(Number(u.factor) > 1))) {
      setError(`Every bigger unit needs a name and a number above 1 (how many ${form.unitLabel || "base units"} it holds).`);
      return;
    }
    setBusy(true);
    setError(null);
    setFields({});
    try {
      const body = {
        sku: form.sku,
        name: form.name,
        categoryId: form.categoryId || null,
        unitLabel: form.unitLabel,
        minStockLevel: parseFloat(form.minStockLevel) || 0,
        maxStockLevel: parseFloat(form.maxStockLevel) || 0,
        hasExpiry: form.hasExpiry,
        hasBatch: form.hasBatch,
      };
      let id = savedId;
      if (id) {
        await api(`/inventory/products/${id}`, { method: "PATCH", body });
      } else {
        const created = await api<{ id: string; sku: string }>("/inventory/products", { method: "POST", body });
        id = created.id;
        // If saving the units fails, a second click updates this product instead of adding another one.
        setSavedId(id);
        setForm((f) => ({ ...f, sku: created.sku }));
      }
      const next = units.map((u) => ({ name: u.name.trim(), factor: Number(u.factor) }));
      const before = (initial?.units ?? []).map((u) => ({ name: u.name, factor: Number(u.factor) }));
      if (JSON.stringify(next) !== JSON.stringify(before)) {
        await api(`/inventory/products/${id}/units`, { method: "PUT", body: { units: next } });
      }
      onSaved();
    } catch (err) {
      setError(errorText(err));
      setFields(err instanceof ApiError ? err.fields : {});
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open onClose={onClose} title={title}>
      <form onSubmit={(e) => void submit(e)} className="flex flex-col gap-4">
        {error && <Alert tone="danger">{error}</Alert>}
        <TextField
          label="SKU"
          value={form.sku}
          onChange={(e) => setForm({ ...form, sku: e.target.value })}
          required={Boolean(savedId)}
          error={fields.sku}
          hint={savedId ? "Must be unique within your organization." : "Leave empty to get one automatically, e.g. GRO-MIN-0001."}
        />
        <TextField
          label="Name"
          value={form.name}
          onChange={(e) => setForm({ ...form, name: e.target.value })}
          required
          data-autofocus
        />
        <SelectField
          label="Category"
          value={form.categoryId}
          onChange={(e) => setForm({ ...form, categoryId: e.target.value })}
          placeholder="No category"
          options={categoryOptions}
        />
        <TextField
          label="Base unit"
          value={form.unitLabel}
          onChange={(e) => setForm({ ...form, unitLabel: e.target.value })}
          error={fields.unitLabel}
          hint="The smallest unit you count, e.g. pcs or kg. Stock is always saved in this unit."
        />
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1 text-sm font-medium">Bigger units (optional)</legend>
          {form.units.map((u, i) => (
            <div key={i} className="flex flex-wrap items-end gap-2">
              <div className="w-32"><TextField label="Name" aria-label={`Bigger unit ${i + 1} name`} placeholder="carton" value={u.name} onChange={(e) => setUnit(i, { name: e.target.value })} /></div>
              <div className="w-36"><TextField label={`= how many ${form.unitLabel || "base units"}`} aria-label={`Bigger unit ${i + 1} size`} type="number" min="1" step="any" value={u.factor} onChange={(e) => setUnit(i, { factor: e.target.value })} /></div>
              <Button variant="ghost" size="sm" aria-label={`Remove bigger unit ${i + 1}`} onClick={() => setForm({ ...form, units: form.units.filter((_, j) => j !== i) })}>✕</Button>
            </div>
          ))}
          <div>
            <Button variant="secondary" size="sm" disabled={form.units.length >= 10} onClick={() => setForm({ ...form, units: [...form.units, { name: "", factor: "" }] })}>+ Add unit</Button>
          </div>
          {fields.units && <p className="text-xs font-medium text-danger" role="alert">{fields.units}</p>}
        </fieldset>
        <div className="grid grid-cols-2 gap-4">
          <TextField
            label="Min stock level"
            type="number"
            value={form.minStockLevel}
            onChange={(e) => setForm({ ...form, minStockLevel: e.target.value })}
            hint="Low-stock alert threshold"
          />
          <TextField
            label="Max stock level"
            type="number"
            value={form.maxStockLevel}
            onChange={(e) => setForm({ ...form, maxStockLevel: e.target.value })}
            hint="Reorder target quantity"
          />
        </div>
        <div className="flex flex-col gap-2">
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={form.hasExpiry}
              onChange={(e) => setForm({ ...form, hasExpiry: e.target.checked })}
            />
            Track expiry dates
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={form.hasBatch}
              onChange={(e) => setForm({ ...form, hasBatch: e.target.checked })}
            />
            Track batch / lot numbers
          </label>
        </div>
        <div className="flex justify-end gap-2 pt-2">
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button type="submit" loading={busy}>{productId ? "Save changes" : "Add product"}</Button>
        </div>
      </form>
    </Dialog>
  );
}
