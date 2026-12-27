"use client";

import { ReportCenter } from "@/components/report-view";
import { PageHeader } from "@/components/ui/card";
import { INVENTORY_REPORTS } from "@/lib/reports";
import { useSession } from "@/lib/session";

export default function InventoryReportsPage() {
  const { can } = useSession();
  return (
    <>
      <PageHeader title="Inventory reports" description="Stock, sales and expiry. The CSV file has the same numbers as the screen." />
      <ReportCenter reports={INVENTORY_REPORTS.filter((r) => can(r.permission))} />
    </>
  );
}
