"use client";

import { useId, type ReactNode } from "react";
import { cn } from "@/lib/cn";
import { Button } from "./button";
import { EmptyState, ErrorState, LoadingState } from "./states";

export interface Column<T> {
  /** Unique column id; also the sort field sent to the API when `sortable`. */
  key: string;
  header: string;
  render: (row: T) => ReactNode;
  sortable?: boolean;
  className?: string;
  /** Hide this column in the small-screen card view (e.g. action buttons already shown). */
  hideOnMobile?: boolean;
}

export interface DataTableProps<T> {
  /** Accessible name of the table, e.g. "Users". */
  caption: string;
  columns: Column<T>[];
  rows: T[] | undefined;
  rowKey: (row: T) => string;
  total?: number;
  page?: number;
  pageSize?: number;
  onPageChange?: (page: number) => void;
  sort?: string;
  dir?: "asc" | "desc";
  onSortChange?: (sort: string, dir: "asc" | "desc") => void;
  loading?: boolean;
  error?: string | null;
  onRetry?: () => void;
  /** Search box, filters and buttons shown above the table. */
  toolbar?: ReactNode;
  emptyTitle?: string;
  emptyMessage?: ReactNode;
  emptyAction?: ReactNode;
}

/**
 * Shared table for every list page (users, audit log, and Members 2 and 3's lists).
 * Server-side search / filter / sort / pagination: the page keeps the query
 * state and passes it to the API; this component only shows it.
 *
 * - Sortable headers are buttons with aria-sort, so they work with the keyboard.
 * - On small screens rows become cards (no sideways scrolling).
 * - Loading, error and empty states are built in.
 */
export function DataTable<T>({
  caption, columns, rows, rowKey, total = 0, page = 1, pageSize = 20, onPageChange,
  sort, dir = "asc", onSortChange, loading, error, onRetry, toolbar,
  emptyTitle = "Nothing here yet", emptyMessage, emptyAction,
}: DataTableProps<T>) {
  const captionId = useId();
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const from = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const to = Math.min(total, page * pageSize);

  let body: ReactNode;
  if (error) body = <ErrorState message={error} onRetry={onRetry} />;
  else if (!rows) body = <LoadingState label={`Loading ${caption.toLowerCase()}`} />;
  else if (rows.length === 0) body = <EmptyState title={emptyTitle} message={emptyMessage} action={emptyAction} />;
  else
    body = (
      <>
        {/* Desktop / tablet: a real table */}
        <div className="hidden overflow-x-auto rounded-lg border border-border md:block">
          <table className="w-full text-left text-sm" aria-labelledby={captionId} aria-busy={loading || undefined}>
            <thead className="bg-surface-2 text-xs uppercase tracking-wide text-muted">
              <tr>
                {columns.map((c) => {
                  const active = sort === c.key;
                  return (
                    <th
                      key={c.key}
                      scope="col"
                      className={cn("px-4 py-3 font-medium", c.className)}
                      aria-sort={c.sortable ? (active ? (dir === "asc" ? "ascending" : "descending") : "none") : undefined}
                    >
                      {c.sortable && onSortChange ? (
                        <button
                          type="button"
                          className="inline-flex items-center gap-1 uppercase hover:text-fg"
                          onClick={() => onSortChange(c.key, active && dir === "asc" ? "desc" : "asc")}
                        >
                          {c.header}
                          <span aria-hidden="true">{active ? (dir === "asc" ? "▲" : "▼") : "↕"}</span>
                        </button>
                      ) : (
                        c.header
                      )}
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody className={cn("divide-y divide-border", loading && "opacity-60")}>
              {rows.map((row) => (
                <tr key={rowKey(row)} className="hover:bg-surface-2/60">
                  {columns.map((c) => (
                    <td key={c.key} className={cn("px-4 py-3 align-middle", c.className)}>
                      {c.render(row)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {/* Phone: one card per row */}
        <ul className={cn("flex flex-col gap-3 md:hidden", loading && "opacity-60")} aria-label={caption}>
          {rows.map((row) => (
            <li key={rowKey(row)} className="rounded-lg border border-border bg-surface p-4">
              <dl className="grid grid-cols-[minmax(0,7rem)_1fr] gap-x-3 gap-y-2 text-sm">
                {columns
                  .filter((c) => !c.hideOnMobile)
                  .map((c) => (
                    <div key={c.key} className="contents">
                      <dt className="text-muted">{c.header}</dt>
                      <dd className="min-w-0 break-words">{c.render(row)}</dd>
                    </div>
                  ))}
              </dl>
            </li>
          ))}
        </ul>
      </>
    );

  return (
    <div className="flex flex-col gap-4">
      <h2 id={captionId} className="sr-only">
        {caption}
      </h2>
      {toolbar && <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-end">{toolbar}</div>}
      {onSortChange && (
        <div className="md:hidden">
          <label className="flex items-center gap-2 text-sm">
            <span className="text-muted">Sort by</span>
            <select
              className="h-9 rounded-md border border-border bg-surface px-2"
              value={`${sort ?? ""}:${dir}`}
              onChange={(e) => {
                const [s, d] = e.target.value.split(":");
                onSortChange(s!, d as "asc" | "desc");
              }}
            >
              {columns
                .filter((c) => c.sortable)
                .flatMap((c) => [
                  <option key={`${c.key}:asc`} value={`${c.key}:asc`}>{`${c.header} (A→Z / oldest)`}</option>,
                  <option key={`${c.key}:desc`} value={`${c.key}:desc`}>{`${c.header} (Z→A / newest)`}</option>,
                ])}
            </select>
          </label>
        </div>
      )}
      {body}
      {rows && rows.length > 0 && onPageChange && (
        <nav className="flex flex-wrap items-center justify-between gap-3 text-sm" aria-label={`${caption} pages`}>
          <p className="text-muted" aria-live="polite">
            Showing {from}–{to} of {total}
          </p>
          <div className="flex items-center gap-2">
            <Button variant="secondary" size="sm" disabled={page <= 1 || loading} onClick={() => onPageChange(page - 1)}>
              Previous
            </Button>
            <span>
              Page {page} of {pages}
            </span>
            <Button variant="secondary" size="sm" disabled={page >= pages || loading} onClick={() => onPageChange(page + 1)}>
              Next
            </Button>
          </div>
        </nav>
      )}
    </div>
  );
}

/** Search input for a DataTable toolbar. */
export function SearchBox({ value, onChange, label = "Search", placeholder }: { value: string; onChange: (v: string) => void; label?: string; placeholder?: string }) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1.5 sm:w-64">
      <label htmlFor={id} className="text-sm font-medium">
        {label}
      </label>
      <input
        id={id}
        type="search"
        value={value}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
        className="h-10 rounded-md border border-border bg-surface px-3 text-sm"
      />
    </div>
  );
}
