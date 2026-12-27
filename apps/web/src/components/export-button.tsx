"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { apiUrl, ApiError } from "@/lib/api";
import type { ApiErrorBody } from "@stocklayer/shared";

/** Downloads a report as CSV with the filters that are on the screen now. */
export function ExportButton({ path, query, label = "Export CSV", disabled }: { path: string; query?: Record<string, string | undefined>; label?: string; disabled?: boolean }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);

  async function download() {
    setBusy(true);
    try {
      const res = await fetch(apiUrl(path, query), { credentials: "same-origin" });
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as ApiErrorBody | null;
        throw new ApiError(res.status, body?.error?.code ?? "HTTP_ERROR", body?.error?.message ?? "Could not export the report.");
      }
      const name = /filename="([^"]+)"/.exec(res.headers.get("content-disposition") ?? "")?.[1] ?? "report.csv";
      const url = URL.createObjectURL(await res.blob());
      const a = document.createElement("a");
      a.href = url;
      a.download = name;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
      toast("Report downloaded.");
    } catch (err) {
      toast(err instanceof ApiError ? err.message : "Could not export the report.", "danger");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Button variant="secondary" onClick={() => void download()} loading={busy} disabled={disabled}>
      {label}
    </Button>
  );
}
