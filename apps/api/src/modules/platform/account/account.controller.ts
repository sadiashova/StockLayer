import { Body, Controller, Get, HttpCode, HttpStatus, Post } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  changePasswordSchema, passwordResetConfirmSchema, passwordResetRequestSchema, verifyEmailConfirmSchema,
  type AccountActivity, type ChangePasswordInput, type OrgFailedLoginUser, type PasswordResetConfirmInput,
  type PasswordResetRequestInput, type VerifyEmailConfirmInput,
} from '@stocklayer/shared';
import { AllowWhenReadOnly, Authenticated, CurrentAuth, Public, RequirePermissions } from '../../../core/auth/access.decorators.js';
import type { AuthContext } from '../../../core/context/request-context.js';
import { LimitPublic } from '../../../core/rate-limit/public-rate-limit.guard.js';
import { ZodValidationPipe } from '../../../core/validation/zod-validation.pipe.js';
import { AccountService } from './account.service.js';

@ApiTags('account')
@Controller()
export class AccountController {
  constructor(private readonly account: AccountService) {}

  @Post('auth/password-reset/request')
  @Public()
  @LimitPublic('resetRequest')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Send a password reset link (by SMTP, or in the API console without SMTP). Same answer for every email.' })
  requestReset(@Body(new ZodValidationPipe(passwordResetRequestSchema)) body: PasswordResetRequestInput): Promise<void> {
    return this.account.requestPasswordReset(body.email);
  }

  @Post('auth/password-reset/confirm')
  @Public()
  @LimitPublic('token')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Set a new password with the one-time reset link; logs out all sessions' })
  confirmReset(@Body(new ZodValidationPipe(passwordResetConfirmSchema)) body: PasswordResetConfirmInput): Promise<void> {
    return this.account.confirmPasswordReset(body.token, body.password);
  }

  @Post('auth/verify-email/confirm')
  @Public()
  @LimitPublic('token')
  @AllowWhenReadOnly()
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Confirm an email address with the one-time verification link' })
  confirmVerification(@Body(new ZodValidationPipe(verifyEmailConfirmSchema)) body: VerifyEmailConfirmInput): Promise<void> {
    return this.account.confirmVerification(body.token);
  }

  @Post('account/verify-email')
  @Authenticated()
  @AllowWhenReadOnly()
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Send (again) the email verification link for the logged-in user' })
  sendVerification(@CurrentAuth() auth: AuthContext): Promise<void> {
    return this.account.sendVerification(auth);
  }

  @Post('account/password')
  @Authenticated()
  @AllowWhenReadOnly() // security actions must work even when the trial has ended
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Change the own password (needs the current one); other sessions are logged out' })
  changePassword(@CurrentAuth() auth: AuthContext, @Body(new ZodValidationPipe(changePasswordSchema)) body: ChangePasswordInput): Promise<void> {
    return this.account.changePassword(auth, body.currentPassword, body.newPassword);
  }

  @Get('account/activity')
  @Authenticated()
  @ApiOperation({ summary: 'Own account status, login history and recent actions' })
  activity(@CurrentAuth() auth: AuthContext): Promise<AccountActivity> {
    return this.account.activity(auth);
  }

  @Get('security/failed-logins')
  @RequirePermissions('users.manage')
  @ApiOperation({ summary: 'Users of the organization with failed logins (7 days) or a current lock' })
  failedLogins(): Promise<OrgFailedLoginUser[]> {
    return this.account.orgFailedLogins();
  }
}
