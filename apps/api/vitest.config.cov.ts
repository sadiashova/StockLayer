import { defineConfig, mergeConfig } from 'vitest/config';
import e2e from './vitest.config.e2e.js';

// Coverage for the whole API: unit tests (*.spec.ts) AND API e2e tests (*.e2e-spec.ts)
// in one run, against the TEST database only (the e2e config enforces DATABASE_URL_TEST).
// Run from the repo root: npm run test:cov:all
export default mergeConfig(
  e2e,
  defineConfig({
    test: {
      include: ['**/*.spec.ts', '**/*.e2e-spec.ts'],
      coverage: {
        provider: 'v8',
        reporter: ['text-summary', 'text', 'html', 'json-summary'],
        reportsDirectory: './coverage',
        include: ['src/**/*.ts'],
        exclude: ['src/generated/**', 'src/**/*.spec.ts', 'src/main.ts', 'src/**/*.module.ts'],
      },
    },
  }),
);
