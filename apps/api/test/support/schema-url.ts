/** How many e2e test files run at the same time (one schema each). */
export const TEST_WORKERS = 3;

/** The same database URL with another PostgreSQL schema. Refuses any database that is not *_test. */
export function withSchema(url: string, schema: string): string {
  const u = new URL(url);
  if (!decodeURIComponent(u.pathname).endsWith('_test')) throw new Error('withSchema refused: not a *_test database.');
  u.searchParams.set('schema', schema);
  return u.toString();
}
