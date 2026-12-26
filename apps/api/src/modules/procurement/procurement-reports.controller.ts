import { Controller, Get, Query, Res } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { reportFilterSchema, type ReportFilter } from '@stocklayer/shared';
import type { Response } from 'express';
import { RequirePermissions } from '../../core/auth/access.decorators.js';
import { ReportService } from '../../core/reports/report.service.js';
import { ZodValidationPipe } from '../../core/validation/zod-validation.pipe.js';
import { ProcurementReportsService } from './procurement-reports.service.js';
import {
  agingReportSchema,
  analysisReportSchema,
  profitabilityReportSchema,
  purchaseReportSchema,
  type AgingReportQuery,
  type AnalysisReportQuery,
  type ProfitabilityReportQuery,
  type PurchaseReportQuery,
} from './procurement.schemas.js';

/** Every report has a page version (JSON) and a CSV version with the same filters and numbers. */
@ApiTags('procurement/reports')
@Controller('procurement/reports')
export class ProcurementReportsController {
  constructor(
    private readonly data: ProcurementReportsService,
    private readonly reports: ReportService,
  ) {}

  @Get('purchases')
  @RequirePermissions('procurement.read')
  @ApiOperation({ summary: 'Goods received minus goods sent back, by supplier, product or month' })
  async purchases(@Query(new ZodValidationPipe(purchaseReportSchema)) q: PurchaseReportQuery) {
    return this.reports.build(await this.data.purchases(q));
  }

  @Get('purchases/export')
  @RequirePermissions('procurement.read')
  @ApiOperation({ summary: 'Goods received minus goods sent back, by supplier, product or month (CSV)' })
  async exportPurchases(@Query(new ZodValidationPipe(purchaseReportSchema)) q: PurchaseReportQuery, @Res({ passthrough: true }) res: Response) {
    return this.reports.csv(res, await this.purchases(q));
  }

  @Get('suppliers')
  @RequirePermissions('procurement.read')
  @ApiOperation({ summary: 'Supplier performance; paid and owed only with finance.read' })
  async suppliers(@Query(new ZodValidationPipe(reportFilterSchema)) q: ReportFilter) {
    return this.reports.build(await this.data.suppliers(q));
  }

  @Get('suppliers/export')
  @RequirePermissions('procurement.read')
  @ApiOperation({ summary: 'Supplier performance; paid and owed only with finance.read (CSV)' })
  async exportSuppliers(@Query(new ZodValidationPipe(reportFilterSchema)) q: ReportFilter, @Res({ passthrough: true }) res: Response) {
    return this.reports.csv(res, await this.suppliers(q));
  }

  @Get('low-stock')
  @RequirePermissions('procurement.read')
  @ApiOperation({ summary: 'Products at or below their minimum, with a suggested order' })
  async lowStock() {
    return this.reports.build(await this.data.lowStock());
  }

  @Get('low-stock/export')
  @RequirePermissions('procurement.read')
  @ApiOperation({ summary: 'Products at or below their minimum, with a suggested order (CSV)' })
  async exportLowStock(@Res({ passthrough: true }) res: Response) {
    return this.reports.csv(res, await this.lowStock());
  }

  @Get('analysis')
  @RequirePermissions('procurement.read')
  @ApiOperation({ summary: 'Fast, slow and dead stock, days of cover, overstock and stockout risk' })
  async analysis(@Query(new ZodValidationPipe(analysisReportSchema)) q: AnalysisReportQuery) {
    return this.reports.build(await this.data.analysis(q));
  }

  @Get('analysis/export')
  @RequirePermissions('procurement.read')
  @ApiOperation({ summary: 'Fast, slow and dead stock, days of cover, overstock and stockout risk (CSV)' })
  async exportAnalysis(@Query(new ZodValidationPipe(analysisReportSchema)) q: AnalysisReportQuery, @Res({ passthrough: true }) res: Response) {
    return this.reports.csv(res, await this.analysis(q));
  }

  @Get('aging')
  @RequirePermissions('procurement.read')
  @ApiOperation({ summary: 'Stock by age since the first receipt' })
  async aging(@Query(new ZodValidationPipe(agingReportSchema)) q: AgingReportQuery) {
    return this.reports.build(await this.data.aging(q));
  }

  @Get('aging/export')
  @RequirePermissions('procurement.read')
  @ApiOperation({ summary: 'Stock by age since the first receipt (CSV)' })
  async exportAging(@Query(new ZodValidationPipe(agingReportSchema)) q: AgingReportQuery, @Res({ passthrough: true }) res: Response) {
    return this.reports.csv(res, await this.aging(q));
  }

  @Get('dead-stock')
  @RequirePermissions('procurement.read')
  @ApiOperation({ summary: 'Stock without a sale in the chosen number of days' })
  async deadStock(@Query(new ZodValidationPipe(analysisReportSchema)) q: AnalysisReportQuery) {
    return this.reports.build(await this.data.deadStock(q));
  }

  @Get('dead-stock/export')
  @RequirePermissions('procurement.read')
  @ApiOperation({ summary: 'Stock without a sale in the chosen number of days (CSV)' })
  async exportDeadStock(@Query(new ZodValidationPipe(analysisReportSchema)) q: AnalysisReportQuery, @Res({ passthrough: true }) res: Response) {
    return this.reports.csv(res, await this.deadStock(q));
  }

  @Get('financial')
  @RequirePermissions('finance.read')
  @ApiOperation({ summary: 'Sales, cost, profit, purchases, payments, stock value and debts' })
  async financial(@Query(new ZodValidationPipe(reportFilterSchema)) q: ReportFilter) {
    return this.reports.build(await this.data.financial(q));
  }

  @Get('financial/export')
  @RequirePermissions('finance.read')
  @ApiOperation({ summary: 'Sales, cost, profit, purchases, payments, stock value and debts (CSV)' })
  async exportFinancial(@Query(new ZodValidationPipe(reportFilterSchema)) q: ReportFilter, @Res({ passthrough: true }) res: Response) {
    return this.reports.csv(res, await this.financial(q));
  }

  @Get('profitability')
  @RequirePermissions('finance.read')
  @ApiOperation({ summary: 'Gross profit and margin by product, category, customer or warehouse' })
  async profitability(@Query(new ZodValidationPipe(profitabilityReportSchema)) q: ProfitabilityReportQuery) {
    return this.reports.build(await this.data.profitability(q));
  }

  @Get('profitability/export')
  @RequirePermissions('finance.read')
  @ApiOperation({ summary: 'Gross profit and margin by product, category, customer or warehouse (CSV)' })
  async exportProfitability(@Query(new ZodValidationPipe(profitabilityReportSchema)) q: ProfitabilityReportQuery, @Res({ passthrough: true }) res: Response) {
    return this.reports.csv(res, await this.profitability(q));
  }
}
