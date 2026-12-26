import type { ReportCell, ReportColumnType, ReportTable } from '@stocklayer/shared';

/**
 * A text cell that starts with one of these is read as a FORMULA by Excel, LibreOffice and
 * Google Sheets ("CSV injection"). Leading spaces are ignored by some of them, so we look
 * at the first character after the spaces. Tab and line breaks are dangerous themselves.
 */
const FORMULA_START = /^(?:[\t\r\n]|\s*[=+\-@\uFF1D\uFF0B\uFF0D\uFF20])/;

/** Makes text safe: the leading apostrophe tells a spreadsheet "this is text". */
export function neutralizeFormula(text: string): string {
  return FORMULA_START.test(text) ? `'${text}` : text;
}

/** Numbers stay numbers (also negative ones); only text can carry a formula. */
export function csvCell(value: ReportCell | undefined): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'number') return Number.isFinite(value) ? String(value) : '';
  const safe = neutralizeFormula(value);
  return /[",\r\n;\t]/.test(safe) || safe !== safe.trim() ? `"${safe.replaceAll('"', '""')}"` : safe;
}

const DHAKA_OFFSET_MS = 6 * 3_600_000;

/** "2026-12-27 14:05:09" in Asia/Dhaka (UTC+6, no daylight saving). */
export function dhakaDateTime(value: string | Date): string {
  return new Date(new Date(value).getTime() + DHAKA_OFFSET_MS).toISOString().slice(0, 19).replace('T', ' ');
}

function display(value: ReportCell | undefined, type: ReportColumnType): ReportCell | undefined {
  if (typeof value !== 'string' || !value) return value;
  if (type === 'datetime') return dhakaDateTime(value);
  if (type === 'date') return dhakaDateTime(value).slice(0, 10);
  return value;
}

/** The whole file: what it is, when it was made, with which filters, then the table. */
export function toCsv(report: ReportTable): string {
  const lines: ReportCell[][] = [
    ['Report', report.title],
    ['Organization', report.organization],
    ['Generated at (Asia/Dhaka)', dhakaDateTime(report.generatedAt)],
    ['Currency', report.currency],
    ...(report.filters.length ? report.filters.map((f) => [`Filter: ${f.label}`, f.value]) : [['Filters', 'none']]),
    ...report.notes.map((n) => ['Note', n]),
    [],
    report.columns.map((c) => c.label),
    ...report.rows.map((row) => report.columns.map((c) => display(row[c.key], c.type) ?? null)),
  ];
  if (report.totals) lines.push(report.columns.map((c, i) => report.totals![c.key] ?? (i === 0 ? 'Total' : null)));
  // The BOM makes Excel read Bangla text as UTF-8.
  return `\uFEFF${lines.map((cells) => cells.map(csvCell).join(',')).join('\r\n')}\r\n`;
}
