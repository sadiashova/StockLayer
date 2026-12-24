import { Module } from '@nestjs/common';
import { AuthController } from './auth/auth.controller.js';
import { AuthService } from './auth/auth.service.js';

/** Member 1's feature endpoints: auth, organization, users, subscription, audit, approvals, admin. */
@Module({
  controllers: [AuthController],
  providers: [AuthService],
})
export class PlatformModule {}
