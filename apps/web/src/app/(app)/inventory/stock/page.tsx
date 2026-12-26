"use client";
import { useState } from "react";
import { LARGE_ADJUSTMENT } from "@stocklayer/shared";
import { Button } from "@/components/ui/button";
import { ExportButton } from "@/components/export-button";
import { Badge, Card, PageHeader } from "@/components/ui/card";
import { DataTable, type Column } from "@/components/ui/data-table";
import { Dialog } from "@/components/ui/dialog";
import { TextField, SelectField } from "@/components/ui/form";
import { Alert } from "@/components/ui/alert";
import { useToast } from "@/components/ui/toast";
import { api, errorText } from "@/lib/api";
import { useSession } from "@/lib/session";
import { useApi } from "@/lib/use-api";

type BalanceRow = {
  id: string;
  quality: string;
  quantity: string;
  product: { id: string; sku: string; name: string; unitLabel: string };
  warehouse: { id: string; name: string; code: string };
};

type LowStockRow = {
  id: string;
  sku: string;
  name: string;
  unitLabel: string;
  minStockLevel: string;
  totalAvailable: number;
};

type WarehouseOption = { id: string; name: string; code: string };

const qualityTone = {
  AVAILABLE: "success",
  RESERVED: "info",
  DAMAGED: "danger",
  QUARANTINED: "warning",
  EXPIRED: "danger",
} as const;

export default function StockPage() {
  const { can } = useSession();
  const toast = useToast();
  const [tab, setTab] = useState<"balances" | "lowstock">("balances");
  const [warehouseId, setWarehouseId] = useState("");
  const [adjusting, setAdjusting] = useState(false);

  const balances = useApi<BalanceRow[]>(
    "/inventory/stock/balances",
    warehouseId ? { warehouseId } : undefined,
  );
  const lowStock = useApi<LowStockRow[]>(tab === "lowstock" ? "/inventory/stock/low-stock" : null);
  const warehouses = useApi<WarehouseOption[]>("/inventory/warehouses");

  const warehouseOptions = (warehouses.data ?? []).map((w) => ({
    value: w.id,
    label: `${w.name} (${w.code})`,
  }));

  const balanceColumns: Column<BalanceRow>[] = [
    {
      key: "product",
      header: "Product",
      render: (b) => (
        <div>
          <p className="font-medium">{b.product.name}</p>
          <p className="text-xs text-muted font-mono">{b.product.sku}</p>
        </div>
      ),
    },
    {
      key: "warehouse",
      header: "Warehouse",
      render: (b) => `${b.warehouse.name} (${b.warehouse.code})`,
    },
    {
      key: "quality",
      header: "Quality",
      render: (b) => (
        <Badge tone={qualityTone[b.quality as keyof typeof qualityTone] ?? "warning"}>
          {b.quality}
        </Badge>
      ),
    },
    {
      key: "quantity",
      header: "Quantity",
      render: (b) => `${Number(b.quantity).toLocaleString()} ${b.product.unitLabel}`,
    },
  ];

  const lowStockColumns: Column<LowStockRow>[] = [
    {
      key: "product",
      header: "Product",
      render: (p) => (
        <div>
          <p className="font-medium">{p.name}</p>
          <p className="text-xs text-muted font-mono">{p.sku}</p>
        </div>
      ),
    },
    {
      key: "minStockLevel",
      header: "Min Level",
      render: (p) => `${Number(p.minStockLevel).toLocaleString()} ${p.unitLabel}`,
    },
    {
      key: "available",
      header: "Available",
      render: (p) => `${p.totalAvailable.toLocaleString()} ${p.unitLabel}`,
    },
    {
      key: "shortfall",
      header: "Shortfall",
      render: (p) => {
        const shortfall = Number(p.minStockLevel) - p.totalAvailable;
        return (
          <Badge tone="danger">
            -{shortfall.toLocaleString()} {p.unitLabel}
          </Badge>
        );
      },
    },
  ];

  return (
    <>
      <PageHeader
        title="Stock Levels"
        description="Current stock balances and low-stock alerts."
        actions={
          can("stock.adjust") ? (
            <Button onClick={() => setAdjusting(true)}>Adjust stock</Button>
          ) : undefined
        }
      />

      <div className="flex gap-4 border-b border-border">
        {(["balances", "lowstock"] as const).map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => setTab(t)}
            className={`pb-2 text-sm font-medium transition-colors ${
              tab === t ? "border-b-2 border-primary text-primary" : "text-muted hover:text-fg"
            }`}
          >
            {t === "balances" ? "All Balances" : "Low Stock Alert"}
          </button>
        ))}
      </div>

      <Card>
        {tab === "balances" ? (
          <DataTable
            caption="Stock balances"
            columns={balanceColumns}
            rows={balances.data}
            rowKey={(b) => b.id}
            loading={balances.loading}
            error={balances.error}
            onRetry={balances.reload}
            emptyTitle="No stock recorded"
            emptyMessage="Stock will appear here after products are received into a warehouse."
            toolbar={
              <>
              <div className="sm:w-64">
                <SelectField
                  label="Filter by warehouse"
                  value={warehouseId}
                  onChange={(e) => setWarehouseId(e.target.value)}
                  placeholder="All warehouses"
                  options={warehouseOptions}
                />
              </div>
              <ExportButton path="/inventory/stock/balances/export" query={{ warehouseId }} />
              </>
            }
          />
        ) : (
          <DataTable
            caption="Low stock products"
            columns={lowStockColumns}
            rows={lowStock.data}
            rowKey={(p) => p.id}
            loading={lowStock.loading}
            error={lowStock.error}
            onRetry={lowStock.reload}
            emptyTitle="No low-stock products"
            emptyMessage="All products are above their minimum stock levels."
          />
        )}
      </Card>

      {adjusting && (
        <AdjustStockDialog
          warehouseOptions={warehouseOptions}
          onClose={() => setAdjusting(false)}
          onSaved={(status) => {
            setAdjusting(false);
            balances.reload();
            toast(status === "PENDING_APPROVAL" ? "Large change: sent for approval. Stock changes after another person approves it." : "Stock adjusted.");
          }}
        />
      )}
    </>
  );
}

