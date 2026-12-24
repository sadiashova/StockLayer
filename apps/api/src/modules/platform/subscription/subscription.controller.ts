import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Post } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { choosePlanSchema, type ChoosePlanInput, type SubscriptionOverview } from '@stocklayer/shared';
import { AllowWhenReadOnly, RequirePermissions } from '../../../core/auth/access.decorators.js';
import { ZodValidationPipe } from '../../../core/validation/zod-validation.pipe.js';
import { SubscriptionService } from './subscription.service.js';

@ApiTags('subscription')
@Controller('subscription')
export class SubscriptionController {
  constructor(private readonly subscriptions: SubscriptionService) {}

  @Get()
  @RequirePermissions('subscription.read')
  @ApiOperation({ summary: 'Current plan and status, usage against the plan limits, and all plans to compare' })
  overview(): Promise<SubscriptionOverview> {
    return this.subscriptions.overview();
  }

  @Post('demo-payment')
  @RequirePermissions('subscription.manage')
  @AllowWhenReadOnly() // the Owner must be able to pay after the trial ended
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'DEMO ONLY (no real payment): pay for a plan after or during the trial' })
  demoPayment(@Body(new ZodValidationPipe(choosePlanSchema)) body: ChoosePlanInput): Promise<SubscriptionOverview> {
    return this.subscriptions.demoPayment(body.planCode);
  }

  @Post('change-plan')
  @RequirePermissions('subscription.manage')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Upgrade now, or schedule a downgrade for the end of the current period' })
  changePlan(@Body(new ZodValidationPipe(choosePlanSchema)) body: ChoosePlanInput): Promise<SubscriptionOverview> {
    return this.subscriptions.changePlan(body.planCode);
  }

  @Delete('pending-change')
  @RequirePermissions('subscription.manage')
  @ApiOperation({ summary: 'Cancel a scheduled downgrade' })
  cancelPending(): Promise<SubscriptionOverview> {
    return this.subscriptions.cancelPendingChange();
  }
}
