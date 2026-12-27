"use client";

import { useState } from "react";
import type { ReportCell, ReportColumn, ReportRow, ReportTable } from "@stocklayer/shared";
import { ExportButton } from "@/components/export-button";
import { Card, CardHeader } from "@/components/ui/card";
import { DataTable, type Column } from "@/components/ui/data-table";
import { SelectField, TextField } from "@/components/ui/form";
import { formatDate, formatDateTime } from "@/lib/format";
import { useApi } from "@/lib/use-api";

export type ReportFilterField =
  | { kind: "dates" }
  | { kind: "warehouse" }
  | { kind: "select"; name: string; label: string; initial: string; options: { value: string; label: string }[] };

export interface ReportDefinition {
  key: string;
  label: string;
  description: string;
  /** API path of the report; the CSV file is `${path}/export` with the same filters. */
  path: string;
  filters: ReportFilterField[];
  empty: string;
}

const PAGE = 50;

/** One screen for every report: the columns, notes and totals come from the API, as in the CSV file. */
export function ReportView({ report }: { report: ReportDefinition }) {
  const [values, setValues] = useState<Record<string, string>>(() =>
    Object.fromEntries(report.filters.flatMap((f) => (f.kind === "select" ? [[f.name, f.initial]] : []))),
  );
  const [page, setPage] = useState(1);
  const hasWarehouse = report.filters.some((f) => f.kind === "warehouse");
  const warehouses = useApi<{ id: string; name: string }[]>(hasWarehouse ? "/inventory/warehouses" : null);
  const badDates = Boolean(values.from && values.to && values.from > values.to);
  const data = useApi<ReportTable>(badDates ? null : report.path, values);
  const set = (name: string, value: string) => { setValues((v) => ({ ...v, [name]: value })); setPage(1); };

  const table = badDates ? undefined : data.data;
  const rows = badDates ? [] : table?.rows;
  const columns: Column<ReportRow>[] = (table?.columns ?? []).map((c) => ({
    key: c.key,
    header: c.label,
    className: isNumeric(c) ? "text-right tabular-nums" : undefined,
    render: (r) => formatCell(r[c.key], c, table!.currency),
  }));

  return (
    <Card>
      <CardHeader title={table?.title ?? report.label} description={report.description} />
      <DataTable
        caption={report.label}
        columns={columns}
        rows={rows?.slice((page - 1) * PAGE, page * PAGE)}
        rowKey={(r) => String(rows!.indexOf(r))}
        total={rows?.length}
        page={page}
        pageSize={PAGE}
        onPageChange={(rows?.length ?? 0) > PAGE ? setPage : undefined}
        loading={data.loading}
        error={data.error}
        onRetry={data.reload}
        emptyTitle={badDates ? "Choose a valid date range" : "Nothing to show"}
        emptyMessage={badDates ? '"From" must be on or before "To".' : report.empty}
        toolbar={
          <>
            {report.filters.map((f) =>
              f.kind === "dates" ? (
                <div key="dates" className="flex flex-col gap-3 sm:flex-row">
                  <div className="sm:w-40"><TextField label="From" type="date" value={values.from ?? ""} onChange={(e) => set("from", e.target.value)} /></div>
                  <div className="sm:w-40"><TextField label="To" type="date" value={values.to ?? ""} onChange={(e) => set("to", e.target.value)} /></div>
                </div>
              ) : f.kind === "warehouse" ? (
                <div key="warehouse" className="sm:w-56">
                  <SelectField label="Warehouse" value={values.warehouseId ?? ""} onChange={(e) => set("warehouseId", e.target.value)} placeholder="All warehouses" options={(warehouses.data ?? []).map((w) => ({ value: w.id, label: w.name }))} />
                </div>
              ) : (
                <div key={f.name} className="sm:w-52">
                  <SelectField label={f.label} value={values[f.name] ?? f.initial} onChange={(e) => set(f.name, e.target.value)} options={f.options} />
                </div>
              ),
            )}
            <ExportButton path={`${report.path}/export`} query={values} disabled={badDates} />
          </>
        }
      />
      {table?.totals && rows && rows.length > 0 && (
        <dl className="mt-4 flex flex-wrap gap-x-8 gap-y-2 border-t border-border pt-4 text-sm" aria-label="Totals">
          {table.columns.filter((c) => table.totals![c.key] !== undefined && table.totals![c.key] !== null).map((c) => (
            <div key={c.key}>
              <dt className="text-xs text-muted">Total: {c.label}</dt>
              <dd className="font-semibold tabular-nums">{formatCell(table.totals![c.key], c, table.currency)}</dd>
            </div>
          ))}
        </dl>
      )}
      {table && table.notes.length > 0 && (
        <ul className="mt-4 list-disc space-y-1 pl-5 text-xs text-muted">
          {table.notes.map((n) => <li key={n}>{n}</li>)}
        </ul>
      )}
    </Card>
  );
}

/** Buttons to choose a report, and the chosen report below. */
export function ReportCenter({ reports }: { reports: ReportDefinition[] }) {
  const [key, setKey] = useState(reports[0]?.key ?? "");
  const report = reports.find((r) => r.key === key) ?? reports[0];
  if (!report) return null;
  return (
    <div className="flex flex-col gap-4">
      <div role="group" aria-label="Choose a report" className="flex flex-wrap gap-2">
        {reports.map((r) => (
          <button
            key={r.key}
            type="button"
            aria-pressed={r.key === report.key}
            onClick={() => setKey(r.key)}
            className={"rounded-full border px-3 py-1.5 text-sm font-medium " + (r.key === report.key ? "border-primary bg-primary text-primary-fg" : "border-border bg-surface hover:bg-surface-2")}
          >
            {r.label}
          </button>
        ))}
      </div>
      <ReportView key={report.key} report={report} />
    </div>
  );
}

const isNumeric = (c: ReportColumn) => c.type === "number" || c.type === "money" || c.type === "percent";

function formatCell(value: ReportCell | undefined, column: ReportColumn, currency: string): string {
  if (value === null || value === undefined || value === "") return "—";
  if (column.type === "date") return formatDate(String(value));
  if (column.type === "datetime") return formatDateTime(String(value));
  if (typeof value !== "number") return value;
  if (column.type === "money") {
    const amount = Math.abs(value).toLocaleString("en-US", { maximumFractionDigits: 2 });
    return `${value < 0 ? "-" : ""}${currency === "BDT" ? "৳" : `${currency} `}${amount}`;
  }
  return value.toLocaleString("en-US", { maximumFractionDigits: 2 }) + (column.type === "percent" ? "%" : "");
}
