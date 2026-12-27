import { Body, Controller, Get, HttpCode, HttpStatus, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import { CurrentAuth, RequirePermissions } from '../../../core/auth/access.decorators.js';
import type { AuthContext } from '../../../core/context/request-context.js';
import { IdParam } from '../../../core/validation/id-param.pipe.js';
import { ZodValidationPipe } from '../../../core/validation/zod-validation.pipe.js';
import { unitName } from '../products/units.js';
import { TransfersService } from './transfers.service.js';

const transferItemSchema = z.object({
  productId: z.string().uuid(),
  quantityRequested: z.number().positive(),
  unit: unitName,
});

const createTransferSchema = z.object({
  fromWarehouseId: z.string().uuid(),
  toWarehouseId: z.string().uuid(),
  items: z.array(transferItemSchema).min(1).max(100),
  note: z.string().max(500).optional(),
});

const receiveItemSchema = z.object({
  transferItemId: z.string().uuid(),
  quantityReceived: z.number().min(0),
  note: z.string().max(500).optional(),
});

const receiveTransferSchema = z.object({
  items: z.array(receiveItemSchema).min(1).max(100),
});

const closeShortSchema = z.object({
  note: z.string().trim().min(3, 'Write what happened to the missing units.').max(500),
});

const rejectSchema = z.object({ note: z.string().max(500).optional() });

const transferListQuerySchema = z.object({
  status: z
    .enum(['DRAFT', 'PENDING_APPROVAL', 'APPROVED', 'DISPATCHED', 'PARTIALLY_RECEIVED', 'RECEIVED', 'CLOSED_SHORT', 'CANCELLED'])
    .optional(),
});

export type CreateTransferInput = z.infer<typeof createTransferSchema>;
export type ReceiveTransferInput = z.infer<typeof receiveTransferSchema>;
export type CloseShortInput = z.infer<typeof closeShortSchema>;
export type TransferListQuery = z.infer<typeof transferListQuerySchema>;

@ApiTags('inventory/transfers')
@Controller('inventory/transfers')
export class TransfersController {
  constructor(private readonly transfers: TransfersService) {}

  @Get()
  @RequirePermissions('inventory.read')
  @ApiOperation({ summary: 'List inter-warehouse transfers' })
  list(@Query(new ZodValidationPipe(transferListQuerySchema)) query: TransferListQuery) {
    return this.transfers.list(query);
  }

  @Get(':id')
  @RequirePermissions('inventory.read')
  @ApiOperation({ summary: 'Get one transfer with its items' })
  get(@Param('id', IdParam()) id: string) {
    return this.transfers.get(id);
  }

  @Post()
  @RequirePermissions('inventory.manage')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Create a transfer request' })
  create(
    @CurrentAuth() auth: AuthContext,
    @Body(new ZodValidationPipe(createTransferSchema)) body: CreateTransferInput,
  ) {
    return this.transfers.create(body, auth.userId);
  }

  @Patch(':id/approve')
  @RequirePermissions('transfers.approve')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Approve a pending transfer request (not your own request)' })
  approve(@CurrentAuth() auth: AuthContext, @Param('id', IdParam()) id: string) {
    return this.transfers.approve(id, auth.userId);
  }

  @Patch(':id/dispatch')
  @RequirePermissions('inventory.manage')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Dispatch an approved transfer (deducts stock from source warehouse)' })
  dispatch(@CurrentAuth() auth: AuthContext, @Param('id', IdParam()) id: string) {
    return this.transfers.dispatch(id, auth.userId);
  }

  @Patch(':id/receive')
  @RequirePermissions('inventory.manage')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Record receipt at the destination warehouse (supports partial receipt)' })
  receive(
    @CurrentAuth() auth: AuthContext,
    @Param('id', IdParam()) id: string,
    @Body(new ZodValidationPipe(receiveTransferSchema)) body: ReceiveTransferInput,
  ) {
    return this.transfers.receive(id, body, auth.userId);
  }

  @Patch(':id/reject')
  @RequirePermissions('transfers.approve')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Reject or cancel a transfer that has not been dispatched' })
  reject(
    @CurrentAuth() auth: AuthContext,
    @Param('id', IdParam()) id: string,
    @Body(new ZodValidationPipe(rejectSchema)) body: z.infer<typeof rejectSchema>,
  ) {
    return this.transfers.reject(id, auth.userId, body.note);
  }

  @Patch(':id/close-short')
  @RequirePermissions('transfers.approve')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Close a transfer where less arrived than was sent (records the discrepancy)' })
  closeShort(
    @CurrentAuth() auth: AuthContext,
    @Param('id', IdParam()) id: string,
    @Body(new ZodValidationPipe(closeShortSchema)) body: CloseShortInput,
  ) {
    return this.transfers.closeShort(id, body, auth.userId);
  }
}
