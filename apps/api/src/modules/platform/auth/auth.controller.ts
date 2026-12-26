import { Body, Controller, Get, HttpCode, HttpStatus, Post, Req, Res } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import {
  acceptInviteSchema, loginSchema, registerSchema,
  type AcceptInviteInput, type LoginInput, type MeResponse, type RegisterInput,
} from '@stocklayer/shared';
import { AllowWhenReadOnly, Authenticated, CurrentAuth, Public } from '../../../core/auth/access.decorators.js';
import { clearSessionCookie, CSRF_COOKIE, SESSION_COOKIE, setCsrfCookie, setSessionCookie } from '../../../core/auth/cookies.js';
import { SessionService } from '../../../core/auth/session.service.js';
import { randomToken } from '../../../core/auth/tokens.js';
import { RequestContext, type AuthContext } from '../../../core/context/request-context.js';
import { Errors } from '../../../core/errors/app-error.js';
import { LimitPublic } from '../../../core/rate-limit/public-rate-limit.guard.js';
import { ZodValidationPipe } from '../../../core/validation/zod-validation.pipe.js';
import { AccountService } from '../account/account.service.js';
import { AuthService, toMeResponse, type ClientMeta } from './auth.service.js';

function clientMeta(): ClientMeta {
  const store = RequestContext.store();
  return { ip: store?.ip ?? null, userAgent: store?.userAgent ?? null };
}

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly sessions: SessionService,
    private readonly account: AccountService,
  ) {}

  @Get('csrf')
  @Public()
  @ApiOperation({ summary: 'Get (and set as cookie) the CSRF token to send in the X-CSRF-Token header' })
  csrf(@Req() req: Request, @Res({ passthrough: true }) res: Response): { csrfToken: string } {
    const existing: unknown = req.cookies?.[CSRF_COOKIE];
    if (typeof existing === 'string' && existing.length >= 32) return { csrfToken: existing };
    const token = randomToken();
    setCsrfCookie(res, token);
    return { csrfToken: token };
  }

  @Post('register')
  @Public()
  @LimitPublic('register')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Onboarding: create an organization with its Owner, settings and a 14-day trial' })
  async register(
    @Body(new ZodValidationPipe(registerSchema)) body: RegisterInput,
    @Res({ passthrough: true }) res: Response,
  ): Promise<MeResponse> {
    const { token } = await this.auth.register(body, clientMeta());
    const me = await this.startSession(token, res);
    // The owner gets a verification link (by SMTP, or in the API console without SMTP).
    await this.account.issueVerification(me.user.id, me.user.email, me.user.name);
    return me;
  }

  @Post('login')
  @Public()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Log in with email and password; sets the httpOnly session cookie' })
  async login(
    @Body(new ZodValidationPipe(loginSchema)) body: LoginInput,
    @Res({ passthrough: true }) res: Response,
  ): Promise<MeResponse> {
    const { token } = await this.auth.login(body, clientMeta());
    return this.startSession(token, res);
  }

  @Post('accept-invite')
  @Public()
  @LimitPublic('token')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Accept an invitation: set a password with the one-time link token and log in' })
  async acceptInvite(
    @Body(new ZodValidationPipe(acceptInviteSchema)) body: AcceptInviteInput,
    @Res({ passthrough: true }) res: Response,
  ): Promise<MeResponse> {
    const { token } = await this.auth.acceptInvite(body, clientMeta());
    return this.startSession(token, res);
  }

  @Post('logout')
  @Public()
  @AllowWhenReadOnly()
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Log out: revokes the session and clears the cookie' })
  async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response): Promise<void> {
    const token: unknown = req.cookies?.[SESSION_COOKIE];
    await this.auth.logout(typeof token === 'string' ? token : undefined);
    clearSessionCookie(res);
  }

  @Get('me')
  @Authenticated()
  @ApiOperation({ summary: 'The logged-in user, organization, role, permissions and subscription state' })
  me(@CurrentAuth() auth: AuthContext): MeResponse {
    return toMeResponse(auth);
  }

  /** Sets the session cookie, gives a fresh CSRF token (no token reuse across logins) and returns /me. */
  private async startSession(token: string, res: Response): Promise<MeResponse> {
    setSessionCookie(res, token);
    setCsrfCookie(res, randomToken());
    const resolved = await this.sessions.resolve(token);
    if (!resolved.ok) throw Errors.unauthenticated();
    return toMeResponse(resolved.auth);
  }
}
