"use client";

import type { RolesResponse } from "@stocklayer/shared";
import { Badge, Card, CardHeader, PageHeader } from "@/components/ui/card";
import { ErrorState, LoadingState } from "@/components/ui/states";
import { useApi } from "@/lib/use-api";

export default function RolesPage() {
  const { data, error, reload } = useApi<RolesResponse>("/roles");

  return (
    <>
      <PageHeader
        title="Roles & permissions"
        description="What each role can do. Permissions are checked by the server on every request; hiding a button is only for convenience."
      />
      {error ? (
        <ErrorState message={error} onRetry={reload} />
      ) : !data ? (
        <LoadingState rows={6} label="Loading roles" />
      ) : (
        <div className="flex flex-col gap-6">
          <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {data.roles.map((r) => (
              <li key={r.id} className="rounded-lg border border-border bg-surface p-4">
                <div className="flex items-start justify-between gap-2">
                  <p className="font-medium">{r.name}</p>
                  <Badge tone="neutral">Rank {r.rank}</Badge>
                </div>
                <p className="mt-1 text-sm text-muted">{r.description}</p>
                <p className="mt-2 text-xs text-muted">
                  {r.userCount} user{r.userCount === 1 ? "" : "s"} · {r.permissions.length} permissions
                  {!r.assignable && " · you cannot assign this role"}
                </p>
              </li>
            ))}
          </ul>
          <Card>
            <CardHeader title="Permission matrix" description="✓ = the role has this permission. Scroll sideways inside the table on small screens." />
            <div className="max-w-full overflow-x-auto rounded-lg border border-border" tabIndex={0} aria-label="Permission matrix, scrollable">
              <table className="min-w-max text-sm">
                <caption className="sr-only">Permissions by role</caption>
                <thead className="bg-surface-2 text-xs">
                  <tr>
                    <th scope="col" className="sticky left-0 bg-surface-2 px-3 py-2 text-left font-medium">
                      Permission
                    </th>
                    {data.roles.map((r) => (
                      <th key={r.id} scope="col" className="px-3 py-2 text-center font-medium">
                        {r.name}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {data.permissions.map((p) => (
                    <tr key={p.key}>
                      <th scope="row" className="sticky left-0 bg-surface px-3 py-2 text-left font-normal">
                        <span className="font-mono text-xs">{p.key}</span>
                        <span className="block text-xs text-muted">{p.description}</span>
                      </th>
                      {data.roles.map((r) => {
                        const has = r.permissions.includes(p.key);
                        return (
                          <td key={r.id} className="px-3 py-2 text-center">
                            {has ? <span aria-label="Yes" className="text-success">✓</span> : <span aria-label="No" className="text-muted">·</span>}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      )}
    </>
  );
}
