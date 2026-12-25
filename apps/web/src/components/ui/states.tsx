import type { ReactNode } from "react";
import { Button } from "./button";
import { Skeleton } from "./spinner";

/** Shown when a list or widget has no data yet. Always says what to do next. */
export function EmptyState({ title, message, action }: { title: string; message?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-border px-6 py-10 text-center">
      <p className="font-medium">{title}</p>
      {message && <p className="max-w-md text-sm text-muted">{message}</p>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}

/** Shown when loading failed. Offers a retry and shows the request id for support. */
export function ErrorState({
  message,
  onRetry,
  requestId,
}: {
  message: string;
  onRetry?: () => void;
  requestId?: string;
}) {
  return (
    <div role="alert" className="flex flex-col items-center justify-center gap-2 rounded-lg border border-danger/40 bg-danger-bg px-6 py-8 text-center">
      <p className="font-medium text-danger">Could not load this</p>
      <p className="max-w-md text-sm">{message}</p>
      {requestId && <p className="text-xs text-muted">Request id: {requestId}</p>}
      {onRetry && (
        <Button variant="secondary" size="sm" onClick={onRetry} className="mt-2">
          Try again
        </Button>
      )}
    </div>
  );
}

/** Loading skeleton rows (screen readers hear "Loading"). */
export function LoadingState({ rows = 5, label = "Loading" }: { rows?: number; label?: string }) {
  return (
    <div role="status" aria-live="polite" className="flex flex-col gap-2">
      <span className="sr-only">{label}…</span>
      {Array.from({ length: rows }, (_, i) => (
        <Skeleton key={i} className="h-10 w-full" />
      ))}
    </div>
  );
}
