"use client";

import { useState } from "react";
import { ExportButton } from "@/components/export-button";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Badge, Card, CardHeader, PageHeader } from "@/components/ui/card";
import { DataTable, type Column } from "@/components/ui/data-table";
import { Dialog } from "@/components/ui/dialog";
import { SelectField, TextField } from "@/components/ui/form";
import { useToast } from "@/components/ui/toast";
import { api, ApiError, errorText } from "@/lib/api";
import { formatMoney, formatDate } from "@/lib/format";
import { useSession } from "@/lib/session";
import { useApi } from "@/lib/use-api";

type Payable = { supplierId: string; name: string; isActive: boolean; received: number; returned: number; paid: number; owed: number };
type Payment = {
  id: string; paymentNumber: string; amount: string; method: string; reference: string | null; paidAt: string; note: string | null;
  voidedAt: string | null; voidReason: string | null; supplier: { id: string; name: string };
};

const METHODS = [
  { value: "BANK_TRANSFER", label: "Bank transfer" }, { value: "CASH", label: "Cash" },
  { value: "CHEQUE", label: "Cheque" }, { value: "MOBILE_BANKING", label: "Mobile banking" },
];
const methodLabel = (m: string) => METHODS.find((x) => x.value === m)?.label ?? m;
const today = () => new Date(Date.now() + 6 * 3600_000).toISOString().slice(0, 10);

export default function SupplierPaymentsPage() {
  const { can } = useSession();
  const toast = useToast();
  const [supplierId, setSupplierId] = useState("");
  const [paying, setPaying] = useState<Payable | null>(null);
  const [voiding, setVoiding] = useState<Payment | null>(null);
  const [statementOf, setStatementOf] = useState<Payable | null>(null);
  const payables = useApi<{ items: Payable[]; totals: { owed: number; credit: number } }>("/finance/payables");
  const payments = useApi<Payment[]>("/finance/payments", { supplierId });
  const manage = can("finance.manage");
  const reload = () => { payables.reload(); payments.reload(); };

  const payableColumns: Column<Payable>[] = [
    { key: "name", header: "Supplier", render: (p) => <span className="font-medium">{p.name}</span> },
    { key: "received", header: "Goods received", className: "text-right tabular-nums", render: (p) => formatMoney(p.received) },
    { key: "returned", header: "Sent back", className: "text-right tabular-nums", render: (p) => formatMoney(p.returned) },
    { key: "paid", header: "Paid", className: "text-right tabular-nums", render: (p) => formatMoney(p.paid) },
    {
      key: "owed", header: "Still owed", className: "text-right tabular-nums",
      render: (p) => (p.owed < 0 ? <span className="text-success">{formatMoney(-p.owed)} credit</span> : <span className={p.owed > 0 ? "font-semibold" : "text-muted"}>{formatMoney(p.owed)}</span>),
    },
    {
      key: "actions", header: "Actions", className: "text-right",
      render: (p) => (
        <div className="flex flex-wrap justify-end gap-2">
          <Button size="sm" variant="ghost" onClick={() => setStatementOf(p)}>Statement</Button>
          {manage && p.owed > 0 && <Button size="sm" onClick={() => setPaying(p)}>Record payment</Button>}
        </div>
      ),
    },
  ];
  const paymentColumns: Column<Payment>[] = [
    { key: "number", header: "Payment", render: (p) => <span className="font-mono text-xs">{p.paymentNumber}</span> },
    { key: "date", header: "Date", render: (p) => formatDate(p.paidAt) },
    { key: "supplier", header: "Supplier", render: (p) => p.supplier.name },
    { key: "method", header: "Method", render: (p) => <span>{methodLabel(p.method)}{p.reference && <span className="block text-xs text-muted">{p.reference}</span>}</span> },
    { key: "amount", header: "Amount", className: "text-right tabular-nums", render: (p) => <span className={p.voidedAt ? "text-muted line-through" : "font-medium"}>{formatMoney(Number(p.amount))}</span> },
    { key: "status", header: "Status", render: (p) => (p.voidedAt ? <span><Badge tone="danger">Void</Badge><span className="block text-xs text-muted">{p.voidReason}</span></span> : <Badge tone="success">Paid</Badge>) },
    ...(manage
      ? [{ key: "actions", header: "Actions", className: "text-right", render: (p: Payment) => (p.voidedAt ? null : <Button size="sm" variant="ghost" onClick={() => setVoiding(p)}>Void</Button>) }]
      : []),
  ];

  return (
    <>
      <PageHeader title="Supplier payments" description="Still owed = goods received − goods sent back − payments. Goods count with the tax of their purchase order." />
      <Card>
        <CardHeader
          title="What we owe"
          description={payables.data ? `${formatMoney(payables.data.totals.owed)} owed in total${payables.data.totals.credit > 0 ? `, ${formatMoney(payables.data.totals.credit)} credit` : ""}` : undefined}
        />
        <DataTable
          caption="Owed per supplier" columns={payableColumns} rows={payables.data?.items} rowKey={(p) => p.supplierId}
          loading={payables.loading} error={payables.error} onRetry={payables.reload}
          emptyTitle="No suppliers yet" emptyMessage="Add suppliers and receive goods first."
        />
      </Card>
      <Card className="mt-6">
        <CardHeader title="Payment history" />
        <DataTable
          caption="Payment history" columns={paymentColumns} rows={payments.data} rowKey={(p) => p.id}
          loading={payments.loading} error={payments.error} onRetry={payments.reload}
          emptyTitle="No payments yet" emptyMessage="Record a payment from the table above."
          toolbar={
            <div className="sm:w-64">
              <SelectField label="Supplier" value={supplierId} onChange={(e) => setSupplierId(e.target.value)} placeholder="All suppliers" options={(payables.data?.items ?? []).map((p) => ({ value: p.supplierId, label: p.name }))} />
            </div>
          }
        />
      </Card>
      {paying && <PaymentDialog payable={paying} onClose={() => setPaying(null)} onSaved={(n) => { setPaying(null); reload(); toast(`${n} recorded.`); }} />}
      {voiding && <VoidDialog payment={voiding} onClose={() => setVoiding(null)} onSaved={() => { setVoiding(null); reload(); toast("Payment voided. The amount is owed again."); }} />}
      {statementOf && <StatementDialog payable={statementOf} onClose={() => setStatementOf(null)} />}
    </>
  );
}

