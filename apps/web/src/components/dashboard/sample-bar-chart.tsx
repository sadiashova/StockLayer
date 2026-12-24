"use client";

import { useId, useState } from "react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

/**
 * One-series bar chart (no legend needed: the widget title says what is plotted).
 * Thin bars with a rounded data-end, recessive grid, hover tooltip, and a
 * "view as table" toggle so the numbers are never chart-only.
 */
export function SimpleBarChart({
  data,
  valueLabel,
  format = (v) => v.toLocaleString("en-US"),
}: {
  data: { label: string; value: number }[];
  valueLabel: string;
  format?: (v: number) => string;
}) {
  const [asTable, setAsTable] = useState(false);
  const tableId = useId();
  return (
    <div>
      <div className="mb-2 flex justify-end">
        <button type="button" className="text-xs font-medium text-primary underline" aria-controls={tableId} aria-expanded={asTable} onClick={() => setAsTable((v) => !v)}>
          {asTable ? "View as chart" : "View as table"}
        </button>
      </div>
      {asTable ? (
        <table id={tableId} className="w-full text-sm">
          <thead className="text-left text-xs text-muted">
            <tr>
              <th scope="col" className="py-1 font-medium">Name</th>
              <th scope="col" className="py-1 text-right font-medium">{valueLabel}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {data.map((d) => (
              <tr key={d.label}>
                <td className="py-1.5">{d.label}</td>
                <td className="py-1.5 text-right tabular-nums">{format(d.value)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <div className="h-52" role="img" aria-label={`${valueLabel}: ${data.map((d) => `${d.label} ${format(d.value)}`).join(", ")}`}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }} barCategoryGap="30%">
              <CartesianGrid vertical={false} stroke="var(--border)" strokeWidth={1} />
              <XAxis dataKey="label" tickLine={false} axisLine={{ stroke: "var(--border)" }} tick={{ fill: "var(--muted)", fontSize: 12 }} />
              <YAxis tickLine={false} axisLine={false} width={56} tick={{ fill: "var(--muted)", fontSize: 12 }} tickFormatter={(v: number) => (v >= 10_000 ? `${Math.round(v / 1000)}K` : v.toLocaleString("en-US"))} />
              <Tooltip
                cursor={{ fill: "var(--surface-2)" }}
                formatter={(v) => [format(Number(v)), valueLabel]}
                contentStyle={{ background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 8, color: "var(--text)" }}
                labelStyle={{ color: "var(--text)" }}
              />
              <Bar dataKey="value" fill="var(--primary)" maxBarSize={24} radius={[4, 4, 0, 0]} isAnimationActive={false} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
    </div>
  );
}
