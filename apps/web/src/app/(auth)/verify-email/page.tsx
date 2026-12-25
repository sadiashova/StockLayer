"use client";

import { Suspense, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Alert } from "@/components/ui/alert";
import { Card } from "@/components/ui/card";
import { Spinner } from "@/components/ui/spinner";
import { api, ApiError } from "@/lib/api";

type State = { kind: "working" } | { kind: "done" } | { kind: "error"; message: string };

function Verify() {
  const token = useSearchParams().get("token") ?? "";
  const [state, setState] = useState<State>(token ? { kind: "working" } : { kind: "error", message: "This page needs the link from the verification email." });
  const started = useRef(false);

  useEffect(() => {
    if (!token || started.current) return;
    started.current = true; // the link works once; do not send it twice in development
    api("/auth/verify-email/confirm", { method: "POST", body: { token } })
      .then(() => setState({ kind: "done" }))
      .catch((err: unknown) => setState({ kind: "error", message: err instanceof ApiError ? err.message : "Something went wrong." }));
  }, [token]);

  return (
    <Card className="w-full max-w-md p-6 sm:p-8">
      <h1 className="text-2xl font-semibold tracking-tight">Email verification</h1>
      {state.kind === "working" && (
        <p className="mt-4 flex items-center gap-2 text-sm" role="status"><Spinner className="h-4 w-4" /> Checking your link…</p>
      )}
      {state.kind === "done" && <Alert tone="success" className="mt-4" title="Your email address is verified">Thank you.</Alert>}
      {state.kind === "error" && <Alert tone="danger" className="mt-4">{state.message}</Alert>}
      <p className="mt-6 text-center text-sm">
        <Link href="/dashboard" className="font-medium text-primary underline">Go to StockLayer</Link>
      </p>
    </Card>
  );
}

export default function VerifyEmailPage() {
  return (
    <Suspense>
      <Verify />
    </Suspense>
  );
}
