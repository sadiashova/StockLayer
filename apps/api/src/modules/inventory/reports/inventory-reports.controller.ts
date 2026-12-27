import { Controller, Get, Query, Res } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  expiryReportFilterSchema,
  reportFilterSchema,
  salesReportFilterSchema,
  type ExpiryReportFilter,
  type ReportFilter,
  type SalesReportFilter,
} from '@stocklayer/shared';
import type { Response } from 'express';
import { RequirePermissions } from '../../../core/auth/access.decorators.js';
import { ReportService } from '../../../core/reports/report.service.js';
import { ZodValidationPipe } from '../../../core/validation/zod-validation.pipe.js';
import { InventoryReportsService } from './inventory-reports.service.js';

const summaryQuery = new ZodValidationPipe(reportFilterSchema);
const salesQuery = new ZodValidationPipe(salesReportFilterSchema);
const expiryQuery = new ZodValidationPipe(expiryReportFilterSchema);

/** Every report has the same filters on the screen and in the CSV file. */
@ApiTags('inventory/reports')
@Controller('inventory/reports')
export class InventoryReportsController {
  constructor(
    private readonly inventory: InventoryReportsService,
    private readonly reports: ReportService,
  ) {}

  @Get('summary')
  @RequirePermissions('inventory.read')
  @ApiOperation({ summary: 'Inventory summary per product and warehouse, with goods in transit and in/out for a period' })
  async summary(@Query(summaryQuery) q: ReportFilter) {
    return this.reports.build(await this.inventory.summary(q));
  }

  @Get('summary/export')
  @RequirePermissions('inventory.read')
  @ApiOperation({ summary: 'Inventory summary as CSV' })
  async exportSummary(@Query(summaryQuery) q: ReportFilter, @Res({ passthrough: true }) res: Response) {
    return this.reports.csv(res, await this.summary(q));
  }

  @Get('sales')
  @RequirePermissions('sales.read')
  @ApiOperation({ summary: 'Sales report by product, customer, warehouse or day' })
  async sales(@Query(salesQuery) q: SalesReportFilter) {
    return this.reports.build(await this.inventory.sales(q));
  }

  @Get('sales/export')
  @RequirePermissions('sales.read')
  @ApiOperation({ summary: 'Sales report as CSV' })
  async exportSales(@Query(salesQuery) q: SalesReportFilter, @Res({ passthrough: true }) res: Response) {
    return this.reports.csv(res, await this.sales(q));
  }

  @Get('expiry')
  @RequirePermissions('inventory.read')
  @ApiOperation({ summary: 'Expired and near-expiry batches still in stock' })
  async expiry(@Query(expiryQuery) q: ExpiryReportFilter) {
    return this.reports.build(await this.inventory.expiry(q));
  }

  @Get('expiry/export')
  @RequirePermissions('inventory.read')
  @ApiOperation({ summary: 'Expiry report as CSV' })
  async exportExpiry(@Query(expiryQuery) q: ExpiryReportFilter, @Res({ passthrough: true }) res: Response) {
    return this.reports.csv(res, await this.expiry(q));
  }
}
