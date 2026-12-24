"use client";

import { useState } from "react";
import {
  USER_STATUSES, createUserSchema, zodFieldErrors,
  type OrgFailedLoginUser, type Paginated, type RolesResponse, type RoleSummary, type UserSummary,
} from "@stocklayer/shared";
import { Button } from "@/components/ui/button";
import { Badge, Card, CardHeader, PageHeader } from "@/components/ui/card";
import { DataTable, SearchBox, type Column } from "@/components/ui/data-table";
import { ConfirmDialog, Dialog } from "@/components/ui/dialog";
import { SelectField, TextField } from "@/components/ui/form";
import { Alert } from "@/components/ui/alert";
import { useToast } from "@/components/ui/toast";
import { api, ApiError } from "@/lib/api";
import { formatDateTime } from "@/lib/format";
import { useSession } from "@/lib/session";
import { useApi, useDebounced } from "@/lib/use-api";

const statusTone = { ACTIVE: "success", INVITED: "info", DEACTIVATED: "danger" } as const;
const statusLabel = { ACTIVE: "Active", INVITED: "Invited", DEACTIVATED: "Deactivated" } as const;

type Pending =
  | { kind: "status"; user: UserSummary; to: "ACTIVE" | "DEACTIVATED" }
  | { kind: "cancelInvite"; user: UserSummary }
  | null;

