import { defineConfig, devices } from "@playwright/test";
import { config as loadDotenv } from "dotenv";

// Browser tests run against a SEPARATE stack that uses the TEST database:
//   API on :4100 (DATABASE_URL = DATABASE_URL_TEST), web on :3100.
// So they never change the data you use with `npm run dev`.
loadDotenv({ path: "../../.env", quiet: true });
// Browsers are installed inside the project (node_modules), not in the user profile.
process.env.PLAYWRIGHT_BROWSERS_PATH ??= "0";
const testDb = process.env.DATABASE_URL_TEST ?? "";
if (!/\/[a-z0-9_]+_test(\?|$)/.test(testDb)) {
  throw new Error("Playwright aborted: DATABASE_URL_TEST must point to a *_test database.");
}

// Own schema inside the test database, so browser and API tests can run at the same time
// (see apps/api/scripts/prepare-test-db.ts).
const browserDb = new URL(testDb);
browserDb.searchParams.set("schema", "browser");

const API_PORT = 4100;
const WEB_PORT = 3100;

export default defineConfig({
  testDir: "./e2e",
  outputDir: "./test-results",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: [["list"], ["html", { outputFolder: "playwright-report", open: "never" }], ["json", { outputFile: "test-results/results.json" }]],
  globalSetup: "./e2e/global-setup.ts",
  use: {
    baseURL: `http://localhost:${WEB_PORT}`,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [
    { name: "desktop-chromium", use: { ...devices["Desktop Chrome"] }, grepInvert: /@mobile/ },
    { name: "mobile-chromium", use: { ...devices["Pixel 7"] }, grep: /@mobile/ },
  ],
  webServer: [
    {
      command: "npx nest start",
      cwd: "../api",
      url: `http://localhost:${API_PORT}/api/v1/health`,
      env: { DATABASE_URL: browserDb.toString(), API_PORT: String(API_PORT), WEB_ORIGIN: `http://localhost:${WEB_PORT}`, NODE_ENV: "test", SMTP_HOST: "" },
      reuseExistingServer: false,
      timeout: 180_000,
    },
    {
      // A production build: like the real app, and no page is compiled in the middle of a test.
      command: `npx next build && npx next start --port ${WEB_PORT}`,
      url: `http://localhost:${WEB_PORT}/login`,
      env: { API_URL: `http://localhost:${API_PORT}`, NEXT_DIST_DIR: ".next-test" },
      reuseExistingServer: false,
      timeout: 300_000,
    },
  ],
});
