import { Body, Controller, Get, HttpCode, HttpStatus, Param, Patch, Post } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import { CurrentAuth, RequirePermissions } from '../../../core/auth/access.decorators.js';
import type { AuthContext } from '../../../core/context/request-context.js';
import { IdParam } from '../../../core/validation/id-param.pipe.js';
import { ZodValidationPipe } from '../../../core/validation/zod-validation.pipe.js';
import { unitName } from '../products/units.js';
import { ReconciliationService } from './reconciliation.service.js';

const reconciliationLineSchema = z.object({
  productId: z.string().uuid(),
  countedQuantity: z.number().min(0),
  unit: unitName,
  note: z.string().max(500).optional(),
});

const createReconciliationSchema = z.object({
  warehouseId: z.string().uuid(),
  lines: z.array(reconciliationLineSchema).min(1).max(200),
  note: z.string().max(500).optional(),
});

export type CreateReconciliationInput = z.infer<typeof createReconciliationSchema>;

@ApiTags('inventory/reconciliation')
@Controller('inventory/reconciliation')
export class ReconciliationController {
  constructor(private readonly reconciliation: ReconciliationService) {}

  @Get()
  @RequirePermissions('inventory.read')
  @ApiOperation({ summary: 'List stock reconciliations' })
  list() {
    return this.reconciliation.list();
  }

  @Get(':id')
  @RequirePermissions('inventory.read')
  @ApiOperation({ summary: 'Get one reconciliation with its variance lines' })
  get(@Param('id', IdParam()) id: string) {
    return this.reconciliation.get(id);
  }

  @Post()
  @RequirePermissions('stock.adjust')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Start a stock reconciliation (physical count vs system stock)' })
  create(
    @CurrentAuth() auth: AuthContext,
    @Body(new ZodValidationPipe(createReconciliationSchema)) body: CreateReconciliationInput,
  ) {
    return this.reconciliation.create(body, auth.userId);
  }

  @Patch(':id/approve')
  @RequirePermissions('stock.adjust')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Approve a count (not your own) and apply the differences to stock' })
  approve(@CurrentAuth() auth: AuthContext, @Param('id', IdParam()) id: string) {
    return this.reconciliation.approve(id, auth.userId);
  }

  @Patch(':id/reject')
  @RequirePermissions('stock.adjust')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Reject a reconciliation without applying any changes' })
  reject(@CurrentAuth() auth: AuthContext, @Param('id', IdParam()) id: string) {
    return this.reconciliation.reject(id, auth.userId);
  }
}
