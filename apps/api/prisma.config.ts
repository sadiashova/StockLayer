// Prisma 7 configuration. Prisma commands are run from apps/api (via npm scripts),
// and the single .env file lives in the repository root, two folders up.
import { config } from 'dotenv';
import { defineConfig } from 'prisma/config';

config({ path: '../../.env', quiet: true });

export default defineConfig({
  // Multi-file schema: every *.prisma file in this folder is one schema.
  // platform.prisma = Member 1, inventory.prisma = Member 2, procurement.prisma = Member 3.
  schema: 'prisma/schema',
  migrations: {
    path: 'prisma/migrations',
  },
  datasource: {
    url: process.env['DATABASE_URL'],
  },
});
