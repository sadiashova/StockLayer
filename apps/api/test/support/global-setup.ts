// Runs once before all e2e tests: applies the migrations to the TEST database.
// vitest.config.e2e.ts has already checked that DATABASE_URL is the *_test database.
import { execSync } from 'node:child_process';

export default function setup(): void {
  const url = process.env.DATABASE_URL ?? '';
  if (!/\/[a-z0-9_]+_test(\?|$)/.test(url)) {
    throw new Error('global-setup: refusing to migrate a database whose name does not end with _test');
  }
  execSync('npx prisma migrate deploy', { stdio: 'pipe', env: { ...process.env, DATABASE_URL: url } });
}
