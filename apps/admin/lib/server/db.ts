import 'server-only';
import { resolve } from 'node:path';
import { createDatabasePool, loadLocalEnv, type DatabasePool } from '@shd/db';
import { getAdminEnv } from './env';

if (!process.env.DATABASE_URL) {
  loadLocalEnv(process.cwd());
  loadLocalEnv(resolve(process.cwd(), '..', '..'));
}

type GlobalAdminDb = typeof globalThis & {
  __shdAdminPool?: DatabasePool;
};

const globalAdminDb = globalThis as GlobalAdminDb;

export function getAdminPool(): DatabasePool {
  globalAdminDb.__shdAdminPool ??= createDatabasePool(getAdminEnv().DATABASE_URL);
  return globalAdminDb.__shdAdminPool;
}
