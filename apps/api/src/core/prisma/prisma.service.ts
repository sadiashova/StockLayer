import { Injectable, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../../generated/prisma/client.js';
import type { AppEnv } from '../config/env.validation.js';

/**
 * The single database client for the whole API (one connection pool).
 *
 * NOTE for later phases: feature code must NOT use this "raw" client for
 * tenant-owned tables. Phase 3 adds a tenant-scoped client on top of it
 * that automatically filters every query by the logged-in organization.
 */
@Injectable()
export class PrismaService extends PrismaClient implements OnModuleDestroy {
  constructor(config: ConfigService<AppEnv, true>) {
    super({
      adapter: new PrismaPg({ connectionString: config.get('DATABASE_URL', { infer: true }) }),
    });
  }

  async onModuleDestroy(): Promise<void> {
    await this.$disconnect();
  }
}
