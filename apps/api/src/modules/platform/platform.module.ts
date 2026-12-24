import { Module } from '@nestjs/common';
import { AccountController } from './account/account.controller.js';
import { AccountService } from './account/account.service.js';
import { ApprovalsController } from './approvals/approvals.controller.js';
import { ApprovalsService } from './approvals/approvals.service.js';
import { ReportsController } from './reports/reports.controller.js';
import { AdminController } from './admin/admin.controller.js';
import { AuditController } from './audit/audit.controller.js';
import { DashboardController } from './dashboard/dashboard.controller.js';
import { AuthController } from './auth/auth.controller.js';
import { AuthService } from './auth/auth.service.js';
import { OrganizationController } from './organization/organization.controller.js';
import { RolesController } from './roles/roles.controller.js';
import { SubscriptionController } from './subscription/subscription.controller.js';
import { UsersController } from './users/users.controller.js';
import { UsersService } from './users/users.service.js';
import { SubscriptionService } from './subscription/subscription.service.js';

/** Member 1's feature endpoints: auth, organization, users, roles, subscription, audit, approvals, admin. */
@Module({
  controllers: [AuthController, OrganizationController, UsersController, RolesController, AuditController, SubscriptionController, DashboardController, AdminController, AccountController, ApprovalsController, ReportsController],
  providers: [AuthService, UsersService, SubscriptionService, AccountService, ApprovalsService],
  exports: [ApprovalsService],
})
export class PlatformModule {}
