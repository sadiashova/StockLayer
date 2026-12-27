// Each test worker has its own schema (t1, t2, t3) inside the *_test database, so test files
// can run at the same time without seeing each other's rows. Runs before every test file.
import { withSchema } from './schema-url.js';

process.env.DATABASE_URL = withSchema(process.env.DATABASE_URL!, `t${process.env.VITEST_POOL_ID ?? '1'}`);
