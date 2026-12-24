import { Module } from '@nestjs/common';
import { AuditController } from './audit/audit.controller.js';
import { DashboardController } from './dashboard/dashboard.controller.js';
import { AuthController } from './auth/auth.controller.js';
import { AuthService } from './auth/auth.service.js';
import { OrganizationController } from './organization/organization.controller.js';
import { RolesController } from './roles/roles.controller.js';
import { SubscriptionController } from './subscription/subscription.controller.js';
import { UsersController } from './users/users.controller.js';
import { UsersService } from './users/users.service.js';

/** Member 1's feature endpoints: auth, organization, users, roles, subscription, audit, approvals, admin. */
@Module({
  controllers: [AuthController, OrganizationController, UsersController, RolesController, AuditController, SubscriptionController, DashboardController],
  providers: [AuthService, UsersService],
})
export class PlatformModule {}
