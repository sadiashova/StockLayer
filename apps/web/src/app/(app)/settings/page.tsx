"use client";

import { useState } from "react";
import {
  CURRENCIES, DATE_FORMATS, DEFAULT_UNITS, TIMEZONES, updateOrganizationSchema, zodFieldErrors,
  type OrganizationResponse,
} from "@stocklayer/shared";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, PageHeader } from "@/components/ui/card";
import { CheckboxField, SelectField, TextField } from "@/components/ui/form";
import { ErrorState, LoadingState } from "@/components/ui/states";
import { useToast } from "@/components/ui/toast";
import { api, ApiError } from "@/lib/api";
import { formatDate } from "@/lib/format";
import { useSession } from "@/lib/session";
import { useApi } from "@/lib/use-api";

const toOptions = (values: readonly string[]) => values.map((v) => ({ value: v, label: v }));

export default function SettingsPage() {
  const { data, error, reload, setData } = useApi<OrganizationResponse>("/organization");
  if (error) return <ErrorState message={error} onRetry={reload} />;
  if (!data) return <LoadingState rows={6} label="Loading settings" />;
  // key: after saving, the form restarts from the saved values.
  return <SettingsForm key={JSON.stringify(data)} data={data} onSaved={setData} />;
}

function SettingsForm({ data, onSaved }: { data: OrganizationResponse; onSaved: (o: OrganizationResponse) => void }) {
  const { can, refresh } = useSession();
  const toast = useToast();
  const [name, setName] = useState(data.name);
  const [s, setS] = useState(data.settings);
  const [rate, setRate] = useState(String(data.settings.taxRatePercent));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const editable = can("org.settings.update");

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const body = { name, settings: { ...s, taxRatePercent: Number(rate), taxRegistrationNo: s.taxRegistrationNo || null } };
    const parsed = updateOrganizationSchema.safeParse(body);
    if (!parsed.success) {
      setErrors(zodFieldErrors(parsed.error));
      return;
    }
    setErrors({});
    setFormError(null);
    setBusy(true);
    try {
      onSaved(await api<OrganizationResponse>("/organization", { method: "PATCH", body: parsed.data }));
      toast("Settings saved.");
      void refresh(); // organization name in the header
    } catch (err) {
      if (err instanceof ApiError) {
        setErrors(err.fields);
        setFormError(err.message);
      } else setFormError("Something went wrong.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <PageHeader title="Organization settings" description={editable ? "Changes apply to everyone in your organization." : "You can view these settings. Ask an Owner or Admin to change them."} />
      <form onSubmit={(e) => void save(e)} noValidate className="flex max-w-3xl flex-col gap-6">
        {formError && <Alert tone="danger">{formError}</Alert>}
        <fieldset disabled={!editable || busy} className="flex flex-col gap-6">
          <Card>
            <CardHeader title="Organization" description={`Registered ${formatDate(data.createdAt)} · ${data.email} · ${data.businessType.toLowerCase()}`} />
            <TextField label="Organization name" value={name} onChange={(e) => setName(e.target.value)} error={errors.name} required />
          </Card>
          <Card>
            <CardHeader title="Regional settings" />
            <div className="grid gap-4 sm:grid-cols-2">
              <SelectField label="Currency" options={toOptions(CURRENCIES)} value={s.currency} onChange={(e) => setS({ ...s, currency: e.target.value })} error={errors["settings.currency"]} />
              <SelectField label="Timezone" options={toOptions(TIMEZONES)} value={s.timezone} onChange={(e) => setS({ ...s, timezone: e.target.value })} error={errors["settings.timezone"]} />
              <SelectField label="Date format" options={toOptions(DATE_FORMATS)} value={s.dateFormat} onChange={(e) => setS({ ...s, dateFormat: e.target.value })} error={errors["settings.dateFormat"]} />
              <SelectField label="Default unit" options={toOptions(DEFAULT_UNITS)} value={s.defaultUnit} onChange={(e) => setS({ ...s, defaultUnit: e.target.value })} error={errors["settings.defaultUnit"]} />
            </div>
          </Card>
          <Card>
            <CardHeader title="Tax (VAT)" />
            <div className="flex flex-col gap-4">
              <CheckboxField label="Charge tax (VAT)" checked={s.taxEnabled} onChange={(e) => { setS({ ...s, taxEnabled: e.target.checked }); if (!e.target.checked) setRate("0"); }} />
              {s.taxEnabled && (
                <div className="grid gap-4 sm:grid-cols-2">
                  <TextField label="Tax rate (%)" type="number" inputMode="decimal" min={0} max={100} step="0.01" value={rate} onChange={(e) => setRate(e.target.value)} error={errors["settings.taxRatePercent"]} />
                  <TextField label="Tax registration no. (optional)" value={s.taxRegistrationNo ?? ""} onChange={(e) => setS({ ...s, taxRegistrationNo: e.target.value })} error={errors["settings.taxRegistrationNo"]} />
                  <CheckboxField label="Prices already include tax" checked={s.pricesIncludeTax} onChange={(e) => setS({ ...s, pricesIncludeTax: e.target.checked })} />
                </div>
              )}
            </div>
          </Card>
        </fieldset>
        {editable && (
          <div>
            <Button type="submit" loading={busy}>
              Save settings
            </Button>
          </div>
        )}
      </form>
    </>
  );
}
