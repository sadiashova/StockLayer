import type { INestApplication } from '@nestjs/common';

/**
 * Everything that must be the same in the real server (main.ts) and in the
 * e2e tests. Later phases add cookies, the error filter and Swagger here.
 */
export function configureApp(app: INestApplication): void {
  // All API routes live under /api/v1 (e.g. GET /api/v1/health).
  app.setGlobalPrefix('api/v1');
}
