import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post, Query, Res } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { z } from 'zod';
import { CurrentAuth, RequirePermissions } from '../../../core/auth/access.decorators.js';
import type { AuthContext } from '../../../core/context/request-context.js';
import { ReportService } from '../../../core/reports/report.service.js';
import { IdParam } from '../../../core/validation/id-param.pipe.js';
import { ZodValidationPipe } from '../../../core/validation/zod-validation.pipe.js';
import { AdjustmentsService } from '../adjustments/adjustments.service.js';
import { adjustStockBodySchema, type AdjustStockBody } from './stock.schemas.js';
import { StockService } from './stock.service.js';

const balanceQuerySchema = z.object({
  productId: z.string().uuid().optional(),
  warehouseId: z.string().uuid().optional(),
});

const movementListQuerySchema = z.object({
  productId: z.string().uuid().optional(),
  warehouseId: z.string().uuid().optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

export type MovementListQuery = z.infer<typeof movementListQuerySchema>;

@ApiTags('inventory/stock')
@Controller('inventory/stock')
export class StockController {
  constructor(
    private readonly stock: StockService,
    private readonly adjustments: AdjustmentsService,
    private readonly reports: ReportService,
  ) {}

  @Get('balances')
  @RequirePermissions('inventory.read')
  @ApiOperation({ summary: 'Stock balances across all warehouses (optional filters)' })
  balances(@Query(new ZodValidationPipe(balanceQuerySchema)) query: z.infer<typeof balanceQuerySchema>) {
    return this.stock.balances(query);
  }

  @Get('balances/export')
  @RequirePermissions('inventory.read')
  @ApiOperation({ summary: 'Stock balances as CSV (same filters)' })
  async exportBalances(
    @Query(new ZodValidationPipe(balanceQuerySchema)) query: z.infer<typeof balanceQuerySchema>,
    @Res({ passthrough: true }) res: Response,
  ): Promise<string> {
    return this.reports.csv(res, await this.reports.build(await this.stock.balancesReport(query)));
  }

  @Get('in-transit')
  @RequirePermissions('inventory.read')
  @ApiOperation({ summary: 'Goods on the way between warehouses (dispatched, not received yet)' })
  inTransit(@Query(new ZodValidationPipe(balanceQuerySchema)) query: z.infer<typeof balanceQuerySchema>) {
    return this.stock.inTransit(query);
  }

  @Get('movements')
  @RequirePermissions('inventory.read')
  @ApiOperation({ summary: 'Paginated stock movement ledger' })
  movements(@Query(new ZodValidationPipe(movementListQuerySchema)) query: MovementListQuery) {
    return this.stock.movements(query);
  }

  @Get('low-stock')
  @RequirePermissions('inventory.read')
  @ApiOperation({ summary: 'Products whose available stock is at or below their minimum level' })
  lowStock() {
    return this.stock.lowStockProducts();
  }

  @Post('adjust')
  @RequirePermissions('stock.adjust')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Manual stock adjustment. 200 = applied; 202 = large change, waiting for approval by another person' })
  async adjust(
    @CurrentAuth() auth: AuthContext,
    @Body(new ZodValidationPipe(adjustStockBodySchema)) body: AdjustStockBody,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.adjustments.adjust(auth, body);
    if (result.status === 'PENDING_APPROVAL') res.status(HttpStatus.ACCEPTED);
    return result;
  }

  @Get('products/:id/history')
  @RequirePermissions('inventory.read')
  @ApiOperation({ summary: 'Full movement history for one product' })
  productHistory(
    @Param('id', IdParam()) id: string,
    @Query(new ZodValidationPipe(movementListQuerySchema)) query: MovementListQuery,
  ) {
    return this.stock.movements({ ...query, productId: id });
  }
}
