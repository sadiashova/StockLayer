"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { Spinner } from "@/components/ui/spinner";
import { useSession } from "@/lib/session";

/** Sends the visitor to the right place: login, the dashboard, or the platform admin area. */
export default function Home() {
  const { state, me } = useSession();
  const router = useRouter();

  useEffect(() => {
    if (state.status === "unauthenticated" || state.status === "blocked" || state.status === "error") router.replace("/login");
    if (me) router.replace(me.user.isSuperAdmin ? "/admin" : "/dashboard");
  }, [state.status, me, router]);

  return (
    <div className="flex min-h-screen items-center justify-center text-muted" aria-busy="true">
      <Spinner className="h-6 w-6" />
      <span className="sr-only">Loading</span>
    </div>
  );
}
