"use client";

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { Alert } from "@/components/ui/alert";
import { PageHeader } from "@/components/ui/card";
import { useSession } from "@/lib/session";

// Phase 2 placeholder: the full dashboard (KPIs, widgets, getting-started steps) arrives in Phase 5.
function DashboardContent() {
  const { me } = useSession();
  const params = useSearchParams();
  if (!me) return null;
  return (
    <>
      <PageHeader title="Dashboard" description={`Welcome, ${me.user.name}.`} />
      {params.get("welcome") === "1" && (
        <Alert tone="success" title="Your organization is ready">
          {me.organization?.name} was created and your {me.subscription?.trialDaysLeft}-day trial has started.
        </Alert>
      )}
    </>
  );
}

export default function DashboardPage() {
  return (
    <Suspense>
      <DashboardContent />
    </Suspense>
  );
}
