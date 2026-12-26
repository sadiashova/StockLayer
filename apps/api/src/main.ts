import { NestFactory } from '@nestjs/core';
import { ConfigService } from '@nestjs/config';
import { AppModule } from './app.module.js';
import { configureApp } from './app.setup.js';
import { MailerService } from './core/mail/mailer.service.js';
import type { AppEnv } from './core/config/env.validation.js';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  const config = app.get<ConfigService<AppEnv, true>>(ConfigService);

  configureApp(app, { swagger: true, trustProxy: config.get('TRUST_PROXY', { infer: true }) });
  app.enableShutdownHooks();

  const port = config.get('API_PORT', { infer: true });
  await app.listen(port);
  console.log(`StockLayer API running on http://localhost:${port}/api/v1`);
  const mail = app.get(MailerService).mode;
  console.log(mail === 'smtp' ? 'Email: sending through SMTP.' : 'Email: console mode (SMTP_HOST not set) - links are printed here, nothing is sent.');
}
await bootstrap();
