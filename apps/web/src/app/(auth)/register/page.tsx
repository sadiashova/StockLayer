"use client";

import { useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  BUSINESS_TYPES,
  CURRENCIES,
  DATE_FORMATS,
  DEFAULT_UNITS,
  ORG_DEFAULTS,
  TIMEZONES,
  TRIAL_DAYS,
  registerSchema,
  zodFieldErrors,
  type MeResponse,
} from "@stocklayer/shared";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { CheckboxField, SelectField, TextField } from "@/components/ui/form";
import { api, ApiError } from "@/lib/api";
import { useSession } from "@/lib/session";

const STEPS = ["Organization", "Owner account", "Settings"] as const;
const label = (v: string) => v.charAt(0) + v.slice(1).toLowerCase();
const toOptions = (values: readonly string[], format = (v: string) => v) => values.map((v) => ({ value: v, label: format(v) }));

/**
 * Onboarding wizard (BB-01). Each step is checked with the same Zod rules the
 * API uses, so most mistakes are shown before anything is sent.
 */
export default function RegisterPage() {
  const router = useRouter();
  const { setMe } = useSession();
  const headingRef = useRef<HTMLHeadingElement>(null);
  const [step, setStep] = useState(0);
  const [loading, setLoading] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const [org, setOrg] = useState({ name: "", email: "", businessType: "" });
  const [owner, setOwner] = useState({ name: "", email: "", password: "", confirm: "" });
  const [settings, setSettings] = useState({
    currency: ORG_DEFAULTS.currency as string,
    timezone: ORG_DEFAULTS.timezone as string,
    dateFormat: ORG_DEFAULTS.dateFormat as string,
    defaultUnit: ORG_DEFAULTS.defaultUnit as string,
    taxEnabled: false,
    taxRatePercent: "0",
    pricesIncludeTax: false,
    taxRegistrationNo: "",
  });

  const body = () => ({
    organization: org,
    owner: { name: owner.name, email: owner.email, password: owner.password },
    settings: { ...settings, taxRatePercent: Number(settings.taxRatePercent), taxRegistrationNo: settings.taxRegistrationNo || null },
  });

  function goTo(next: number) {
    setStep(next);
    setFormError(null);
    // Move focus to the step heading so keyboard and screen-reader users know the page changed.
    setTimeout(() => headingRef.current?.focus(), 0);
  }

  function validateStep(index: number): boolean {
    const b = body();
    const result =
      index === 0
        ? registerSchema.shape.organization.safeParse(b.organization)
        : index === 1
          ? registerSchema.shape.owner.safeParse(b.owner)
          : registerSchema.shape.settings.safeParse(b.settings);
    const prefix = ["organization", "owner", "settings"][index];
    const next: Record<string, string> = {};
    if (!result.success) for (const [k, v] of Object.entries(zodFieldErrors(result.error))) next[`${prefix}.${k}`] = v;
    if (index === 1 && owner.password !== owner.confirm) next["owner.confirm"] = "The passwords do not match.";
    setErrors(next);
    return Object.keys(next).length === 0;
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!validateStep(step)) return;
    if (step < STEPS.length - 1) return goTo(step + 1);

    setLoading(true);
    setFormError(null);
    try {
      const me = await api<MeResponse>("/auth/register", { method: "POST", body: body() });
      setMe(me);
      router.replace("/dashboard?welcome=1");
    } catch (err) {
      if (err instanceof ApiError) {
        setErrors(err.fields);
        setFormError(err.message);
        // Send the user back to the step that has the problem.
        const first = Object.keys(err.fields)[0] ?? "";
        if (first.startsWith("organization.")) goTo(0);
        else if (first.startsWith("owner.")) goTo(1);
      } else {
        setFormError("Registration failed. Please try again.");
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <Card className="w-full max-w-xl p-6 sm:p-8">
      <p className="text-sm font-medium text-primary">Start your {TRIAL_DAYS}-day free trial</p>
      <h1 ref={headingRef} tabIndex={-1} className="mt-1 text-2xl font-semibold tracking-tight outline-none">
        {STEPS[step]}
      </h1>

      <ol className="mt-4 grid grid-cols-3 gap-2" aria-label="Registration steps">
        {STEPS.map((name, i) => (
          <li key={name} aria-current={i === step ? "step" : undefined} className="flex flex-col gap-1">
            <span className={"h-1.5 rounded-full " + (i <= step ? "bg-primary" : "bg-surface-2")} />
            <span className={"text-xs " + (i === step ? "font-semibold text-fg" : "text-muted")}>
              {i + 1}. {name}
            </span>
          </li>
        ))}
      </ol>

      {formError && (
        <Alert tone="danger" className="mt-4">
          {formError}
          {formError.includes("Log in") && (
            <>
              {" "}
              <Link href="/login" className="font-medium underline">
                Go to login
              </Link>
            </>
          )}
        </Alert>
      )}

      <form onSubmit={onSubmit} noValidate className="mt-6 flex flex-col gap-4">
        {step === 0 && (
          <>
            <TextField label="Organization name" value={org.name} onChange={(e) => setOrg({ ...org, name: e.target.value })} error={errors["organization.name"]} required autoFocus />
            <TextField
              label="Organization email"
              type="email"
              hint="Used to identify your organization. Each organization needs its own email."
              value={org.email}
              onChange={(e) => setOrg({ ...org, email: e.target.value })}
              error={errors["organization.email"]}
              required
            />
            <SelectField
              label="Business type"
              placeholder="Choose one"
              options={toOptions(BUSINESS_TYPES, label)}
              value={org.businessType}
              onChange={(e) => setOrg({ ...org, businessType: e.target.value })}
              error={errors["organization.businessType"]}
              required
            />
          </>
        )}

        {step === 1 && (
          <>
            <p className="text-sm text-muted">You will be the Owner: you can manage users, settings and the subscription.</p>
            <TextField label="Your name" autoComplete="name" value={owner.name} onChange={(e) => setOwner({ ...owner, name: e.target.value })} error={errors["owner.name"]} required />
            <TextField label="Your email" type="email" autoComplete="email" value={owner.email} onChange={(e) => setOwner({ ...owner, email: e.target.value })} error={errors["owner.email"]} required />
            <TextField
              label="Password"
              type="password"
              autoComplete="new-password"
              hint="At least 10 characters, with a letter and a number."
              value={owner.password}
              onChange={(e) => setOwner({ ...owner, password: e.target.value })}
              error={errors["owner.password"]}
              required
            />
            <TextField label="Confirm password" type="password" autoComplete="new-password" value={owner.confirm} onChange={(e) => setOwner({ ...owner, confirm: e.target.value })} error={errors["owner.confirm"]} required />
          </>
        )}

        {step === 2 && (
          <>
            <p className="text-sm text-muted">You can change these later in Settings.</p>
            <div className="grid gap-4 sm:grid-cols-2">
              <SelectField label="Currency" options={toOptions(CURRENCIES)} value={settings.currency} onChange={(e) => setSettings({ ...settings, currency: e.target.value })} error={errors["settings.currency"]} />
              <SelectField label="Timezone" options={toOptions(TIMEZONES)} value={settings.timezone} onChange={(e) => setSettings({ ...settings, timezone: e.target.value })} error={errors["settings.timezone"]} />
              <SelectField label="Date format" options={toOptions(DATE_FORMATS)} value={settings.dateFormat} onChange={(e) => setSettings({ ...settings, dateFormat: e.target.value })} error={errors["settings.dateFormat"]} />
              <SelectField label="Default unit" options={toOptions(DEFAULT_UNITS)} value={settings.defaultUnit} onChange={(e) => setSettings({ ...settings, defaultUnit: e.target.value })} error={errors["settings.defaultUnit"]} />
            </div>
            <fieldset className="flex flex-col gap-3 rounded-lg border border-border p-4">
              <legend className="px-1 text-sm font-medium">Tax</legend>
              <CheckboxField label="Charge tax (VAT)" checked={settings.taxEnabled} onChange={(e) => setSettings({ ...settings, taxEnabled: e.target.checked, taxRatePercent: e.target.checked ? settings.taxRatePercent : "0" })} />
              {settings.taxEnabled && (
                <div className="grid gap-4 sm:grid-cols-2">
                  <TextField label="Tax rate (%)" type="number" inputMode="decimal" min={0} max={100} step="0.01" value={settings.taxRatePercent} onChange={(e) => setSettings({ ...settings, taxRatePercent: e.target.value })} error={errors["settings.taxRatePercent"]} />
                  <TextField label="Tax registration no. (optional)" value={settings.taxRegistrationNo} onChange={(e) => setSettings({ ...settings, taxRegistrationNo: e.target.value })} error={errors["settings.taxRegistrationNo"]} />
                  <CheckboxField label="Prices already include tax" checked={settings.pricesIncludeTax} onChange={(e) => setSettings({ ...settings, pricesIncludeTax: e.target.checked })} />
                </div>
              )}
            </fieldset>
          </>
        )}

        <div className="mt-2 flex flex-col-reverse gap-2 sm:flex-row sm:justify-between">
          {step > 0 ? (
            <Button variant="secondary" onClick={() => goTo(step - 1)} disabled={loading}>
              Back
            </Button>
          ) : (
            <span />
          )}
          <Button type="submit" loading={loading}>
            {step < STEPS.length - 1 ? "Continue" : "Create organization"}
          </Button>
        </div>
      </form>

      <p className="mt-6 text-center text-sm text-muted">
        Already have an account?{" "}
        <Link href="/login" className="font-medium text-primary hover:underline">
          Log in
        </Link>
      </p>
    </Card>
  );
}
