"use client";

import { Suspense, useState, type FormEvent } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { passwordSchema } from "@stocklayer/shared";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { TextField } from "@/components/ui/form";
import { api, ApiError } from "@/lib/api";

function ResetForm() {
  const token = useSearchParams().get("token") ?? "";
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [loading, setLoading] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    const next: Record<string, string> = {};
    const check = passwordSchema.safeParse(password);
    if (!check.success) next.password = check.error.issues[0]?.message ?? "Invalid password.";
    if (password !== confirm) next.confirm = "The passwords do not match.";
    setErrors(next);
    if (Object.keys(next).length) return;
    setLoading(true);
    setError(null);
    try {
      await api("/auth/password-reset/confirm", { method: "POST", body: { token, password } });
      setDone(true);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Something went wrong.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <Card className="w-full max-w-md p-6 sm:p-8">
      <h1 className="text-2xl font-semibold tracking-tight">Choose a new password</h1>
      {done ? (
        <Alert tone="success" className="mt-4" title="Password changed">
          You were logged out on all devices. <Link href="/login" className="font-medium text-primary underline">Log in</Link> with your new password.
        </Alert>
      ) : (
        <>
          {!token && <Alert tone="danger" className="mt-4">This page needs the link from the reset email. <Link href="/forgot-password" className="underline">Request a new link</Link>.</Alert>}
          {error && <Alert tone="danger" className="mt-4">{error} <Link href="/forgot-password" className="underline">Request a new link</Link>.</Alert>}
          <form onSubmit={onSubmit} noValidate className="mt-6 flex flex-col gap-4">
            <TextField label="New password" type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} error={errors.password} hint="At least 10 characters with a letter and a number." required autoFocus />
            <TextField label="Confirm new password" type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} error={errors.confirm} required />
            <Button type="submit" loading={loading} disabled={!token}>Save new password</Button>
          </form>
        </>
      )}
    </Card>
  );
}

export default function ResetPasswordPage() {
  return (
    <Suspense>
      <ResetForm />
    </Suspense>
  );
}
