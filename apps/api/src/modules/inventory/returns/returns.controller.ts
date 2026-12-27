import { Body, Controller, Get, HttpCode, HttpStatus, Param, Patch, Post } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import { CurrentAuth, RequirePermissions } from '../../../core/auth/access.decorators.js';
import type { AuthContext } from '../../../core/context/request-context.js';
import { IdParam } from '../../../core/validation/id-param.pipe.js';
import { ZodValidationPipe } from '../../../core/validation/zod-validation.pipe.js';
import { ReturnsService } from './returns.service.js';

const returnItemSchema = z.object({
  /** The sold order line being returned (its product and price come from the sale). */
  salesOrderItemId: z.string().uuid(),
  quantityReturned: z.number().positive(),
  note: z.string().max(500).optional(),
});

const createReturnSchema = z.object({
  salesOrderId: z.string().uuid(),
  /** Where the goods come back to; defaults to the warehouse the sale shipped from. */
  warehouseId: z.string().uuid().optional(),
  items: z.array(returnItemSchema).min(1).max(100),
  note: z.string().max(500).optional(),
});

const inspectItemSchema = z.object({
  returnItemId: z.string().uuid(),
  disposition: z.enum(['AVAILABLE', 'DAMAGED', 'QUARANTINED']),
  note: z.string().max(500).optional(),
});

const inspectReturnSchema = z.object({
  items: z.array(inspectItemSchema).min(1).max(100),
});

export type CreateReturnInput = z.infer<typeof createReturnSchema>;
export type InspectReturnInput = z.infer<typeof inspectReturnSchema>;

@ApiTags('inventory/returns')
@Controller('inventory/returns')
export class ReturnsController {
  constructor(private readonly returns: ReturnsService) {}

  @Get()
  @RequirePermissions('inventory.read')
  @ApiOperation({ summary: 'List product returns' })
  list() {
    return this.returns.list();
  }

  @Get(':id')
  @RequirePermissions('inventory.read')
  @ApiOperation({ summary: 'Get one return with items' })
  get(@Param('id', IdParam()) id: string) {
    return this.returns.get(id);
  }

  @Post()
  @RequirePermissions('sales.manage')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Create a return request for dispatched sales order lines' })
  create(
    @CurrentAuth() auth: AuthContext,
    @Body(new ZodValidationPipe(createReturnSchema)) body: CreateReturnInput,
  ) {
    return this.returns.create(body, auth.userId);
  }

  @Patch(':id/inspect')
  @RequirePermissions('inventory.manage')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Inspect returned items and decide disposition (restock / damaged / quarantine)' })
  inspect(
    @CurrentAuth() auth: AuthContext,
    @Param('id', IdParam()) id: string,
    @Body(new ZodValidationPipe(inspectReturnSchema)) body: InspectReturnInput,
  ) {
    return this.returns.inspect(id, body, auth.userId);
  }
}
