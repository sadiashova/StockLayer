import { PageHeader } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/states";

/** Page for a module another team member is building (keeps the menu link working). */
export function ModulePlaceholder({ title, owner, items }: { title: string; owner: string; items: string[] }) {
  return (
    <>
      <PageHeader title={title} />
      <EmptyState
        title={`This module is being built by ${owner}`}
        message={
          <>
            Planned here: {items.join(", ")}. It will use the platform&apos;s login, permissions, tenant isolation,
            audit log and plan limits (see docs/FOR_TEAMMATES.md).
          </>
        }
      />
    </>
  );
}
