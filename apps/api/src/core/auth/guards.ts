import { CanActivate, ExecutionContext, HttpStatus, Injectable, Logger } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { AuditService } from '../audit/audit.service.js';
import { RequestContext } from '../context/request-context.js';
import { AppError, Errors } from '../errors/app-error.js';
import { ACCESS_KEY, READ_ONLY_ALLOWED_KEY, type AccessRule } from './access.decorators.js';
import { CSRF_COOKIE, CSRF_HEADER, SESSION_COOKIE } from './cookies.js';
import { SessionService } from './session.service.js';
import { safeEqual } from './tokens.js';

// The global guards run in this order on EVERY request (see core.module.ts):
//   0. PublicRateLimitGuard - limits requests per IP on public endpoints (core/rate-limit)
//   1. CsrfGuard      - write requests must carry the CSRF token
//   2. AuthGuard      - loads the session; checks user + organization status
//   3. AccessGuard    - deny by default; checks the route's access rule
//   4. ReadOnlyGuard  - blocks writes when the trial ended without payment

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

function ruleFor(reflector: Reflector, ctx: ExecutionContext): AccessRule | undefined {
  return reflector.getAllAndOverride<AccessRule>(ACCESS_KEY, [ctx.getHandler(), ctx.getClass()]);
}

@Injectable()
export class CsrfGuard implements CanActivate {
  canActivate(ctx: ExecutionContext): boolean {
    const req = ctx.switchToHttp().getRequest<Request>();
    if (SAFE_METHODS.has(req.method)) return true;
    const cookie: unknown = req.cookies?.[CSRF_COOKIE];
    const header = req.header(CSRF_HEADER);
    if (typeof cookie !== 'string' || !cookie || !header || !safeEqual(cookie, header)) throw Errors.csrf();
    return true;
  }
}

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly sessions: SessionService,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const req = ctx.switchToHttp().getRequest<Request>();
    const isPublic = ruleFor(this.reflector, ctx)?.type === 'public';
    const store = RequestContext.store();
    if (!store) throw new Error('Request context missing: requestContextMiddleware is not installed.');

    const token: unknown = req.cookies?.[SESSION_COOKIE];
    if (typeof token !== 'string' || !token) {
      if (isPublic) return true;
      throw Errors.unauthenticated();
    }

    const resolved = await this.sessions.resolve(token);
    if (resolved.ok) {
      store.auth = resolved.auth;
      return true;
    }
    if (isPublic) return true;
    if (resolved.reason === 'NOT_FOUND') throw Errors.unauthenticated();
    if (resolved.reason === 'ORG_SUSPENDED') {
      throw new AppError(
        HttpStatus.FORBIDDEN,
        'ORG_SUSPENDED',
        'Your organization is suspended, so nobody in it can use StockLayer right now. Contact the platform administrator to reactivate it.',
      );
    }
    throw new AppError(
      HttpStatus.FORBIDDEN,
      'ACCOUNT_DEACTIVATED',
      'Your account is deactivated. Ask an administrator of your organization to reactivate it.',
    );
  }
}

@Injectable()
export class AccessGuard implements CanActivate {
  private readonly logger = new Logger('AccessGuard');

  constructor(
    private readonly reflector: Reflector,
    private readonly audit: AuditService,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const rule = ruleFor(this.reflector, ctx);
    const route = `${ctx.getClass().name}.${ctx.getHandler().name}`;

    if (!rule) {
      // Deny by default (rule 5): a route without an access decorator is a programming mistake.
      this.logger.error(`Route ${route} has no access rule; request denied.`);
      throw Errors.forbidden('This endpoint is not available.');
    }
    if (rule.type === 'public') return true;

    const auth = RequestContext.auth();
    if (!auth) throw Errors.unauthenticated();
    if (rule.type === 'authenticated') return true;

    if (rule.type === 'superAdmin') {
      if (auth.isSuperAdmin) return true;
      await this.deny(route, 'NOT_SUPER_ADMIN');
      throw Errors.forbidden('Only a platform Super Admin can do this.');
    }

    // rule.type === 'permissions'
    if (auth.isSuperAdmin || !auth.organizationId) {
      await this.deny(route, 'NO_ORGANIZATION');
      throw Errors.forbidden('Super Admins work only in the platform admin area.');
    }
    const missing = rule.permissions.filter((p) => !auth.permissions.has(p));
    if (missing.length > 0) {
      await this.deny(route, 'MISSING_PERMISSION', missing);
      throw Errors.forbidden();
    }
    return true;
  }

  private deny(route: string, reason: string, missing: string[] = []): Promise<void> {
    return this.audit.log({
      action: 'access.denied',
      outcome: 'FAILURE',
      errorMessage: reason,
      metadata: { route, missing },
    });
  }
}

@Injectable()
export class ReadOnlyGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(ctx: ExecutionContext): boolean {
    const req = ctx.switchToHttp().getRequest<Request>();
    if (SAFE_METHODS.has(req.method)) return true;
    const auth = RequestContext.auth();
    if (!auth?.subscription?.readOnly) return true;
    const allowed = this.reflector.getAllAndOverride<boolean>(READ_ONLY_ALLOWED_KEY, [ctx.getHandler(), ctx.getClass()]);
    if (allowed) return true;
    throw new AppError(
      HttpStatus.FORBIDDEN,
      'SUBSCRIPTION_READ_ONLY',
      'Your free trial has ended, so StockLayer is read-only for now. You can still view your data. The organization Owner can choose a plan on the Subscription page to continue.',
    );
  }
}
