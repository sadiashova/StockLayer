import type { INestApplication } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import cookieParser from 'cookie-parser';
import type { Express } from 'express';
import { CSRF_HEADER, SESSION_COOKIE } from './core/auth/cookies.js';
import { requestContextMiddleware } from './core/context/request-context.js';

/**
 * Everything that must be the same in the real server (main.ts) and in the e2e tests.
 */
export function configureApp(app: INestApplication, options: { swagger?: boolean; trustProxy?: string } = {}): void {
  const express = app.getHttpAdapter().getInstance() as Express;
  // The web app forwards /api/* from Next.js; trust only that hop (loopback by default, or the
  // TRUST_PROXY ranges in production, e.g. a Docker network) so req.ip is the browser's address
  // (used for login rate limits and audit).
  express.set('trust proxy', options.trustProxy ?? 'loopback');
  express.disable('x-powered-by');

  app.use(cookieParser());
  app.use(requestContextMiddleware);

  // All API routes live under /api/v1 (e.g. GET /api/v1/health).
  app.setGlobalPrefix('api/v1');

  if (options.swagger) {
    const config = new DocumentBuilder()
      .setTitle('StockLayer API')
      .setDescription(
        'Multi-tenant inventory platform. Log in with POST /auth/login (sets an httpOnly cookie). ' +
          `Every POST/PUT/PATCH/DELETE needs the ${CSRF_HEADER} header (get it from GET /auth/csrf).`,
      )
      .setVersion('1.0')
      .addCookieAuth(SESSION_COOKIE)
      .build();
    const document = SwaggerModule.createDocument(app, config);
    SwaggerModule.setup('api/docs', app, document);
  }
}
