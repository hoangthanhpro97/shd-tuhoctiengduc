import 'server-only';
import { resolve } from 'node:path';
import { createDatabasePool, loadLocalEnv, type DatabasePool } from '@shd/db';
import { getServerEnv } from './env';

if (!process.env.DATABASE_URL) {
  loadLocalEnv(process.cwd());
  loadLocalEnv(resolve(process.cwd(), '..', '..'));
}

type GlobalDbPools = typeof globalThis & {
  __shdAppPool?: DatabasePool;
  __shdWorkerPool?: DatabasePool;
};

const globalPools = globalThis as GlobalDbPools;

export function getAppPool(): DatabasePool {
  globalPools.__shdAppPool ??= createDatabasePool(getServerEnv().DATABASE_URL);
  return globalPools.__shdAppPool;
}

export function getWorkerPool(): DatabasePool {
  const { DATABASE_URL, WORKER_DATABASE_URL } = getServerEnv();
  if (WORKER_DATABASE_URL === DATABASE_URL) {
    return getAppPool();
  }
  globalPools.__shdWorkerPool ??= createDatabasePool(WORKER_DATABASE_URL);
  return globalPools.__shdWorkerPool;
}
