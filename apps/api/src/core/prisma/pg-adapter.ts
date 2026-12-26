import { PrismaPg } from '@prisma/adapter-pg';

/**
 * PostgreSQL adapter that respects `?schema=name` in the connection string, like the
 * Prisma CLI does. Without it (or with "public") nothing special happens.
 * The automated tests use one schema per worker inside the *_test database.
 */
export function createPgAdapter(connectionString: string): PrismaPg {
  const schema = new URL(connectionString).searchParams.get('schema') ?? 'public';
  if (schema === 'public') return new PrismaPg({ connectionString });
  if (!/^[a-z][a-z0-9_]{0,62}$/.test(schema)) throw new Error('Unsafe schema name in the database URL.');
  // search_path is for the few raw SQL row locks, which do not name a schema.
  return new PrismaPg({ connectionString, options: `-c search_path=${schema}` }, { schema });
}
