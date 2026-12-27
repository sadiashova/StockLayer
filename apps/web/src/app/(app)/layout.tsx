import type { ReactNode } from "react";
import { AppShell } from "@/components/app-shell";

/** Every page inside (app) needs a logged-in organization user. */
export default function OrgLayout({ children }: { children: ReactNode }) {
  return <AppShell area="org">{children}</AppShell>;
}
