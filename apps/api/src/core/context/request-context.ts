import { AsyncLocalStorage } from 'node:async_hooks';
import { randomUUID } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import type { SubscriptionSummary } from '@stocklayer/shared';

/**
 * Who is making the request. Filled ONLY by AuthGuard from the verified session.
 * organizationId here is the single source of truth for tenant isolation
 * (security rule 1: never taken from the URL, body or headers).
 */
export interface AuthContext {
  userId: string;
  sessionId: string;
  email: string;
  name: string;
  isSuperAdmin: boolean;
  organizationId: string | null;
  organizationName: string | null;
  organizationStatus: 'ACTIVE' | 'SUSPENDED' | null;
  roleId: string | null;
  roleKey: string | null;
  roleName: string | null;
  /** Power level of the user's role (0 for Super Admin, who has no org role). */
  roleRank: number;
  permissions: ReadonlySet<string>;
  emailVerified: boolean;
  subscription: SubscriptionSummary | null;
}

export interface RequestStore {
  requestId: string;
  ip: string | null;
  userAgent: string | null;
  auth?: AuthContext;
}

const storage = new AsyncLocalStorage<RequestStore>();

/** Express middleware: gives every request its own store for the rest of its async work. */
export function requestContextMiddleware(req: Request, res: Response, next: NextFunction): void {
  const incoming = req.header('x-request-id');
  const requestId = incoming && /^[\w-]{8,64}$/.test(incoming) ? incoming : randomUUID();
  res.setHeader('x-request-id', requestId);
  storage.run(
    { requestId, ip: req.ip ?? null, userAgent: req.header('user-agent')?.slice(0, 300) ?? null },
    () => next(),
  );
}

export const RequestContext = {
  /** The current store, or undefined outside a request (e.g. in the seed script). */
  store(): RequestStore | undefined {
    return storage.getStore();
  },
  auth(): AuthContext | undefined {
    return storage.getStore()?.auth;
  },
  /** Runs a function with a given store (used by tests and background jobs). */
  run<T>(store: RequestStore, fn: () => T): T {
    return storage.run(store, fn);
  },
};
