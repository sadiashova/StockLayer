"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { PERMISSIONS as P, type PermissionKey } from "@stocklayer/shared";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/spinner";
import { ThemeToggle } from "@/components/theme-toggle";
import { cn } from "@/lib/cn";
import { useSession } from "@/lib/session";

interface NavItem {
  href: string;
  label: string;
  /** Shown if the user has ANY of these permissions. Hiding is for convenience only; the API checks again. */
  anyOf: PermissionKey[];
  owner?: string;
}

export const NAV_ITEMS: NavItem[] = [
  { href: "/dashboard", label: "Dashboard", anyOf: [P.DASHBOARD_READ] },
  { href: "/inventory", label: "Inventory", anyOf: [P.INVENTORY_READ], owner: "Member 2" },
  { href: "/procurement", label: "Procurement & finance", anyOf: [P.PROCUREMENT_READ, P.FINANCE_READ], owner: "Member 3" },
  { href: "/approvals", label: "Approvals", anyOf: [P.APPROVALS_REQUEST, P.APPROVALS_DECIDE] },
  { href: "/users", label: "Users", anyOf: [P.USERS_READ] },
  { href: "/roles", label: "Roles & permissions", anyOf: [P.ROLES_READ] },
  { href: "/audit", label: "Audit log", anyOf: [P.AUDIT_READ] },
  { href: "/reports", label: "Reports", anyOf: [P.REPORTS_READ] },
  { href: "/subscription", label: "Subscription", anyOf: [P.SUBSCRIPTION_READ] },
  { href: "/settings", label: "Settings", anyOf: [P.ORG_SETTINGS_READ] },
  { href: "/account", label: "My account", anyOf: [] },
];

const ADMIN_NAV: NavItem[] = [
  { href: "/admin", label: "Platform admin", anyOf: [] },
  { href: "/admin/account", label: "My account", anyOf: [] },
];

