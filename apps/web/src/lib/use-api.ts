"use client";

import { useCallback, useEffect, useState } from "react";
import { api, ApiError, type ApiOptions } from "./api";

interface Result<T> {
  key: string;
  data?: T;
  error?: string | null;
}

/**
 * Loads data from the API and reloads when `path` or `query` change.
 * Old requests are cancelled, so a slow answer never overwrites a newer one.
 * While a new request runs, the previous data stays visible (`loading` is true).
 *
 *   const { data, error, loading, reload } = useApi<Paginated<UserSummary>>("/users", { q, page });
 *   const roles = useApi<RolesResponse>(can("roles.read") ? "/roles" : null); // null = do not load
 */
export function useApi<T>(path: string | null, query?: ApiOptions["query"]) {
  const [nonce, setNonce] = useState(0);
  const [result, setResult] = useState<Result<T> | null>(null);
  const queryKey = JSON.stringify(query ?? {});
  const reqKey = path ? `${path}|${queryKey}|${nonce}` : null;

  useEffect(() => {
    if (!path || !reqKey) return;
    const ctrl = new AbortController();
    api<T>(path, { query: JSON.parse(queryKey) as ApiOptions["query"], signal: ctrl.signal })
      .then((data) => setResult({ key: reqKey, data, error: null }))
      .catch((err: unknown) => {
        if ((err as Error).name === "AbortError") return;
        setResult((prev) => ({
          key: reqKey,
          data: prev?.data,
          error: err instanceof ApiError ? err.message : "Something went wrong.",
        }));
      });
    return () => ctrl.abort();
  }, [path, queryKey, reqKey]);

  const reload = useCallback(() => setNonce((n) => n + 1), []);
  const setData = useCallback((data: T) => setResult((prev) => ({ key: prev?.key ?? "", data, error: null })), []);
  const current = result?.key === reqKey;
  return {
    data: result?.data,
    error: current ? (result?.error ?? null) : null,
    loading: reqKey !== null && !current,
    reload,
    setData,
  };
}

/** Returns `value` after it stopped changing for `ms` (for search boxes). */
export function useDebounced<T>(value: T, ms = 300): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}
