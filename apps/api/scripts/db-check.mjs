// Checks that PostgreSQL is reachable with the password in .env, and creates the
// "stocklayer" and "stocklayer_test" databases if they do not exist yet.
// Run from the repo root:  npm run db:check
import pg from 'pg';

function parse(urlString, name) {
  if (!urlString || urlString.includes('YOUR_POSTGRES_PASSWORD')) {
    console.error(`✖ ${name} is missing or still has YOUR_POSTGRES_PASSWORD. Edit the .env file first.`);
    process.exit(1);
  }
  const url = new URL(urlString);
  return { url, database: decodeURIComponent(url.pathname.slice(1)) };
}

const targets = [parse(process.env.DATABASE_URL, 'DATABASE_URL'), parse(process.env.DATABASE_URL_TEST, 'DATABASE_URL_TEST')];

// Connect to the built-in "postgres" database to be able to create the others.
const admin = new URL(targets[0].url);
admin.pathname = '/postgres';
admin.search = '';
const client = new pg.Client({ connectionString: admin.toString() });

try {
  await client.connect();
  const { rows } = await client.query('SHOW server_version');
  console.log(`✔ Connected to PostgreSQL ${rows[0].server_version} as "${decodeURIComponent(admin.username)}"`);

  for (const { database } of targets) {
    if (!/^[a-z0-9_]+$/.test(database)) throw new Error(`Unsafe database name: ${database}`);
    const exists = await client.query('SELECT 1 FROM pg_database WHERE datname = $1', [database]);
    if (exists.rowCount === 0) {
      await client.query(`CREATE DATABASE "${database}"`);
      console.log(`✔ Created database "${database}"`);
    } else {
      console.log(`✔ Database "${database}" already exists`);
    }
  }
} catch (err) {
  // Print only the message: never print the connection string (it has the password).
  console.error(`✖ Could not connect: ${err.message}`);
  if (/password authentication failed/i.test(err.message)) {
    console.error('  → The password in .env is wrong. Check DATABASE_URL and DATABASE_URL_TEST.');
  }
  if (/ECONNREFUSED/.test(err.message)) {
    console.error('  → PostgreSQL is not running. Start the "postgresql-x64-18" Windows service.');
  }
  process.exitCode = 1;
} finally {
  await client.end().catch(() => {});
}
