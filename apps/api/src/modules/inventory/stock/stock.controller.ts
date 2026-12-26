import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import { CurrentAuth, RequirePermissions } from '../../../core/auth/access.decorators.js';
import type { AuthContext } from '../../../core/context/request-context.js';
import { IdParam } from '../../../core/validation/id-param.pipe.js';
import { ZodValidationPipe } from '../../../core/validation/zod-validation.pipe.js';
import { StockService } from './stock.service.js';

const adjustStockSchema = z.object({
  productId: z.string().uuid(),
  warehouseId: z.string().uuid(),
  quantityChange: z.number().refine((n) => n !== 0, 'Quantity change cannot be zero.'),
  /** Cost per unit for a stock increase; defaults to the product's average cost. */
  unitCost: z.number().min(0).optional(),
  note: z.string().max(500).optional(),
});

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

export type AdjustStockInput = z.infer<typeof adjustStockSchema>;
export type MovementListQuery = z.infer<typeof movementListQuerySchema>;

@ApiTags('inventory/stock')
@Controller('inventory/stock')
export class StockController {
  constructor(private readonly stock: StockService) {}

  @Get('balances')
  @RequirePermissions('inventory.read')
  @ApiOperation({ summary: 'Stock balances across all warehouses (optional filters)' })
  balances(@Query(new ZodValidationPipe(balanceQuerySchema)) query: z.infer<typeof balanceQuerySchema>) {
    return this.stock.balances(query);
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
  @ApiOperation({ summary: 'Manual stock adjustment (positive or negative)' })
  adjust(
    @CurrentAuth() auth: AuthContext,
    @Body(new ZodValidationPipe(adjustStockSchema)) body: AdjustStockInput,
  ) {
    return this.stock.adjust(body, auth.userId);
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
