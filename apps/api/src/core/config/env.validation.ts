// Checks environment variables once at startup, so a missing value fails fast
// with a clear message instead of a confusing error later.
import { isIP } from 'node:net';

export interface AppEnv {
  DATABASE_URL: string;
  API_PORT: number;
  WEB_ORIGIN: string;
  SESSION_SECRET: string;
  /** Which proxies may set X-Forwarded-For (Express "trust proxy"). Default: loopback only. */
  TRUST_PROXY: string;
}

/** A named range, or an IP address with an optional CIDR prefix (e.g. 10.0.0.0/8). */
function isTrustedProxyValue(value: string): boolean {
  if (value === 'loopback' || value === 'linklocal' || value === 'uniquelocal') return true;
  const [ip, prefix, extra] = value.split('/');
  const version = isIP(ip ?? '');
  if (version === 0 || extra !== undefined) return false;
  if (prefix === undefined) return true;
  const bits = Number(prefix);
  return /^\d{1,3}$/.test(prefix) && bits >= 0 && bits <= (version === 4 ? 32 : 128);
}

/** Environment values are strings; anything else counts as "not set". */
function text(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value : fallback;
}

export function validateEnv(raw: Record<string, unknown>): AppEnv {
  const errors: string[] = [];

  const databaseUrl = text(raw.DATABASE_URL);
  if (!databaseUrl.startsWith('postgresql://') && !databaseUrl.startsWith('postgres://')) {
    errors.push('DATABASE_URL must be a PostgreSQL connection string (postgresql://...).');
  }
  if (databaseUrl.includes('YOUR_POSTGRES_PASSWORD')) {
    errors.push('DATABASE_URL still contains YOUR_POSTGRES_PASSWORD. Put your real password in .env.');
  }

  const sessionSecret = text(raw.SESSION_SECRET);
  if (sessionSecret.length < 32 || sessionSecret.startsWith('CHANGE_ME')) {
    errors.push('SESSION_SECRET must be a random string of at least 32 characters.');
  }

  const port = Number(raw.API_PORT ?? 4000);
  if (!Number.isInteger(port) || port <= 0) {
    errors.push('API_PORT must be a positive whole number.');
  }

  // Express 'trust proxy': named ranges (loopback, linklocal, uniquelocal) or IP/CIDR values.
  // 'true'/'*' would let any client fake its IP and get around the per-IP login limit, so it is refused.
  const trustProxy = text(raw.TRUST_PROXY, 'loopback').trim() || 'loopback';
  const parts = trustProxy.split(',').map((x) => x.trim());
  if (parts.some((x) => !isTrustedProxyValue(x))) {
    errors.push('TRUST_PROXY must list loopback, linklocal, uniquelocal or IP/CIDR values (comma separated), never true or *.');
  }

  if (errors.length > 0) {
    throw new Error(`Invalid environment configuration (check your .env file):\n- ${errors.join('\n- ')}`);
  }

  return {
    DATABASE_URL: databaseUrl,
    API_PORT: port,
    WEB_ORIGIN: text(raw.WEB_ORIGIN, 'http://localhost:3000'),
    SESSION_SECRET: sessionSecret,
    TRUST_PROXY: parts.join(', '),
  };
}
