// Prepares the TEST database for browser (Playwright) tests:
// apply migrations, empty all tables, load the demo seed (platform + Dhaka inventory demo).
// It reads DATABASE_URL_TEST and refuses anything that is not a *_test database.
//   npm run test:db:prepare -w @stocklayer/api
import { execSync } from 'node:child_process';
import { config } from 'dotenv';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../src/generated/prisma/client.js';
import { seedDemo } from '../src/modules/platform/onboarding/seed-demo.js';
import { seedInventoryDemo } from '../src/modules/inventory/demo/seed-inventory-demo.js';
import { resetDatabase } from '../test/support/db.js';

config({ path: '../../.env', quiet: true });
const testUrl = process.env.DATABASE_URL_TEST;
if (!testUrl) throw new Error('DATABASE_URL_TEST is not set.');
const dbName = decodeURIComponent(new URL(testUrl).pathname.slice(1));
if (!dbName.endsWith('_test')) throw new Error(`Refusing to prepare "${dbName}": name must end with _test.`);

execSync('npx prisma migrate deploy', { stdio: 'pipe', env: { ...process.env, DATABASE_URL: testUrl } });
const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: testUrl }) });
try {
  await resetDatabase(prisma);
  await seedDemo(prisma);
  await seedInventoryDemo(prisma);
  console.log(`Test database "${dbName}" migrated, emptied and seeded.`);
} finally {
  await prisma.$disconnect();
}
