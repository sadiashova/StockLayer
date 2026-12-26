"use client";
import { useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Badge, Card, PageHeader } from "@/components/ui/card";
import { DataTable, type Column } from "@/components/ui/data-table";
import { Dialog } from "@/components/ui/dialog";
import { CheckboxField, TextField } from "@/components/ui/form";
import { useToast } from "@/components/ui/toast";
import { api, ApiError, errorText } from "@/lib/api";
import { useSession } from "@/lib/session";
import { useApi } from "@/lib/use-api";

type Supplier = {
  id: string;
  name: string;
  contactName: string | null;
  email: string | null;
  phone: string | null;
  address: string | null;
  isActive: boolean;
  _count: { purchaseOrders: number };
};

export default function SuppliersPage() {
  const { can } = useSession();
  const toast = useToast();
  const suppliers = useApi<{ items: Supplier[] }>("/procurement/suppliers");
  const [editing, setEditing] = useState<Supplier | "new" | null>(null);

  const columns: Column<Supplier>[] = [
    { key: "name", header: "Supplier", render: (s) => <span className="font-medium">{s.name}</span> },
    { key: "contact", header: "Contact", render: (s) => [s.contactName, s.phone, s.email].filter(Boolean).join(" · ") || "—" },
    { key: "orders", header: "Purchase orders", render: (s) => s._count.purchaseOrders },
    { key: "status", header: "Status", render: (s) => <Badge tone={s.isActive ? "success" : "neutral"}>{s.isActive ? "Active" : "Inactive"}</Badge> },
    {
      key: "actions",
      header: "Actions",
      className: "text-right",
      render: (s) => (can("procurement.manage") ? <Button size="sm" variant="secondary" onClick={() => setEditing(s)}>Edit</Button> : null),
    },
  ];

  return (
    <>
      <PageHeader
        title="Suppliers"
        description="The companies you buy from."
        actions={can("procurement.manage") ? <Button onClick={() => setEditing("new")}>Add supplier</Button> : undefined}
      />
      <Card>
        <DataTable
          caption="Suppliers"
          columns={columns}
          rows={suppliers.data?.items}
          rowKey={(s) => s.id}
          loading={suppliers.loading}
          error={suppliers.error}
          onRetry={suppliers.reload}
          emptyTitle="No suppliers yet"
          emptyMessage="Add a supplier before creating a purchase order."
        />
      </Card>
      {editing && (
        <SupplierDialog
          supplier={editing === "new" ? null : editing}
          onClose={() => setEditing(null)}
          onSaved={(name) => {
            setEditing(null);
            suppliers.reload();
            toast(`${name} saved.`);
          }}
        />
      )}
    </>
  );
}

function SupplierDialog({ supplier, onClose, onSaved }: { supplier: Supplier | null; onClose: () => void; onSaved: (name: string) => void }) {
  const [form, setForm] = useState({
    name: supplier?.name ?? "",
    contactName: supplier?.contactName ?? "",
    phone: supplier?.phone ?? "",
    email: supplier?.email ?? "",
    address: supplier?.address ?? "",
    isActive: supplier?.isActive ?? true,
  });
  const [error, setError] = useState<string | null>(null);
  const [fields, setFields] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setForm((f) => ({ ...f, [k]: k === "isActive" ? e.target.checked : e.target.value }));

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!form.name.trim()) return setFields({ name: "Enter the supplier name." });
    setBusy(true);
    setError(null);
    setFields({});
    const body = {
      name: form.name.trim(),
      contactName: form.contactName || undefined,
      phone: form.phone || undefined,
      email: form.email || undefined,
      address: form.address || undefined,
      ...(supplier ? { isActive: form.isActive } : {}),
    };
    try {
      await api(supplier ? `/procurement/suppliers/${supplier.id}` : "/procurement/suppliers", { method: supplier ? "PATCH" : "POST", body });
      onSaved(body.name);
    } catch (err) {
      setError(errorText(err));
      setFields(err instanceof ApiError ? err.fields : {});
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open onClose={onClose} title={supplier ? `Edit ${supplier.name}` : "Add supplier"}>
      <form onSubmit={(e) => void submit(e)} className="flex flex-col gap-4" noValidate>
        {error && <Alert tone="danger">{error}</Alert>}
        <TextField label="Name" value={form.name} onChange={set("name")} error={fields.name} required data-autofocus />
        <div className="grid gap-3 sm:grid-cols-2">
          <TextField label="Contact person" value={form.contactName} onChange={set("contactName")} />
          <TextField label="Phone" type="tel" value={form.phone} onChange={set("phone")} error={fields.phone} />
        </div>
        <TextField label="Email" type="email" value={form.email} onChange={set("email")} error={fields.email} />
        <TextField label="Address" value={form.address} onChange={set("address")} />
        {supplier && <CheckboxField label="Active" hint="Inactive suppliers cannot get new purchase orders." checked={form.isActive} onChange={set("isActive")} />}
        <div className="flex justify-end gap-2 pt-2">
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button type="submit" loading={busy}>Save</Button>
        </div>
      </form>
    </Dialog>
  );
}
