"use client";

import { ReportCenter } from "@/components/report-view";
import { PageHeader } from "@/components/ui/card";
import { PROCUREMENT_REPORTS } from "@/lib/reports";
import { useSession } from "@/lib/session";

export default function ProcurementReportsPage() {
  const { can } = useSession();
  return (
    <>
      <PageHeader title="Procurement and finance reports" description="The CSV file has the same numbers as the screen." />
      <ReportCenter reports={PROCUREMENT_REPORTS.filter((r) => can(r.permission))} />
    </>
  );
}