export default function UsersPage() {
  const { me, can } = useSession();
  const toast = useToast();
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("");
  const [roleKey, setRoleKey] = useState("");
  const [page, setPage] = useState(1);
  const [sort, setSort] = useState("name");
  const [dir, setDir] = useState<"asc" | "desc">("asc");
  const search = useDebounced(q);

  const users = useApi<Paginated<UserSummary>>("/users", { q: search, status, roleKey, page, pageSize: 10, sort, dir });
  const roles = useApi<RolesResponse>(can("roles.read") ? "/roles" : null);
  const canManage = can("users.manage");

  const [adding, setAdding] = useState(false);
  const [roleFor, setRoleFor] = useState<UserSummary | null>(null);
  const [pending, setPending] = useState<Pending>(null);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const myRank = me?.role?.rank ?? 0;
  const manageable = (u: UserSummary) => canManage && u.id !== me?.user.id && (u.role?.rank ?? 0) <= myRank;

  async function runPending() {
    if (!pending) return;
    setBusy(true);
    setActionError(null);
    try {
      if (pending.kind === "status") {
        await api(`/users/${pending.user.id}/status`, { method: "PATCH", body: { status: pending.to } });
        toast(`${pending.user.name} is now ${pending.to === "ACTIVE" ? "active" : "deactivated"}.`);
      } else {
        await api(`/users/${pending.user.id}`, { method: "DELETE" });
        toast(`Invitation for ${pending.user.email} cancelled.`);
      }
      setPending(null);
      users.reload();
    } catch (err) {
      setActionError(err instanceof ApiError ? err.message : "Something went wrong.");
    } finally {
      setBusy(false);
    }
  }

  async function resend(u: UserSummary) {
    try {
      await api(`/users/${u.id}/resend-invite`, { method: "POST" });
      toast(`A new invitation link was sent to ${u.email}.`);
    } catch (err) {
      toast(err instanceof ApiError ? err.message : "Could not resend the invitation.", "danger");
    }
  }

  const columns: Column<UserSummary>[] = [
    {
      key: "name",
      header: "Name",
      sortable: true,
      render: (u) => (
        <div className="min-w-0">
          <p className="font-medium">
            {u.name} {u.id === me?.user.id && <span className="text-xs text-muted">(you)</span>}
          </p>
          <p className="truncate text-xs text-muted">{u.email}</p>
        </div>
      ),
    },
    { key: "role", header: "Role", render: (u) => u.role?.name ?? "—" },
    { key: "status", header: "Status", render: (u) => <Badge tone={statusTone[u.status]}>{statusLabel[u.status]}</Badge> },
    { key: "lastLoginAt", header: "Last login", sortable: true, render: (u) => formatDateTime(u.lastLoginAt) },
    { key: "createdAt", header: "Added", sortable: true, render: (u) => formatDateTime(u.createdAt) },
  ];
  if (canManage) {
    columns.push({
      key: "actions",
      header: "Actions",
      className: "text-right",
      render: (u) =>
        manageable(u) ? (
          <div className="flex flex-wrap justify-end gap-2">
            {u.status === "INVITED" ? (
              <>
                <Button size="sm" variant="secondary" onClick={() => void resend(u)} aria-label={`Resend invitation to ${u.name}`}>
                  Resend
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setPending({ kind: "cancelInvite", user: u })} aria-label={`Cancel invitation for ${u.name}`}>
                  Cancel invite
                </Button>
              </>
            ) : (
              <>
                <Button size="sm" variant="secondary" onClick={() => setRoleFor(u)} aria-label={`Change role of ${u.name}`}>
                  Change role
                </Button>
                {u.status === "ACTIVE" ? (
                  <Button size="sm" variant="ghost" onClick={() => setPending({ kind: "status", user: u, to: "DEACTIVATED" })} aria-label={`Deactivate ${u.name}`}>
                    Deactivate
                  </Button>
                ) : (
                  <Button size="sm" variant="ghost" onClick={() => setPending({ kind: "status", user: u, to: "ACTIVE" })} aria-label={`Activate ${u.name}`}>
                    Activate
                  </Button>
                )}
              </>
            )}
          </div>
        ) : (
          <span className="text-xs text-muted">{u.id === me?.user.id ? "Your account" : "Higher role"}</span>
        ),
    });
  }

  const roleOptions = (roles.data?.roles ?? []).map((r) => ({ value: r.key, label: r.name }));

  return (
    <>
      <PageHeader
        title="Users"
        description="People in your organization, their roles and status."
        actions={canManage ? <Button onClick={() => setAdding(true)}>Add user</Button> : undefined}
      />
      <Card>
        <DataTable
          caption="Users"
          columns={columns}
          rows={users.data?.items}
          rowKey={(u) => u.id}
          total={users.data?.total}
          page={page}
          pageSize={10}
          onPageChange={setPage}
          sort={sort}
          dir={dir}
          onSortChange={(s, d) => {
            setSort(s);
            setDir(d);
            setPage(1);
          }}
          loading={users.loading}
          error={users.error}
          onRetry={users.reload}
          emptyTitle={q || status || roleKey ? "No users match these filters" : "No users yet"}
          emptyMessage={q || status || roleKey ? "Try a different search or clear the filters." : "Add your first team member."}
          toolbar={
            <>
              <SearchBox value={q} onChange={(v) => { setQ(v); setPage(1); }} label="Search users" placeholder="Name or email" />
              <div className="sm:w-44">
                <SelectField label="Status" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }} placeholder="All statuses" options={USER_STATUSES.map((s) => ({ value: s, label: statusLabel[s] }))} />
              </div>
              {roleOptions.length > 0 && (
                <div className="sm:w-56">
                  <SelectField label="Role" value={roleKey} onChange={(e) => { setRoleKey(e.target.value); setPage(1); }} placeholder="All roles" options={roleOptions} />
                </div>
              )}
            </>
          }
        />
      </Card>

      {canManage && <FailedLoginsCard onUnlocked={users.reload} />}

      {adding && (
        <AddUserDialog
          roles={(roles.data?.roles ?? []).filter((r) => r.assignable)}
          onClose={() => setAdding(false)}
          onCreated={(u) => {
            setAdding(false);
            toast(u.status === "INVITED" ? `Invitation sent to ${u.email}.` : `${u.name} can now log in.`);
            users.reload();
          }}
        />
      )}
      {roleFor && (
        <ChangeRoleDialog
          user={roleFor}
          roles={(roles.data?.roles ?? []).filter((r) => r.assignable)}
          onClose={() => setRoleFor(null)}
          onChanged={(u) => {
            setRoleFor(null);
            toast(`${u.name} is now ${u.role?.name}.`);
            users.reload();
          }}
        />
      )}
      <ConfirmDialog
        open={pending !== null}
        title={
          pending?.kind === "cancelInvite"
            ? "Cancel this invitation?"
            : pending?.to === "DEACTIVATED"
              ? `Deactivate ${pending.user.name}?`
              : `Activate ${pending?.user.name ?? ""}?`
        }
        message={
          pending?.kind === "cancelInvite"
            ? `The invitation link sent to ${pending.user.email} will stop working.`
            : pending?.to === "DEACTIVATED"
              ? "They will be logged out at once and cannot log in until reactivated. Their history is kept."
              : "They will be able to log in again with their existing password."
        }
        confirmLabel={pending?.kind === "cancelInvite" ? "Cancel invitation" : pending?.to === "DEACTIVATED" ? "Deactivate user" : "Activate user"}
        tone={pending?.kind === "status" && pending.to === "ACTIVE" ? "primary" : "danger"}
        busy={busy}
        error={actionError}
        onConfirm={() => void runPending()}
        onCancel={() => {
          setPending(null);
          setActionError(null);
        }}
      />
    </>
  );
}

