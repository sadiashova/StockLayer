// Seed script: `npm run db:seed` (from the repo root).
// Safe to run many times; it never deletes data.
import { config } from 'dotenv';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../src/generated/prisma/client.js';
import { DEMO_ORGS, DEMO_PASSWORD, DEMO_SUPER_ADMIN, seedDemo } from '../src/modules/platform/onboarding/seed-demo.js';

config({ path: '../../.env', quiet: true });

const url = process.env.DATABASE_URL;
if (!url) throw new Error('DATABASE_URL is not set (check the root .env file).');

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) });

try {
  const summary = await seedDemo(prisma);
  console.log('Seed finished.');
  console.log(`  Created organizations: ${summary.createdOrganizations.join(', ') || '(none)'}`);
  console.log(`  Already existed:       ${summary.skippedOrganizations.join(', ') || '(none)'}`);
  console.log(`  Super Admin created:   ${summary.superAdminCreated ? 'yes' : 'no (already existed)'}`);
  console.log('\nDemo accounts (password for all: ' + DEMO_PASSWORD + ')');
  console.log(`  ${DEMO_SUPER_ADMIN.email}  (Super Admin)`);
  for (const org of DEMO_ORGS) for (const u of org.users) console.log(`  ${u.email}  (${u.role}, ${org.name})`);
} finally {
  await prisma.$disconnect();
}
