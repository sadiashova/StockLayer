import { Controller, Get, HttpCode, HttpStatus, Res } from '@nestjs/common';
import { SkipThrottle } from '@nestjs/throttler';
import type { Response } from 'express';
import { Public } from '../core/auth/access.decorators.js';
import { PrismaService } from '../core/prisma/prisma.service.js';

export interface HealthResult {
  status: 'ok' | 'error';
  database: 'up' | 'down';
  timestamp: string;
}

/**
 * GET /api/v1/health
 * Public on purpose: hosting platforms call it to know the API is alive.
 * It returns no tenant data. Marked @Public() because every route without an
 * access rule is closed by default.
 */
@SkipThrottle() // monitoring calls it often
@Controller('health')
export class HealthController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  @Public()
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
