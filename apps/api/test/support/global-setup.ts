// Runs once before all e2e tests: applies the migrations to every worker schema of the TEST database.
// vitest.config.e2e.ts has already checked that DATABASE_URL is the *_test database.
import { exec } from 'node:child_process';
import { promisify } from 'node:util';
import { TEST_WORKERS, withSchema } from './schema-url.js';

export default async function setup(): Promise<void> {
  const url = process.env.DATABASE_URL ?? '';
  if (!/\/[a-z0-9_]+_test(\?|$)/.test(url)) {
    throw new Error('global-setup: refusing to migrate a database whose name does not end with _test');
  }
  // One after another: Prisma takes a database-wide lock while it migrates.
  for (let i = 1; i <= TEST_WORKERS; i++) {
    await promisify(exec)('npx prisma migrate deploy', { env: { ...process.env, DATABASE_URL: withSchema(url, `t${i}`) } });
  }
}
