import { NestFactory } from '@nestjs/core';
import { ConfigService } from '@nestjs/config';
import { AppModule } from './app.module.js';
import type { AppEnv } from './core/config/env.validation.js';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  const config = app.get<ConfigService<AppEnv, true>>(ConfigService);

  // All API routes live under /api/v1 (e.g. GET /api/v1/health).
  app.setGlobalPrefix('api/v1');
  app.enableShutdownHooks();

  const port = config.get('API_PORT', { infer: true });
  await app.listen(port);
  console.log(`StockLayer API running on http://localhost:${port}/api/v1`);
}
await bootstrap();
