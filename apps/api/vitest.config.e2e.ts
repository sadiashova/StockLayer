import { config as loadDotenv } from 'dotenv';
import { defineConfig } from 'vitest/config';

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

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    globals: true,
    root: './',
    include: ['**/*.e2e-spec.ts'],
    env: { DATABASE_URL: testUrl, NODE_ENV: 'test' },
    globalSetup: ['./test/support/global-setup.ts'],
    // All e2e files share one test database, so they run one after another.
    fileParallelism: false,
    testTimeout: 30_000,
    hookTimeout: 120_000,
  },
});
