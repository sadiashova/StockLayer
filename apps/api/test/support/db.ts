import { createPgAdapter } from '../../src/core/prisma/pg-adapter.js';
import { PrismaClient } from '../../src/generated/prisma/client.js';

/** A Prisma client for the TEST database (DATABASE_URL is the test URL inside e2e runs). */
export function createTestPrisma(): PrismaClient {
  return new PrismaClient({ adapter: createPgAdapter(process.env.DATABASE_URL!) });
}

/**
 * Empties every table in the TEST database. Refuses to run on any database
 * whose name does not end with "_test", so the main database is never wiped.
 */
export async function resetDatabase(prisma: PrismaClient): Promise<void> {
  const [{ db }] = await prisma.$queryRaw<{ db: string }[]>`SELECT current_database() AS db`;
  if (!db.endsWith('_test')) {
    throw new Error(`resetDatabase refused: connected to "${db}", which is not a *_test database.`);
  }
  // Only the schema of this connection: other test workers keep their data.
  const tables = await prisma.$queryRaw<{ schemaname: string; tablename: string }[]>`
    SELECT schemaname, tablename FROM pg_tables
    WHERE schemaname = current_schema() AND tablename <> '_prisma_migrations'`;
  if (tables.length === 0) return;
  const list = tables.map((t) => `"${t.schemaname}"."${t.tablename}"`).join(', ');
  await prisma.$executeRawUnsafe(`TRUNCATE TABLE ${list} RESTART IDENTITY CASCADE`);
}
