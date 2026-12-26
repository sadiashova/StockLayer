import { Controller, Get, Query, Res } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { RequirePermissions } from '../../core/auth/access.decorators.js';
import { ReportService } from '../../core/reports/report.service.js';
import { ZodValidationPipe } from '../../core/validation/zod-validation.pipe.js';
import { FinanceService } from './finance.service.js';
import { profitQuerySchema, type ProfitQuery } from './procurement.schemas.js';

/** Finance reports (Member 3). Routes under /api/v1/finance. */
@ApiTags('finance')
@Controller('finance')
export class FinanceController {
  constructor(
    private readonly finance: FinanceService,
    private readonly reports: ReportService,
  ) {}

  @Get('valuation')
  @RequirePermissions('finance.read')
  @ApiOperation({ summary: 'Stock valuation per product and warehouse, FIFO next to WAC' })
  valuation() {
    return this.finance.valuation();
  }

  @Get('valuation/export')
  @RequirePermissions('finance.read')
  @ApiOperation({ summary: 'Stock valuation as CSV' })
  async exportValuation(@Res({ passthrough: true }) res: Response): Promise<string> {
    return this.reports.csv(res, await this.reports.build(await this.finance.valuationReport()));
  }

  @Get('profit/export')
  @RequirePermissions('finance.read')
  @ApiOperation({ summary: 'Profit by product as CSV' })
  async exportProfit(@Query(new ZodValidationPipe(profitQuerySchema)) query: ProfitQuery, @Res({ passthrough: true }) res: Response): Promise<string> {
    return this.reports.csv(res, await this.reports.build(await this.finance.profitReport(query)));
  }

  @Get('profit')
  @RequirePermissions('finance.read')
  @ApiOperation({ summary: 'Revenue, COGS (FIFO and WAC) and gross profit for a period' })
  profit(@Query(new ZodValidationPipe(profitQuerySchema)) query: ProfitQuery) {
    return this.finance.profit(query);
  }
}
