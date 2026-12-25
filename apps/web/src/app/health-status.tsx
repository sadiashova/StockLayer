"use client";

import { useEffect, useState } from "react";

type State =
  | { kind: "loading" }
  | { kind: "ok"; database: string; timestamp: string }
  | { kind: "error"; message: string };

/** Calls GET /api/v1/health through the Next.js proxy and shows the result. */
export function HealthStatus() {
  const [state, setState] = useState<State>({ kind: "loading" });

  useEffect(() => {
    let cancelled = false;
    fetch("/api/v1/health", { cache: "no-store" })
      .then(async (res) => {
        const body = await res.json().catch(() => null);
        if (cancelled) return;
        if (res.ok && body) {
          setState({ kind: "ok", database: body.database, timestamp: body.timestamp });
        } else if (body?.database === "down") {
          setState({ kind: "error", message: "The API is running, but it cannot reach the database. Check DATABASE_URL in .env." });
        } else {
          setState({ kind: "error", message: `The API answered with status ${res.status}.` });
        }
      })
      .catch(() => {
        if (!cancelled) setState({ kind: "error", message: "Cannot reach the API. Is it running on port 4000?" });
      });
    return () => {
      cancelled = true;
    };
  }, []);

  if (state.kind === "loading") {
    return <div className="h-20 animate-pulse rounded-lg bg-black/10 dark:bg-white/10" aria-label="Checking API status" />;
  }

  if (state.kind === "error") {
    return (
      <div role="alert" className="rounded-lg border border-red-500/40 bg-red-500/10 p-4">
        <p className="font-medium">Not working yet</p>
        <p className="mt-1 text-sm">{state.message}</p>
      </div>
    );
  }

  return (
    <div role="status" className="rounded-lg border border-green-600/40 bg-green-600/10 p-4">
      <p className="font-medium">API: OK · Database: {state.database}</p>
      <p className="mt-1 text-sm opacity-70">Checked at {new Date(state.timestamp).toLocaleString()}</p>
    </div>
  );
}
