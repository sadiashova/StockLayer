"use client";

import { useState } from "react";
import { UnitSelect, BaseQuantity, type PickedProduct } from "@/components/product-select";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, PageHeader } from "@/components/ui/card";
import { DataTable, type Column } from "@/components/ui/data-table";
import { Dialog } from "@/components/ui/dialog";
import { SelectField, TextField } from "@/components/ui/form";
import { useToast } from "@/components/ui/toast";
import { api, errorText } from "@/lib/api";
import { formatBdt, formatDate } from "@/lib/format";
import { useSession } from "@/lib/session";
import { useApi } from "@/lib/use-api";

type ReturnRow = {
  id: string; returnNumber: string; reason: string; createdAt: string;
  supplier: { name: string }; warehouse: { name: string }; goodsReceiptNote: { grnNumber: string };
  items: { id: string; quantity: string; unitCost: string; product: { name: string; unitLabel: string } }[];
};
type Receipt = {
  id: string; grnNumber: string; receivedAt: string; warehouse: { name: string }; purchaseOrder: { poNumber: string };
  costLayers: {
    id: string; receivedQty: string; remainingQty: string; unitCost: string; batch: { batchNumber: string } | null;
    product: Pick<PickedProduct, "id" | "sku" | "name" | "unitLabel" | "units">;
  }[];
};
const n = (v: string | number) => Number(v).toLocaleString("en-US", { maximumFractionDigits: 4 });

export default function PurchaseReturnsPage() {
  const { can } = useSession();
  const toast = useToast();
  const [adding, setAdding] = useState(false);
  const returns = useApi<ReturnRow[]>("/procurement/purchase-returns");
  const manage = can("procurement.manage");
  const button = manage ? <Button onClick={() => setAdding(true)}>Send goods back</Button> : undefined;

  const columns: Column<ReturnRow>[] = [
    { key: "number", header: "Return", render: (r) => <span className="font-mono text-xs">{r.returnNumber}</span> },
    { key: "date", header: "Date", render: (r) => formatDate(r.createdAt) },
    { key: "supplier", header: "Supplier", render: (r) => <span>{r.supplier.name}<span className="block text-xs text-muted">{r.goodsReceiptNote.grnNumber} · {r.warehouse.name}</span></span> },
    { key: "items", header: "Goods", render: (r) => r.items.map((i) => <span key={i.id} className="block">{n(i.quantity)} {i.product.unitLabel} {i.product.name}</span>) },
    { key: "value", header: "Value", className: "text-right tabular-nums", render: (r) => formatBdt(Math.round(r.items.reduce((s, i) => s + Number(i.quantity) * Number(i.unitCost), 0) * 100) / 100) },
    { key: "reason", header: "Reason", render: (r) => r.reason },
  ];

  return (
    <>
      <PageHeader title="Returns to supplier" description="Goods you sent back. Stock and the amount owed go down together." actions={button} />
      <Card>
        <DataTable
          caption="Returns to supplier" columns={columns} rows={returns.data} rowKey={(r) => r.id}
          loading={returns.loading} error={returns.error} onRetry={returns.reload}
          emptyTitle="Nothing was sent back yet" emptyMessage="Send back damaged or wrong goods from a goods receipt." emptyAction={button}
        />
      </Card>
      {adding && <ReturnDialog onClose={() => setAdding(false)} onSaved={(num) => { setAdding(false); returns.reload(); toast(`${num} saved. Stock and the amount owed are lower now.`); }} />}
    </>
  );
}

function ReturnDialog({ onClose, onSaved }: { onClose: () => void; onSaved: (number: string) => void }) {
  const suppliers = useApi<{ items: { id: string; name: string }[] }>("/procurement/suppliers");
  const [supplierId, setSupplierId] = useState("");
  const [receiptId, setReceiptId] = useState("");
  const [lines, setLines] = useState<Record<string, { qty: string; unit: string }>>({});
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const receipts = useApi<Receipt[]>(supplierId ? "/procurement/purchase-returns/receipts" : null, { supplierId });
  const list = supplierId && !receipts.loading ? (receipts.data ?? []) : [];
  const receipt = list.find((r) => r.id === receiptId);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!receipt) return setError("Choose the supplier and the goods receipt.");
    const items = receipt.costLayers.filter((l) => Number(lines[l.id]?.qty) > 0).map((l) => ({ costLayerId: l.id, quantity: Number(lines[l.id]!.qty), unit: lines[l.id]!.unit || undefined }));
    if (items.length === 0) return setError("Enter how many units go back.");
    if (reason.trim().length < 3) return setError("Write why the goods go back.");
    setBusy(true); setError(null);
    try {
      const saved = await api<{ returnNumber: string }>("/procurement/purchase-returns", { method: "POST", body: { goodsReceiptNoteId: receipt.id, reason, items } });
      onSaved(saved.returnNumber);
    } catch (err) { setError(errorText(err)); } finally { setBusy(false); }
  }

  return (
    <Dialog open onClose={onClose} title="Send goods back" description="Only units that are still in the warehouse where they arrived, and are not reserved, can go back.">
      <form onSubmit={(e) => void submit(e)} className="flex flex-col gap-4" noValidate>
        {(error ?? receipts.error) && <Alert tone="danger">{error ?? receipts.error}</Alert>}
        <SelectField label="Supplier" value={supplierId} onChange={(e) => { setSupplierId(e.target.value); setReceiptId(""); setLines({}); }} placeholder="Select supplier" options={(suppliers.data?.items ?? []).map((s) => ({ value: s.id, label: s.name }))} required />
        <SelectField
          label="Goods receipt" value={receiptId} onChange={(e) => { setReceiptId(e.target.value); setLines({}); }} disabled={!supplierId}
          placeholder={supplierId && receipts.loading ? "Loading…" : supplierId && list.length === 0 ? "Nothing left to send back" : "Select receipt"}
          options={list.map((r) => ({ value: r.id, label: `${r.grnNumber} · ${formatDate(r.receivedAt)} · ${r.warehouse.name}` }))} required
        />
        {receipt?.costLayers.map((l) => {
          const line = lines[l.id] ?? { qty: "", unit: "" };
          const set = (patch: Partial<typeof line>) => setLines((p) => ({ ...p, [l.id]: { ...line, ...patch } }));
          return (
            <div key={l.id} className="flex flex-col gap-2 rounded-lg border border-border p-3">
              <p className="text-sm">
                <span className="font-medium">{l.product.name}</span>{" "}
                <span className="text-xs text-muted">{n(l.remainingQty)} of {n(l.receivedQty)} {l.product.unitLabel} left · {formatBdt(Number(l.unitCost))} each{l.batch ? ` · batch ${l.batch.batchNumber}` : ""}</span>
              </p>
              <div className="flex flex-wrap items-end gap-2">
                <div className="w-36"><TextField label="Send back" aria-label={`Send back ${l.product.name}`} type="number" min="0" step="any" inputMode="decimal" value={line.qty} onChange={(e) => set({ qty: e.target.value })} /></div>
                <UnitSelect product={l.product} value={line.unit} onChange={(unit) => set({ unit })} />
              </div>
              <BaseQuantity product={l.product} unit={line.unit} quantity={line.qty} />
            </div>
          );
        })}
        <TextField label="Reason" value={reason} onChange={(e) => setReason(e.target.value)} hint="E.g. damaged on arrival, wrong product." required />
        <div className="flex justify-end gap-2 pt-2">
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button type="submit" loading={busy}>Send back</Button>
        </div>
      </form>
    </Dialog>
  );
}
