// Helpers for unit tests of guards: a fake ExecutionContext and a ready AuthContext.
import type { ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { AuthContext, RequestStore } from '../../src/core/context/request-context.js';

export function fakeContext(req: Partial<{ method: string; cookies: Record<string, string>; headers: Record<string, string> }>): ExecutionContext {
  const headers = Object.fromEntries(Object.entries(req.headers ?? {}).map(([k, v]) => [k.toLowerCase(), v]));
  const request = {
    method: req.method ?? 'GET',
    cookies: req.cookies ?? {},
    header: (name: string) => headers[name.toLowerCase()],
  };
  class FakeController {}
  function fakeHandler() {}
  return {
    switchToHttp: () => ({ getRequest: () => request, getResponse: () => ({}) }),
    getHandler: () => fakeHandler,
    getClass: () => FakeController,
  } as unknown as ExecutionContext;
}

/** A Reflector that returns the given metadata for any key lookup. */
export function reflectorWith(values: Record<string, unknown>): Reflector {
  return { getAllAndOverride: (key: string) => values[key] } as unknown as Reflector;
}

export function authContext(overrides: Partial<AuthContext> = {}): AuthContext {
  return {
    userId: 'user-1',
    sessionId: 'session-1',
    email: 'user@a.test',
    name: 'User',
    isSuperAdmin: false,
    organizationId: 'org-a',
    organizationName: 'Org A',
    organizationStatus: 'ACTIVE',
    roleId: 'role-1',
    roleKey: 'ORG_ADMIN',
    roleName: 'Organization Admin',
    roleRank: 80,
    permissions: new Set(['users.read']),
    emailVerified: true,
    subscription: null,
    ...overrides,
  };
}

export function store(auth?: AuthContext): RequestStore {
  return { requestId: 'req-1', ip: '127.0.0.1', userAgent: 'vitest', auth };
}
