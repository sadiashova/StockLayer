"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { passwordResetRequestSchema } from "@stocklayer/shared";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { TextField } from "@/components/ui/form";
import { api, ApiError } from "@/lib/api";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string | undefined>();
  const [failed, setFailed] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const [loading, setLoading] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    const parsed = passwordResetRequestSchema.safeParse({ email });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message);
      return;
    }
    setError(undefined);
    setLoading(true);
    try {
      await api("/auth/password-reset/request", { method: "POST", body: parsed.data });
      setSent(true);
    } catch (err) {
      setFailed(err instanceof ApiError ? err.message : "Something went wrong.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <Card className="w-full max-w-md p-6 sm:p-8">
      <h1 className="text-2xl font-semibold tracking-tight">Forgot your password?</h1>
      {sent ? (
        <Alert tone="success" className="mt-4" title="Check your email">
          If an active account uses this address, we sent a link to choose a new password. It works for 1 hour.
          (Demo: no real email is sent; the link is printed in the API console.)
        </Alert>
      ) : (
        <>
          <p className="mt-1 text-sm text-muted">Enter your email and we will send you a reset link.</p>
          {failed && <Alert tone="danger" className="mt-4">{failed}</Alert>}
          <form onSubmit={onSubmit} noValidate className="mt-6 flex flex-col gap-4">
            <TextField label="Email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} error={error} required autoFocus />
            <Button type="submit" loading={loading}>Send reset link</Button>
          </form>
        </>
      )}
      <p className="mt-6 text-center text-sm text-muted">
        <Link href="/login" className="font-medium text-primary underline">Back to log in</Link>
      </p>
    </Card>
  );
}
