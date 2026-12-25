"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import type { MeResponse, PermissionKey } from "@stocklayer/shared";
import { api, ApiError } from "./api";

type SessionState =
  | { status: "loading" }
  | { status: "authenticated"; me: MeResponse }
  | { status: "unauthenticated" }
  /** Logged in, but the account or organization is blocked (deactivated / suspended). */
  | { status: "blocked"; code: string; message: string }
  | { status: "error"; message: string };

interface SessionValue {
  state: SessionState;
  me: MeResponse | null;
  refresh: () => Promise<void>;
  setMe: (me: MeResponse) => void;
  logout: () => Promise<void>;
  /**
   * For showing or hiding UI only. The backend checks every permission again:
   * hiding a button is NOT security (rule 4).
   */
  can: (...permissions: PermissionKey[]) => boolean;
}

const SessionContext = createContext<SessionValue | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<SessionState>({ status: "loading" });

  const refresh = useCallback(async () => {
    try {
      const me = await api<MeResponse>("/auth/me");
      setState({ status: "authenticated", me });
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) setState({ status: "unauthenticated" });
      else if (err instanceof ApiError && (err.code === "ORG_SUSPENDED" || err.code === "ACCOUNT_DEACTIVATED"))
        setState({ status: "blocked", code: err.code, message: err.message });
      else setState({ status: "error", message: err instanceof Error ? err.message : "Could not load your session." });
    }
  }, []);

  useEffect(() => {
    // Load the session once when the app starts.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void refresh();
  }, [refresh]);

  const logout = useCallback(async () => {
    try {
      await api("/auth/logout", { method: "POST" });
    } finally {
      setState({ status: "unauthenticated" });
    }
  }, []);

  const value = useMemo<SessionValue>(() => {
    const me = state.status === "authenticated" ? state.me : null;
    return {
      state,
      me,
      refresh,
      logout,
      setMe: (next) => setState({ status: "authenticated", me: next }),
      can: (...permissions) => !!me && permissions.every((p) => me.permissions.includes(p)),
    };
  }, [state, refresh, logout]);

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): SessionValue {
  const ctx = useContext(SessionContext);
  if (!ctx) throw new Error("useSession must be used inside <SessionProvider>");
  return ctx;
}
