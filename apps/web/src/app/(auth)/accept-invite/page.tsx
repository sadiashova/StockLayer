"use client";

import { Suspense, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { passwordSchema, type MeResponse } from "@stocklayer/shared";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { TextField } from "@/components/ui/form";
import { api, ApiError } from "@/lib/api";
import { useSession } from "@/lib/session";

function AcceptInviteForm() {
  const router = useRouter();
  const token = useSearchParams().get("token") ?? "";
  const { setMe } = useSession();
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    const check = passwordSchema.safeParse(password);
    const next: Record<string, string> = {};
    if (!check.success) next.password = check.error.issues[0]?.message ?? "Invalid password.";
    if (password !== confirm) next.confirm = "The passwords do not match.";
    setErrors(next);
    if (Object.keys(next).length) return;
    setLoading(true);
    try {
      const me = await api<MeResponse>("/auth/accept-invite", { method: "POST", body: { token, password } });
      setMe(me);
      router.replace("/dashboard");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Something went wrong. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <Card className="w-full max-w-md p-6 sm:p-8">
      <h1 className="text-2xl font-semibold tracking-tight">Join your team</h1>
      <p className="mt-1 text-sm text-muted">Choose a password to finish setting up your StockLayer account.</p>
      {!token && (
        <Alert tone="danger" className="mt-4">
          This page needs the link from your invitation email. Ask your administrator to send it again.
        </Alert>
      )}
      {error && (
        <Alert tone="danger" className="mt-4">
          {error}
        </Alert>
      )}
      <form onSubmit={onSubmit} noValidate className="mt-6 flex flex-col gap-4">
        <TextField label="New password" type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} error={errors.password} hint="At least 10 characters with a letter and a number." required autoFocus />
        <TextField label="Confirm password" type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} error={errors.confirm} required />
        <Button type="submit" loading={loading} disabled={!token}>
          Set password and log in
        </Button>
      </form>
      <p className="mt-6 text-center text-sm text-muted">
        Already set up? <Link href="/login" className="font-medium text-primary underline">Log in</Link>
      </p>
    </Card>
  );
}

export default function AcceptInvitePage() {
  return (
    <Suspense>
      <AcceptInviteForm />
    </Suspense>
  );
}
