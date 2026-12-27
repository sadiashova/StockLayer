"use client";
import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { LoadingState } from "@/components/ui/states";
import { useSession } from "@/lib/session";

/** Opens the first section the user may see (finance officers without procurement.read go to finance). */
export default function ProcurementPage() {
  const { can } = useSession();
  const router = useRouter();
  useEffect(() => {
    router.replace(can("procurement.read") ? "/procurement/purchase-orders" : "/procurement/finance");
  }, [can, router]);
  return <LoadingState rows={3} label="Opening procurement" />;
}
