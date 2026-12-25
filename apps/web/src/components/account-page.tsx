"use client";

import { useState } from "react";
import { changePasswordSchema, zodFieldErrors, type AccountActivity } from "@stocklayer/shared";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Badge, Card, CardHeader, PageHeader } from "@/components/ui/card";
import { TextField } from "@/components/ui/form";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/states";
import { useToast } from "@/components/ui/toast";
import { api, ApiError } from "@/lib/api";
import { formatDateTime } from "@/lib/format";
import { useSession } from "@/lib/session";
import { useApi } from "@/lib/use-api";

const REASONS: Record<string, string> = {
  WRONG_PASSWORD: "Wrong password",
  LOCKED: "Account was locked",
  RATE_LIMITED: "Too many attempts",
  ACCOUNT_INACTIVE: "Account deactivated",
  ORG_SUSPENDED: "Organization suspended",
};

/** "My account": status, email verification, password change, login history and own actions. */
export function AccountPage() {
  const { me } = useSession();
  const toast = useToast();
  const activity = useApi<AccountActivity>("/account/activity");
  const [sending, setSending] = useState(false);

  async function sendVerification() {
    setSending(true);
    try {
      await api("/account/verify-email", { method: "POST" });
      toast("Verification link sent. In this demo it is printed in the API console.");
    } catch (err) {
      toast(err instanceof ApiError ? err.message : "Could not send the link.", "danger");
    } finally {
      setSending(false);
    }
  }

  if (!me) return null;
  const a = activity.data;

  return (
    <>
      <PageHeader title="My account" description={`${me.user.name} · ${me.user.email}`} />
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader title="Account status" />
          {activity.error ? (
            <ErrorState message={activity.error} onRetry={activity.reload} />
          ) : !a ? (
            <LoadingState rows={3} />
          ) : (
            <dl className="grid grid-cols-[10rem_1fr] gap-y-3 text-sm">
              <dt className="text-muted">Status</dt>
              <dd><Badge tone={a.status === "ACTIVE" ? "success" : "danger"}>{a.status === "ACTIVE" ? "Active" : a.status}</Badge></dd>
              <dt className="text-muted">Email</dt>
              <dd className="flex flex-wrap items-center gap-2">
                {me.user.emailVerified ? <Badge tone="success">Verified</Badge> : <Badge tone="warning">Not verified</Badge>}
                {!me.user.emailVerified && (
                  <Button size="sm" variant="secondary" loading={sending} onClick={() => void sendVerification()}>
                    Send verification link
                  </Button>
                )}
              </dd>
              <dt className="text-muted">Role</dt>
              <dd>{me.role?.name ?? "Super Admin"}</dd>
              <dt className="text-muted">Last login</dt>
              <dd>{formatDateTime(a.lastLoginAt)}</dd>
              <dt className="text-muted">Signed-in sessions</dt>
              <dd>{a.activeSessions}</dd>
              <dt className="text-muted">Failed logins in a row</dt>
              <dd>{a.failedLoginCount}{a.lockedUntil ? ` (locked until ${formatDateTime(a.lockedUntil)})` : ""}</dd>
            </dl>
          )}
        </Card>
        <ChangePasswordCard />
        <Card>
          <CardHeader title="Login history" description="Your last 20 login attempts. Report anything you do not recognise." />
          {!a ? (
            <LoadingState rows={4} />
          ) : a.logins.length === 0 ? (
            <EmptyState title="No logins recorded yet" />
          ) : (
            <ul className="divide-y divide-border text-sm">
              {a.logins.map((l, i) => (
                <li key={i} className="flex flex-wrap items-center justify-between gap-2 py-2">
                  <span className="flex items-center gap-2">
                    <Badge tone={l.success ? "success" : "danger"}>{l.success ? "Success" : "Failed"}</Badge>
                    {!l.success && <span className="text-xs text-muted">{REASONS[l.reason ?? ""] ?? l.reason}</span>}
                  </span>
                  <span className="text-xs text-muted">
                    {formatDateTime(l.at)} · {l.ip ?? "unknown IP"}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card>
          <CardHeader title="My recent actions" />
          {!a ? (
            <LoadingState rows={4} />
          ) : a.actions.length === 0 ? (
            <EmptyState title="No actions yet" />
          ) : (
            <ul className="divide-y divide-border text-sm">
              {a.actions.map((x) => (
                <li key={x.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                  <span className="font-mono text-xs">
                    {x.action}
                    {x.outcome === "FAILURE" && <span className="ml-2 font-sans font-medium text-danger">failed</span>}
                  </span>
                  <span className="text-xs text-muted">{formatDateTime(x.createdAt)}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </>
  );
}

function ChangePasswordCard() {
  const toast = useToast();
  const [form, setForm] = useState({ currentPassword: "", newPassword: "", confirm: "" });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const parsed = changePasswordSchema.safeParse({ currentPassword: form.currentPassword, newPassword: form.newPassword });
    const next = parsed.success ? {} : zodFieldErrors(parsed.error);
    if (form.newPassword !== form.confirm) next.confirm = "The passwords do not match.";
    setErrors(next);
    if (Object.keys(next).length) return;
    setBusy(true);
    setError(null);
    try {
      await api("/account/password", { method: "POST", body: { currentPassword: form.currentPassword, newPassword: form.newPassword } });
      setForm({ currentPassword: "", newPassword: "", confirm: "" });
      toast("Password changed. Your other sessions were logged out.");
    } catch (err) {
      if (err instanceof ApiError) {
        setErrors(err.fields);
        setError(Object.keys(err.fields).length ? null : err.message);
      } else setError("Something went wrong.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <CardHeader title="Change password" description="Other devices will be logged out." />
      <form onSubmit={(e) => void submit(e)} noValidate className="flex flex-col gap-4">
        {error && <Alert tone="danger">{error}</Alert>}
        <TextField label="Current password" type="password" autoComplete="current-password" value={form.currentPassword} onChange={(e) => setForm({ ...form, currentPassword: e.target.value })} error={errors.currentPassword} required />
        <TextField label="New password" type="password" autoComplete="new-password" value={form.newPassword} onChange={(e) => setForm({ ...form, newPassword: e.target.value })} error={errors.newPassword} hint="At least 10 characters with a letter and a number." required />
        <TextField label="Confirm new password" type="password" autoComplete="new-password" value={form.confirm} onChange={(e) => setForm({ ...form, confirm: e.target.value })} error={errors.confirm} required />
        <div>
          <Button type="submit" loading={busy}>
            Change password
          </Button>
        </div>
      </form>
    </Card>
  );
}