function AdjustStockDialog({
  warehouseOptions,
  onClose,
  onSaved,
}: {
  warehouseOptions: { value: string; label: string }[];
  onClose: () => void;
  onSaved: (status: "APPLIED" | "PENDING_APPROVAL") => void;
}) {
  type ProductOption = { id: string; sku: string; name: string };
  const products = useApi<{ items: ProductOption[] }>("/inventory/products", { pageSize: 200 });
  const productOptions = (products.data?.items ?? []).map((p) => ({
    value: p.id,
    label: `${p.sku} — ${p.name}`,
  }));

  const [form, setForm] = useState({
    productId: "",
    warehouseId: "",
    quantityChange: "",
    note: "",
  });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const qty = parseFloat(form.quantityChange);
    if (!form.productId || !form.warehouseId || isNaN(qty) || qty === 0) {
      setError("Product, warehouse and a non-zero quantity are required.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await api<{ status: "APPLIED" | "PENDING_APPROVAL" }>("/inventory/stock/adjust", {
        method: "POST",
        body: {
          productId: form.productId,
          warehouseId: form.warehouseId,
          quantityChange: qty,
          note: form.note || undefined,
        },
      });
      onSaved(res.status);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open onClose={onClose} title="Adjust stock" description="Use a positive number to add stock, negative to remove.">
      <form onSubmit={(e) => void submit(e)} className="flex flex-col gap-4">
        {error && <Alert tone="danger">{error}</Alert>}
        <SelectField
          label="Product"
          value={form.productId}
          onChange={(e) => setForm({ ...form, productId: e.target.value })}
          placeholder="Select product"
          options={productOptions}
          required
        />
        <SelectField
          label="Warehouse"
          value={form.warehouseId}
          onChange={(e) => setForm({ ...form, warehouseId: e.target.value })}
          placeholder="Select warehouse"
          options={warehouseOptions}
          required
        />
        <TextField
          label="Quantity change"
          type="number"
          value={form.quantityChange}
          onChange={(e) => setForm({ ...form, quantityChange: e.target.value })}
          hint="Positive = add, negative = remove"
          required
          data-autofocus
        />
        <TextField
          label="Note"
          value={form.note}
          onChange={(e) => setForm({ ...form, note: e.target.value })}
          hint={`Reason for the adjustment. Above ${LARGE_ADJUSTMENT.units} units or ${LARGE_ADJUSTMENT.value.toLocaleString("en-US")} in value another person must approve, and the reason is required.`}
        />
        <div className="flex justify-end gap-2 pt-2">
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button type="submit" loading={busy}>Apply adjustment</Button>
        </div>
      </form>
    </Dialog>
  );
}
