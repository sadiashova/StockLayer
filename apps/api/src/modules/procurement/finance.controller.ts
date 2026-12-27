import { Body, Controller, Get, HttpCode, HttpStatus, Param, Patch, Post, Query, Res } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { CurrentAuth, RequirePermissions } from '../../core/auth/access.decorators.js';
import type { AuthContext } from '../../core/context/request-context.js';
import { ReportService } from '../../core/reports/report.service.js';
import { IdParam } from '../../core/validation/id-param.pipe.js';
import { ZodValidationPipe } from '../../core/validation/zod-validation.pipe.js';
import { FinanceService } from './finance.service.js';
import { PayablesService } from './payables.service.js';
import {
  createPaymentSchema,
  paymentListQuerySchema,
  profitQuerySchema,
  statementQuerySchema,
  voidPaymentSchema,
  type CreatePaymentInput,
  type PaymentListQuery,
  type ProfitQuery,
} from './procurement.schemas.js';

/** Finance reports (Member 3). Routes under /api/v1/finance. */
@ApiTags('finance')
@Controller('finance')
export class FinanceController {
  constructor(
    private readonly finance: FinanceService,
    private readonly reports: ReportService,
    private readonly payables: PayablesService,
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

  // ── Supplier payments ───────────────────────────────────────────────────────

  @Get('payables')
  @RequirePermissions('finance.read')
  @ApiOperation({ summary: 'Received, sent back, paid and owed per supplier' })
  payablesPerSupplier() {
    return this.payables.payables();
  }

  @Get('payables/statement')
  @RequirePermissions('finance.read')
  @ApiOperation({ summary: 'Account history of one supplier with the running amount owed' })
  async statement(@Query(new ZodValidationPipe(statementQuerySchema)) q: { supplierId: string }) {
    return this.reports.build(await this.payables.statement(q.supplierId));
  }

  @Get('payables/statement/export')
  @RequirePermissions('finance.read')
  @ApiOperation({ summary: 'Supplier statement as CSV' })
  async exportStatement(@Query(new ZodValidationPipe(statementQuerySchema)) q: { supplierId: string }, @Res({ passthrough: true }) res: Response) {
    return this.reports.csv(res, await this.statement(q));
  }

  @Get('payments')
  @RequirePermissions('finance.read')
  @ApiOperation({ summary: 'Payments to suppliers, newest first' })
  payments(@Query(new ZodValidationPipe(paymentListQuerySchema)) q: PaymentListQuery) {
    return this.payables.listPayments(q);
  }

  @Post('payments')
  @RequirePermissions('finance.manage')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Record a payment (409 when it is more than what is owed)' })
  createPayment(@CurrentAuth() auth: AuthContext, @Body(new ZodValidationPipe(createPaymentSchema)) body: CreatePaymentInput) {
    return this.payables.createPayment(body, auth.userId);
  }

  @Patch('payments/:id/void')
  @RequirePermissions('finance.manage')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Void a wrong payment with a reason; it stays in the history' })
  voidPayment(@CurrentAuth() auth: AuthContext, @Param('id', IdParam()) id: string, @Body(new ZodValidationPipe(voidPaymentSchema)) body: { reason: string }) {
    return this.payables.voidPayment(id, body.reason, auth.userId);
  }
}
