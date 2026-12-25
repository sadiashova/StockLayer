import type { ReactNode } from "react";
import { AppShell } from "@/components/app-shell";

/** Platform administration: only Super Admins (the API checks this on every /admin request). */
export default function AdminLayout({ children }: { children: ReactNode }) {
  return <AppShell area="admin">{children}</AppShell>;
}
