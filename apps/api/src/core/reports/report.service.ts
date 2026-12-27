import { Injectable } from '@nestjs/common';
import type { ReportTable } from '@stocklayer/shared';
import type { Response } from 'express';
import { AuditService } from '../audit/audit.service.js';
import { RequestContext } from '../context/request-context.js';
import { TenantPrismaService } from '../tenancy/tenant-prisma.service.js';
import { dhakaDateTime, toCsv } from './csv.js';

/** What a report must give; organization, currency and time are added here. */
export type ReportInput = Pick<ReportTable, 'key' | 'title' | 'columns' | 'rows'> &
  Partial<Pick<ReportTable, 'filters' | 'notes' | 'totals'>>;

const DAY = 24 * 60 * 60 * 1000;

/** `createdAt`-style range for whole Asia/Dhaka days; undefined when no date is given. */
export function dhakaRange(from?: string, to?: string): { gte?: Date; lt?: Date } | undefined {
  if (!from && !to) return undefined;
  return {
    ...(from ? { gte: new Date(`${from}T00:00:00+06:00`) } : {}),
    ...(to ? { lt: new Date(new Date(`${to}T00:00:00+06:00`).getTime() + DAY) } : {}),
  };
}

@Injectable()
export class ReportService {
  constructor(
    private readonly tenant: TenantPrismaService,
    private readonly audit: AuditService,
  ) {}

  async build(input: ReportInput): Promise<ReportTable> {
    const settings = await this.tenant.db.organizationSettings.findFirst({ select: { currency: true } });
    return {
      ...input,
      filters: input.filters ?? [],
      notes: input.notes ?? [],
      totals: input.totals ?? null,
      organization: RequestContext.auth()?.organizationName ?? '',
      currency: settings?.currency ?? 'BDT',
      generatedAt: new Date().toISOString(),
    };
  }

  /** Sends the report as a CSV download and writes the export to the audit log. */
  async csv(res: Response, report: ReportTable): Promise<string> {
    await this.audit.log({
      action: 'report.export',
      entityType: 'Report',
      entityId: report.key,
      metadata: { rows: report.rows.length, filters: report.filters },
    });
    // The file name uses our own report key and the date, never user input.
    const day = dhakaDateTime(report.generatedAt).slice(0, 10);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="stocklayer-${report.key}-${day}.csv"`);
    res.setHeader('Cache-Control', 'no-store');
    return toCsv(report);
  }
}
