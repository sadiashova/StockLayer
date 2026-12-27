import { config as loadDotenv } from 'dotenv';
import { defineConfig } from 'vitest/config';
import { TEST_WORKERS } from './test/support/schema-url.js';

// E2E tests must NEVER touch the main database.
// We read DATABASE_URL_TEST from the root .env (or the real environment, e.g. CI)
// and hand it to the app as DATABASE_URL. A value already set in process.env
// wins over the .env file in @nestjs/config, so the app connects to the test DB.
loadDotenv({ path: '../../.env', quiet: true });

const testUrl = process.env.DATABASE_URL_TEST;
const mainUrl = process.env.DATABASE_URL;

function databaseName(url: string): string {
  return decodeURIComponent(new URL(url).pathname.slice(1));
}

if (!testUrl) {
  throw new Error('E2E aborted: DATABASE_URL_TEST is not set. Add it to the root .env file.');
}
if (testUrl === mainUrl || (mainUrl && databaseName(testUrl) === databaseName(mainUrl))) {
  throw new Error('E2E aborted: DATABASE_URL_TEST points to the same database as DATABASE_URL.');
}
if (!databaseName(testUrl).endsWith('_test')) {
  throw new Error(
    `E2E aborted: the test database name must end with "_test" (got "${databaseName(testUrl)}").`,
  );
}

// The global setup (migrations) runs in this process, so set it here too.
process.env.DATABASE_URL = testUrl;
// Tests never use the real mail server from .env (an empty value wins over the .env file).
process.env.SMTP_HOST = '';

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    globals: true,
    root: './',
    include: ['**/*.e2e-spec.ts'],
    env: { DATABASE_URL: testUrl, NODE_ENV: 'test', SMTP_HOST: '' },
    globalSetup: ['./test/support/global-setup.ts'],
    // Each worker has its own schema in the test database (test/support/worker-db.ts).
    setupFiles: ['./test/support/worker-db.ts'],
    maxWorkers: TEST_WORKERS,
    testTimeout: 30_000,
    hookTimeout: 120_000,
  },
});
