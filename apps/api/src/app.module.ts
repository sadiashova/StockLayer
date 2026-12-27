import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { validateEnv } from './core/config/env.validation.js';
import { CoreModule } from './core/core.module.js';
import { PrismaModule } from './core/prisma/prisma.module.js';
import { HealthController } from './health/health.controller.js';
import { PlatformModule } from './modules/platform/platform.module.js';
import { InventoryModule } from './modules/inventory/inventory.module.js';
import { ProcurementModule } from './modules/procurement/procurement.module.js';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      // npm scripts run from apps/api, and the one .env file is in the repo root.
      // On a hosting platform there is no .env file: real environment variables are used.
      envFilePath: ['../../.env'],
      validate: validateEnv,
    }),
    PrismaModule,
    CoreModule,
    PlatformModule,
    InventoryModule,
    ProcurementModule,
  ],
  controllers: [HealthController],
})
export class AppModule {}