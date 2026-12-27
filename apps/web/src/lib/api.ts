import type { ApiErrorBody } from "@stocklayer/shared";

/** Error thrown for any failed API call. `message` is safe to show to the user. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly fields: Record<string, string> = {},
    readonly requestId?: string,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

function readCookie(name: string): string | undefined {
  if (typeof document === "undefined") return undefined;
  const match = document.cookie.split("; ").find((c) => c.startsWith(`${name}=`));
  return match ? decodeURIComponent(match.slice(name.length + 1)) : undefined;
}

async function fetchCsrfToken(): Promise<string> {
  const res = await fetch("/api/v1/auth/csrf", { credentials: "same-origin" });
  const body = (await res.json()) as { csrfToken: string };
  return body.csrfToken;
}

async function csrfToken(): Promise<string> {
  return readCookie("sl_csrf") ?? (await fetchCsrfToken());
}

export interface ApiOptions {
  method?: "GET" | "POST" | "PATCH" | "PUT" | "DELETE";
  body?: unknown;
  query?: Record<string, string | number | boolean | undefined | null>;
  signal?: AbortSignal;
}

/**
 * Calls the StockLayer API through the same-origin proxy (/api/v1/...).
 * - Sends cookies (the httpOnly session) automatically.
 * - Adds the X-CSRF-Token header on write requests.
 * - Turns error responses into ApiError with a human-readable message.
 */
export async function api<T>(path: string, options: ApiOptions = {}, retried = false): Promise<T> {
  const method = options.method ?? "GET";
  const headers: Record<string, string> = { Accept: "application/json" };
  if (options.body !== undefined) headers["Content-Type"] = "application/json";
  if (method !== "GET") headers["X-CSRF-Token"] = await csrfToken();

  const qs = options.query
    ? "?" +
      new URLSearchParams(
        Object.entries(options.query)
          .filter(([, v]) => v !== undefined && v !== null && v !== "")
          .map(([k, v]) => [k, String(v)]),
      ).toString()
    : "";

  let res: Response;
  try {
    res = await fetch(`/api/v1${path}${qs}`, {
      method,
      headers,
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
      credentials: "same-origin",
      signal: options.signal,
    });
  } catch (err) {
    if ((err as Error).name === "AbortError") throw err;
    throw new ApiError(0, "NETWORK_ERROR", "Cannot reach the server. Check your connection and try again.");
  }

  if (res.status === 204) return undefined as T;
  const data = (await res.json().catch(() => null)) as unknown;

  if (!res.ok) {
    const body = data as ApiErrorBody | null;
    const code = body?.error?.code ?? "HTTP_ERROR";
    // The CSRF cookie can expire; fetch a fresh one and retry once.
    if (code === "CSRF_INVALID" && !retried) {
      await fetchCsrfToken();
      return api<T>(path, options, true);
    }
    throw new ApiError(
      res.status,
      code,
      body?.error?.message ?? `Request failed (${res.status}).`,
      body?.error?.fields ?? {},
      body?.requestId,
    );
  }
  return data as T;
}

/** Download helper for CSV exports etc. */
export function apiUrl(path: string, query?: Record<string, string | number | undefined>): string {
  const qs = query
    ? "?" + new URLSearchParams(Object.entries(query).filter(([, v]) => v !== undefined && v !== "").map(([k, v]) => [k, String(v)])).toString()
    : "";
  return `/api/v1${path}${qs}`;
}

/**
 * Text for an error alert: the server message, plus the field messages when the
 * server said "Some fields need attention." (e.g. a line in a list of items),
 * so the user always sees what to fix.
 */
export function errorText(err: unknown, fallback = "Something went wrong."): string {
  if (!(err instanceof ApiError)) return fallback;
  const details = Object.values(err.fields);
  return err.code === "VALIDATION_FAILED" && details.length ? `${err.message} ${details.join(" ")}` : err.message;
}
