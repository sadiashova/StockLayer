import { Controller, Get, HttpCode, HttpStatus, Res } from '@nestjs/common';
import type { Response } from 'express';
import { PrismaService } from '../core/prisma/prisma.service.js';

export interface HealthResult {
  status: 'ok' | 'error';
  database: 'up' | 'down';
  timestamp: string;
}

/**
 * GET /api/v1/health
 * Public on purpose: hosting platforms call it to know the API is alive.
 * It returns no tenant data. (Phase 3 marks it with @Public(), because every
 * other endpoint will be closed by default.)
 */
@Controller('health')
export class HealthController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  @HttpCode(HttpStatus.OK)
  async check(@Res({ passthrough: true }) res: Response): Promise<HealthResult> {
    let database: HealthResult['database'] = 'up';
    try {
      await this.prisma.$queryRaw`SELECT 1`;
    } catch {
      // Do not leak connection details to the caller; just report "down".
      database = 'down';
      res.status(HttpStatus.SERVICE_UNAVAILABLE);
    }
    return {
      status: database === 'up' ? 'ok' : 'error',
      database,
      timestamp: new Date().toISOString(),
    };
  }
}
