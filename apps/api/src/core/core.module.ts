import { Global, Module } from '@nestjs/common';
import { APP_FILTER, APP_GUARD } from '@nestjs/core';
import { ThrottlerModule } from '@nestjs/throttler';
import { AuditService } from './audit/audit.service.js';
import { AccessGuard, AuthGuard, CsrfGuard, ReadOnlyGuard } from './auth/guards.js';
import { SessionService } from './auth/session.service.js';
import { UserTokenService } from './auth/user-token.service.js';
import { PlanLimitService } from './limits/plan-limit.service.js';
import { MailerService, mailTransportProvider } from './mail/mailer.service.js';
import { PublicRateLimitGuard, throttlerOptions } from './rate-limit/public-rate-limit.guard.js';
import { ReportService } from './reports/report.service.js';
import { TenantPrismaService } from './tenancy/tenant-prisma.service.js';
import { AllExceptionsFilter } from './errors/all-exceptions.filter.js';

/**
 * Shared security building blocks, available everywhere.
 * The guards are global: they run on every route of every module (also
 * Member 2's and Member 3's), in the order they are listed here.
 */
@Global()
@Module({
  imports: [ThrottlerModule.forRoot(throttlerOptions)],
  providers: [
    SessionService,
    AuditService,
    TenantPrismaService,
    UserTokenService,
    MailerService,
    mailTransportProvider,
    PlanLimitService,
    ReportService,
    { provide: APP_GUARD, useClass: PublicRateLimitGuard },
    { provide: APP_GUARD, useClass: CsrfGuard },
    { provide: APP_GUARD, useClass: AuthGuard },
    { provide: APP_GUARD, useClass: AccessGuard },
    { provide: APP_GUARD, useClass: ReadOnlyGuard },
    { provide: APP_FILTER, useClass: AllExceptionsFilter },
  ],
  exports: [SessionService, AuditService, TenantPrismaService, UserTokenService, MailerService, PlanLimitService, ReportService],
})
export class CoreModule {}