function PaymentDialog({ payable, onClose, onSaved }: { payable: Payable; onClose: () => void; onSaved: (number: string) => void }) {
  const [form, setForm] = useState({ amount: "", method: "BANK_TRANSFER", reference: "", paidAt: today(), note: "" });
  const [fields, setFields] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (patch: Partial<typeof form>) => setForm((f) => ({ ...f, ...patch }));

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const amount = Number(form.amount);
    if (!(amount > 0)) return setFields({ amount: "Enter an amount above 0." });
    if (amount > payable.owed) return setFields({ amount: `Not more than ${formatMoney(payable.owed)}.` });
    setBusy(true); setError(null); setFields({});
    try {
      const saved = await api<{ paymentNumber: string }>("/finance/payments", {
        method: "POST",
        body: { supplierId: payable.supplierId, amount, method: form.method, reference: form.reference || undefined, paidAt: form.paidAt || undefined, note: form.note || undefined },
      });
      onSaved(saved.paymentNumber);
    } catch (err) {
      setError(errorText(err));
      setFields(err instanceof ApiError ? err.fields : {});
    } finally { setBusy(false); }
  }

  return (
    <Dialog open onClose={onClose} title={`Pay ${payable.name}`} description={`${formatMoney(payable.owed)} is still owed.`}>
      <form onSubmit={(e) => void submit(e)} className="flex flex-col gap-4" noValidate>
        {error && <Alert tone="danger">{error}</Alert>}
        <TextField label="Amount (৳)" type="number" min="0" step="0.01" inputMode="decimal" value={form.amount} onChange={(e) => set({ amount: e.target.value })} error={fields.amount} required data-autofocus />
        <div className="grid gap-3 sm:grid-cols-2">
          <SelectField label="Method" value={form.method} onChange={(e) => set({ method: e.target.value })} options={METHODS} />
          <TextField label="Payment date" type="date" max={today()} value={form.paidAt} onChange={(e) => set({ paidAt: e.target.value })} error={fields.paidAt} />
        </div>
        <TextField label="Reference (optional)" value={form.reference} onChange={(e) => set({ reference: e.target.value })} hint="Cheque number or transaction id." />
        <TextField label="Note (optional)" value={form.note} onChange={(e) => set({ note: e.target.value })} />
        <p className="text-xs text-muted">This only records the payment. No money is sent.</p>
        <div className="flex justify-end gap-2 pt-2">
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button type="submit" loading={busy}>Save payment</Button>
        </div>
      </form>
    </Dialog>
  );
}

function VoidDialog({ payment, onClose, onSaved }: { payment: Payment; onClose: () => void; onSaved: () => void }) {
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (reason.trim().length < 3) return setError("Write why the payment is wrong.");
    setBusy(true); setError(null);
    try {
      await api(`/finance/payments/${payment.id}/void`, { method: "PATCH", body: { reason } });
      onSaved();
    } catch (err) { setError(errorText(err)); } finally { setBusy(false); }
  }
  return (
    <Dialog open onClose={onClose} title={`Void ${payment.paymentNumber}?`} description={`${formatMoney(Number(payment.amount))} to ${payment.supplier.name} will be owed again. The payment stays in the history.`}>
      <form onSubmit={(e) => void submit(e)} className="flex flex-col gap-4" noValidate>
        {error && <Alert tone="danger">{error}</Alert>}
        <TextField label="Reason" value={reason} onChange={(e) => setReason(e.target.value)} required data-autofocus />
        <div className="flex justify-end gap-2 pt-2">
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="danger" loading={busy}>Void payment</Button>
        </div>
      </form>
    </Dialog>
  );
}

function StatementDialog({ payable, onClose }: { payable: Payable; onClose: () => void }) {
  type Statement = { rows: { date: string; type: string; number: string; details: string; charge: number; credit: number; owed: number }[] };
  const query = { supplierId: payable.supplierId };
  const data = useApi<Statement>("/finance/payables/statement", query);
  const columns: Column<Statement["rows"][number]>[] = [
    { key: "date", header: "Date", render: (r) => formatDate(r.date) },
    { key: "type", header: "What", render: (r) => <span>{r.type}<span className="block text-xs text-muted">{r.number} {r.details}</span></span> },
    { key: "change", header: "Change", className: "text-right tabular-nums", render: (r) => (r.charge ? `+${formatMoney(r.charge)}` : `−${formatMoney(r.credit)}`) },
    { key: "owed", header: "Owed after", className: "text-right tabular-nums", render: (r) => `${r.owed < 0 ? "−" : ""}${formatMoney(Math.abs(r.owed))}` },
  ];
  return (
    <Dialog open onClose={onClose} title={`Statement: ${payable.name}`}>
      <DataTable
        caption="Supplier statement" columns={columns} rows={data.data?.rows} rowKey={(r) => r.number} loading={data.loading} error={data.error} onRetry={data.reload}
        emptyTitle="Nothing yet" emptyMessage="Goods receipts, returns and payments appear here."
        toolbar={<ExportButton path="/finance/payables/statement/export" query={query} />}
      />
    </Dialog>
  );
}