function AddUserDialog({ roles, onClose, onCreated }: { roles: RoleSummary[]; onClose: () => void; onCreated: (u: UserSummary) => void }) {
  const [form, setForm] = useState({ mode: "invite" as "invite" | "password", name: "", email: "", roleId: "", password: "" });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const body = form.mode === "invite" ? { mode: form.mode, name: form.name, email: form.email, roleId: form.roleId } : form;
    const parsed = createUserSchema.safeParse(body);
    if (!parsed.success) {
      setErrors(zodFieldErrors(parsed.error));
      return;
    }
    setErrors({});
    setFormError(null);
    setBusy(true);
    try {
      onCreated(await api<UserSummary>("/users", { method: "POST", body: parsed.data }));
    } catch (err) {
      if (err instanceof ApiError) {
        setErrors(err.fields);
        setFormError(err.message);
      } else setFormError("Something went wrong.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open onClose={onClose} title="Add user" description="Invite someone by email, or create the account with a starting password.">
      <form onSubmit={(e) => void submit(e)} className="flex flex-col gap-4" noValidate>
        {formError && <Alert tone="danger">{formError}</Alert>}
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1 text-sm font-medium">How should they get access?</legend>
          <label className="flex items-center gap-2 text-sm">
            <input type="radio" name="mode" checked={form.mode === "invite"} onChange={() => setForm({ ...form, mode: "invite" })} />
            Send an invitation link (they choose their own password)
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input type="radio" name="mode" checked={form.mode === "password"} onChange={() => setForm({ ...form, mode: "password" })} />
            Set a starting password now
          </label>
        </fieldset>
        <TextField label="Full name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} error={errors.name} required data-autofocus />
        <TextField label="Email" type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} error={errors.email} required />
        <SelectField
          label="Role"
          value={form.roleId}
          onChange={(e) => setForm({ ...form, roleId: e.target.value })}
          placeholder="Choose a role"
          options={roles.map((r) => ({ value: r.id, label: r.name }))}
          error={errors.roleId}
          hint="You can only give roles that are not more powerful than your own."
          required
        />
        {form.mode === "password" && (
          <TextField label="Starting password" type="password" autoComplete="new-password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} error={errors.password} hint="At least 10 characters with a letter and a number. Share it privately." required />
        )}
        <div className="flex justify-end gap-2 pt-2">
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" loading={busy}>
            {form.mode === "invite" ? "Send invitation" : "Create user"}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

function ChangeRoleDialog({ user, roles, onClose, onChanged }: { user: UserSummary; roles: RoleSummary[]; onClose: () => void; onChanged: (u: UserSummary) => void }) {
  const [roleId, setRoleId] = useState(user.role?.id ?? "");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      onChanged(await api<UserSummary>(`/users/${user.id}/role`, { method: "PATCH", body: { roleId } }));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Something went wrong.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open onClose={onClose} title={`Change role of ${user.name}`} description="The new permissions apply from their next click.">
      <form onSubmit={(e) => void submit(e)} className="flex flex-col gap-4">
        {error && <Alert tone="danger">{error}</Alert>}
        <SelectField label="New role" value={roleId} onChange={(e) => setRoleId(e.target.value)} options={roles.map((r) => ({ value: r.id, label: `${r.name} — ${r.description}` }))} required />
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" loading={busy} disabled={roleId === user.role?.id}>
            Save role
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

/** Failed-login monitoring for admins: who is being guessed at, and unlock locked accounts. */
function FailedLoginsCard({ onUnlocked }: { onUnlocked: () => void }) {
  const toast = useToast();
  const list = useApi<OrgFailedLoginUser[]>("/security/failed-logins");

  async function unlock(u: OrgFailedLoginUser) {
    try {
      await api(`/users/${u.userId}/unlock`, { method: "POST" });
      toast(`${u.name} is unlocked and can log in again.`);
      list.reload();
      onUnlocked();
    } catch (err) {
      toast(err instanceof ApiError ? err.message : "Could not unlock.", "danger");
    }
  }

  return (
    <Card className="mt-6">
      <CardHeader title="Failed logins (last 7 days)" description="After 5 wrong passwords in a row an account is locked for 15 minutes. You can unlock it earlier." />
      {list.error ? (
        <p className="text-sm text-danger">{list.error}</p>
      ) : !list.data ? (
        <p className="text-sm text-muted">Loading…</p>
      ) : list.data.length === 0 ? (
        <p className="text-sm text-muted">No failed logins. All good.</p>
      ) : (
        <ul className="divide-y divide-border text-sm">
          {list.data.map((u) => (
            <li key={u.userId} className="flex flex-wrap items-center justify-between gap-2 py-2">
              <span>
                <span className="font-medium">{u.name}</span> <span className="text-xs text-muted">{u.email}</span>
                <span className="block text-xs text-muted">
                  {u.failures7d} failed · last {formatDateTime(u.lastFailureAt)}
                  {u.lockedUntil ? ` · locked until ${formatDateTime(u.lockedUntil)}` : ""}
                </span>
              </span>
              {u.lockedUntil && (
                <Button size="sm" variant="secondary" onClick={() => void unlock(u)} aria-label={`Unlock ${u.name}`}>
                  Unlock
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
