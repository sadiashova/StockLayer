"use client";

import { useState } from "react";
import { dashboardQuerySchema, zodFieldErrors, type DashboardPeriod, type DashboardRange } from "@stocklayer/shared";
import { SelectField, TextField } from "@/components/ui/form";
import { formatDate } from "@/lib/format";

export type PeriodValue = { range: DashboardRange; from?: string; to?: string };

const OPTIONS: { value: DashboardRange; label: string }[] = [
  { value: "today", label: "Today" },
  { value: "7d", label: "Last 7 days" },
  { value: "30d", label: "Last 30 days" },
  { value: "month", label: "This month" },
  { value: "custom", label: "Custom range" },
];

/** Date filter of the dashboard. `onChange` is only called with a complete and valid period. */
export function PeriodFilter({ value, period, onChange }: { value: PeriodValue; period: DashboardPeriod; onChange: (value: PeriodValue) => void }) {
  const [draft, setDraft] = useState<PeriodValue>(value);
  const parsed = dashboardQuerySchema.safeParse({ ...draft, from: draft.from || undefined, to: draft.to || undefined });
  const errors = parsed.success ? {} : zodFieldErrors(parsed.error);

  function update(next: PeriodValue) {
    setDraft(next);
    const ok = dashboardQuerySchema.safeParse({ ...next, from: next.from || undefined, to: next.to || undefined });
    if (ok.success) onChange(next.range === "custom" ? next : { range: next.range });
  }

  return (
    <div>
      <div className="flex flex-wrap items-start gap-3">
        <div className="w-44">
          <SelectField
            label="Period"
            options={OPTIONS}
            value={draft.range}
            // A custom range starts from the days that are on the screen now.
            onChange={(e) => update(e.target.value === "custom" ? { range: "custom", from: period.from, to: period.to } : { range: e.target.value as DashboardRange })}
          />
        </div>
        {draft.range === "custom" && (
          <>
            <div className="w-44">
              <TextField label="From" type="date" value={draft.from ?? ""} onChange={(e) => update({ ...draft, from: e.target.value })} error={errors.from} />
            </div>
            <div className="w-44">
              <TextField label="To" type="date" value={draft.to ?? ""} onChange={(e) => update({ ...draft, to: e.target.value })} error={errors.to} />
            </div>
          </>
        )}
      </div>
      <p className="mt-2 text-xs text-muted" role="status">
        Showing {period.from === period.to ? day(period.from) : `${day(period.from)} to ${day(period.to)}`} ({period.timezone})
      </p>
    </div>
  );
}

/** A calendar day has no timezone of its own, so it is formatted in UTC. */
const day = (d: string) => formatDate(`${d}T00:00:00Z`, "UTC");
