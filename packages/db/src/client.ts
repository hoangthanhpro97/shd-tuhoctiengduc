import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import pg from 'pg';
import { drizzle } from 'drizzle-orm/node-postgres';

export type DatabasePool = pg.Pool;

export function loadLocalEnv(repositoryRoot = process.cwd()): void {
  const envPath = resolve(repositoryRoot, '.env');
  if (!existsSync(envPath)) return;
  for (const line of readFileSync(envPath, 'utf8').split(/\r?\n/u)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const separator = trimmed.indexOf('=');
    if (separator < 1) continue;
    const key = trimmed.slice(0, separator).trim();
    const value = trimmed.slice(separator + 1).trim().replace(/^(['"])(.*)\1$/u, '$2');
    if (!process.env[key]) process.env[key] = value;
  }
}

export function resolveDatabaseSsl(connectionString: string): pg.PoolConfig['ssl'] {
  try {
    const parsed = new URL(connectionString);
    const sslMode = parsed.searchParams.get('sslmode')?.toLowerCase();
    const isLocalHost = parsed.hostname === '127.0.0.1' || parsed.hostname === 'localhost';
    if (sslMode === 'disable') return undefined;
    if (sslMode === 'verify-full' || sslMode === 'verify-ca') {
      return { rejectUnauthorized: true };
    }
    if (sslMode === 'require' || sslMode === 'prefer' || !isLocalHost || parsed.hostname.endsWith('.neon.tech')) {
      return { rejectUnauthorized: false };
    }
  } catch {
    if (/sslmode=(require|verify-ca|verify-full)/iu.test(connectionString)) {
      return { rejectUnauthorized: false };
    }
  }
  return undefined;
}

export function createDatabasePool(connectionString: string): DatabasePool {
  const ssl = resolveDatabaseSsl(connectionString);
  return new pg.Pool({
    connectionString,
    ...(ssl ? { ssl } : {}),
    max: process.env.VERCEL ? 5 : 10,
    idleTimeoutMillis: 20_000,
    connectionTimeoutMillis: 10_000,
  });
}

export function createDrizzleDatabase(pool: DatabasePool) {
  return drizzle(pool);
}

export async function closeDatabasePool(pool: DatabasePool): Promise<void> {
  await pool.end();
}