/** Wraps every logged-in page: checks the session, shows navigation that matches the role. */
export function AppShell({ children, area = "org" }: { children: ReactNode; area?: "org" | "admin" }) {
  const { state, me, logout, refresh } = useSession();
  const router = useRouter();
  const pathname = usePathname();
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    if (state.status === "unauthenticated") router.replace(`/login?next=${encodeURIComponent(pathname)}`);
    if (me && area === "org" && me.user.isSuperAdmin) router.replace("/admin");
    if (me && area === "admin" && !me.user.isSuperAdmin) router.replace("/dashboard");
  }, [state.status, me, area, pathname, router]);

  // Close the mobile menu after navigating.
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => setMenuOpen(false), [pathname]);

  if (state.status === "loading" || state.status === "unauthenticated" || (me && (area === "admin") !== me.user.isSuperAdmin)) {
    return (
      <div className="flex min-h-screen" aria-busy="true" aria-label="Loading">
        <div className="hidden w-60 border-r border-border bg-surface p-4 lg:block">
          <Skeleton className="mb-6 h-6 w-32" />
          {Array.from({ length: 7 }, (_, i) => <Skeleton key={i} className="mb-3 h-5 w-40" />)}
        </div>
        <div className="flex-1 p-6">
          <Skeleton className="mb-4 h-8 w-64" />
          <Skeleton className="h-40 w-full" />
        </div>
      </div>
    );
  }

  if (state.status === "blocked") {
    return (
      <div className="mx-auto flex min-h-screen max-w-lg flex-col justify-center gap-4 p-6">
        <Alert tone="danger" title={state.code === "ORG_SUSPENDED" ? "Organization suspended" : "Account deactivated"}>
          {state.message}
        </Alert>
        <Button variant="secondary" onClick={() => void logout().then(() => router.replace("/login"))}>
          Log out
        </Button>
      </div>
    );
  }

  if (state.status === "error" || !me) {
    return (
      <div className="mx-auto flex min-h-screen max-w-lg flex-col justify-center gap-4 p-6">
        <Alert tone="danger" title="Could not load StockLayer">
          {state.status === "error" ? state.message : "Unknown error."}
        </Alert>
        <Button onClick={() => void refresh()}>Try again</Button>
      </div>
    );
  }

  const items = (area === "admin" ? ADMIN_NAV : NAV_ITEMS).filter(
    (i) => i.anyOf.length === 0 || i.anyOf.some((p) => me.permissions.includes(p)),
  );
  const sub = me.subscription;

  const nav = (
    <nav aria-label="Main" className="flex flex-col gap-1">
      {items.map((item) => {
        const active = pathname === item.href || (item.href !== "/admin" && pathname.startsWith(item.href + "/"));
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "rounded-md px-3 py-2 text-sm font-medium",
              active ? "bg-primary text-primary-fg" : "text-fg hover:bg-surface-2",
            )}
          >
            {item.label}
          </Link>
        );
      })}
    </nav>
  );

  return (
    <div className="flex min-h-screen">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-2 focus:top-2 focus:z-50 focus:rounded focus:bg-surface focus:px-3 focus:py-2">
        Skip to content
      </a>

      <aside className="hidden w-60 shrink-0 flex-col gap-6 border-r border-border bg-surface p-4 lg:flex">
        <Link href={area === "admin" ? "/admin" : "/dashboard"} className="px-3 text-lg font-semibold tracking-tight">
          Stock<span className="text-primary">Layer</span>
        </Link>
        {nav}
      </aside>

      {menuOpen && (
        <div className="fixed inset-0 z-40 lg:hidden" role="dialog" aria-modal="true" aria-label="Menu">
          <button type="button" className="absolute inset-0 bg-black/40" aria-label="Close menu" onClick={() => setMenuOpen(false)} />
          <div className="absolute inset-y-0 left-0 flex w-72 max-w-[85%] flex-col gap-6 overflow-y-auto bg-surface p-4 shadow-xl">
            <div className="flex items-center justify-between">
              <span className="px-3 text-lg font-semibold">
                Stock<span className="text-primary">Layer</span>
              </span>
              <Button variant="ghost" size="sm" onClick={() => setMenuOpen(false)} aria-label="Close menu">
                ✕
              </Button>
            </div>
            {nav}
          </div>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex items-center justify-between gap-3 border-b border-border bg-surface px-4 py-3 sm:px-6">
          <div className="flex min-w-0 items-center gap-2">
            <Button variant="ghost" size="sm" className="lg:hidden" onClick={() => setMenuOpen(true)} aria-label="Open menu" aria-expanded={menuOpen}>
              ☰
            </Button>
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold">{me.organization?.name ?? "Platform administration"}</p>
              <p className="truncate text-xs text-muted">
                {me.user.name} · {me.role?.name ?? "Super Admin"}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <div className="hidden sm:block">
              <ThemeToggle />
            </div>
            <Button variant="secondary" size="sm" onClick={() => void logout().then(() => router.replace("/login"))}>
              Log out
            </Button>
          </div>
        </header>

        {!me.user.emailVerified && (
          <div className="px-4 pt-4 sm:px-6">
            <Alert tone="info" title="Please verify your email address" action={<Link href={area === "admin" ? "/admin/account" : "/account"} className="text-sm font-medium text-primary underline">Send link</Link>}>
              We sent you a verification link. It helps you recover your account if you forget your password.
            </Alert>
          </div>
        )}
        {sub?.readOnly && (
          <div className="px-4 pt-4 sm:px-6">
            <Alert
              tone="warning"
              title="Your free trial has ended"
              action={
                me.permissions.includes(P.SUBSCRIPTION_READ) ? (
                  <Link href="/subscription" className="text-sm font-medium text-primary underline">
                    View plans
                  </Link>
                ) : undefined
              }
            >
              StockLayer is read-only: you can view your data, but not change it. The Owner can choose a plan to continue.
            </Alert>
          </div>
        )}
        {sub?.showTrialReminder && !sub.readOnly && (
          <div className="px-4 pt-4 sm:px-6">
            <Alert
              tone="info"
              title={`Your trial ends in ${sub.trialDaysLeft} day${sub.trialDaysLeft === 1 ? "" : "s"}`}
              action={
                me.permissions.includes(P.SUBSCRIPTION_READ) ? (
                  <Link href="/subscription" className="text-sm font-medium text-primary underline">
                    Choose a plan
                  </Link>
                ) : undefined
              }
            >
              After the trial, your organization becomes read-only until a plan is chosen.
            </Alert>
          </div>
        )}

        <main id="main" className="min-w-0 flex-1 px-4 py-6 sm:px-6">
          {children}
        </main>
      </div>
    </div>
  );
}
