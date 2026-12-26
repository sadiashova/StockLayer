import { Controller, Get, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { RequirePermissions } from '../../core/auth/access.decorators.js';
import { ZodValidationPipe } from '../../core/validation/zod-validation.pipe.js';
import { FinanceService } from './finance.service.js';
import { profitQuerySchema, type ProfitQuery } from './procurement.schemas.js';

/** Finance reports (Member 3). Routes under /api/v1/finance. */
@ApiTags('finance')
@Controller('finance')
export class FinanceController {
  constructor(private readonly finance: FinanceService) {}

  @Get('valuation')
  @RequirePermissions('finance.read')
  @ApiOperation({ summary: 'Stock valuation per product and warehouse, FIFO next to WAC' })
  valuation() {
    return this.finance.valuation();
  }

  @Get('profit')
  @RequirePermissions('finance.read')
  @ApiOperation({ summary: 'Revenue, COGS (FIFO and WAC) and gross profit for a period' })
  profit(@Query(new ZodValidationPipe(profitQuerySchema)) query: ProfitQuery) {
    return this.finance.profit(query);
  }
}
