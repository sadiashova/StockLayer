import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  approvalListQuerySchema, createApprovalSchema, decideApprovalSchema,
  type ApprovalListQuery, type ApprovalSummary, type CreateApprovalInput, type DecideApprovalInput, type Paginated,
} from '@stocklayer/shared';
import { CurrentAuth, RequirePermissions } from '../../../core/auth/access.decorators.js';
import type { AuthContext } from '../../../core/context/request-context.js';
import { IdParam } from '../../../core/validation/id-param.pipe.js';
import { ZodValidationPipe } from '../../../core/validation/zod-validation.pipe.js';
import { ApprovalsService } from './approvals.service.js';

@ApiTags('approvals')
@Controller('approvals')
export class ApprovalsController {
  constructor(private readonly approvals: ApprovalsService) {}

  @Get('types')
  @RequirePermissions('approvals.request')
  @ApiOperation({ summary: 'Request types that can be sent for approval' })
  types(): { type: string; label: string }[] {
    return this.approvals.types();
  }

  @Get('types/:type/options')
  @RequirePermissions('approvals.request')
  @ApiOperation({ summary: 'Choices for the request form of one type (e.g. users and roles for a role change)' })
  options(@Param('type') type: string): Promise<unknown> {
    return this.approvals.options(type);
  }

  @Get()
  @RequirePermissions('approvals.request')
  @ApiOperation({ summary: 'Approval requests (approvers see all, others their own)' })
  list(@CurrentAuth() auth: AuthContext, @Query(new ZodValidationPipe(approvalListQuerySchema)) q: ApprovalListQuery): Promise<Paginated<ApprovalSummary>> {
    return this.approvals.list(auth, q);
  }

  @Post()
  @RequirePermissions('approvals.request')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Ask for approval of an action' })
  create(@CurrentAuth() auth: AuthContext, @Body(new ZodValidationPipe(createApprovalSchema)) body: CreateApprovalInput): Promise<ApprovalSummary> {
    return this.approvals.create(auth, body);
  }

  @Post(':id/decision')
  @RequirePermissions('approvals.decide')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Approve (runs the action) or deny a request. Never your own request.' })
  decide(
    @CurrentAuth() auth: AuthContext,
    @Param('id', IdParam()) id: string,
    @Body(new ZodValidationPipe(decideApprovalSchema)) body: DecideApprovalInput,
  ): Promise<ApprovalSummary> {
    return this.approvals.decide(auth, id, body.decision, body.note);
  }

  @Post(':id/cancel')
  @RequirePermissions('approvals.request')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Cancel your own pending request' })
  cancel(@CurrentAuth() auth: AuthContext, @Param('id', IdParam()) id: string): Promise<ApprovalSummary> {
    return this.approvals.cancel(auth, id);
  }
}
