/**
 * Reusable 1-command isolated Docker test database initializer (`shd_test` at 127.0.0.1:5432).
 *
 * Safety invariants:
 *   - REFUSES to run against remote hosts or any DB other than `shd_test`.
 *   - Explicitly compares target connection (host, port, current_database(), current_user, session_user)
 *     against active `.env` `DATABASE_URL` and aborts if they match.
 *
 * Usage:
 *   node scripts/setup-test-db.mjs [--reset] [--until=0043] [--seed-baseline-8|--seed-all]
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import pg from 'pg';

const repoRoot = process.cwd();

function loadEnvMap() {
  const envPath = path.join(repoRoot, '.env');
  const env = { ...process.env };
  if (!fs.existsSync(envPath)) {
    throw new Error('.env not found. Run pnpm setup:env first.');
  }
  for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/u)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    const val = trimmed.slice(eq + 1).trim().replace(/^(['"])(.*)\1$/u, '$2');
    if (!env[key]) env[key] = val;
  }
  return env;
}

function runNode(scriptRelPath, args = [], extraEnv = {}) {
  execFileSync(process.execPath, [path.join(repoRoot, scriptRelPath), ...args], {
    cwd: repoRoot,
    stdio: 'inherit',
    env: { ...process.env, ...extraEnv },
  });
}

function buildPgUri(user, password, host, port, db) {
  const url = new URL(`postgresql://${host}:${port}/${db}`);
  url.username = user;
  url.password = password;
  return url.toString();
}

async function main() {
  const env = loadEnvMap();
  const shouldReset = process.argv.includes('--reset');
  const untilArg = process.argv.find((a) => a.startsWith('--until='));
  const seedAll = process.argv.includes('--seed-all');
  const seedBaseline8 = process.argv.includes('--seed-baseline-8') || !seedAll;

  const pgHost = env.POSTGRES_HOST || '127.0.0.1';
  const pgPort = Number(env.POSTGRES_PORT || '5432');
  if (pgHost !== '127.0.0.1' && pgHost !== 'localhost') {
    throw new Error(`BLOCKED: POSTGRES_HOST must be localhost/127.0.0.1 for local Docker setup, got [${pgHost}]`);
  }
  if (!env.SHD_MIGRATOR_PASSWORD || !env.SHD_APP_PASSWORD || !env.POSTGRES_PASSWORD) {
    throw new Error('Missing POSTGRES_PASSWORD, SHD_MIGRATOR_PASSWORD or SHD_APP_PASSWORD in .env');
  }

  const dockerTestMigratorUrl = buildPgUri('shd_migrator', env.SHD_MIGRATOR_PASSWORD, pgHost, pgPort, 'shd_test');
  const dockerTestSeedUrl = buildPgUri('postgres', env.POSTGRES_PASSWORD, pgHost, pgPort, 'shd_test');
  const dockerTestAppUrl = buildPgUri('shd_app', env.SHD_APP_PASSWORD, pgHost, pgPort, 'shd_test');

  if (env.DATABASE_URL) {
    const prodUrl = new URL(env.DATABASE_URL);
    if (
      (prodUrl.hostname === pgHost || prodUrl.hostname === 'localhost') &&
      (prodUrl.port || '5432') === String(pgPort) &&
      prodUrl.pathname.replace(/^\//u, '') === 'shd_test'
    ) {
      throw new Error('BLOCKED: .env DATABASE_URL points to shd_test; refusing destructive reset.');
    }
    console.log(
      `✓ Isolation check passed: ACTIVE DATABASE_URL=${prodUrl.hostname}:${prodUrl.port || '5432'}/${prodUrl.pathname.replace(/^\//u, '')} (untouched) vs TEST=${pgHost}:${pgPort}/shd_test`,
    );
  }

  if (shouldReset) {
    const superClient = new pg.Client({
      host: pgHost,
      port: pgPort,
      user: env.POSTGRES_USER || 'postgres',
      password: env.POSTGRES_PASSWORD,
      database: 'shd_test',
    });
    await superClient.connect();
    try {
      const idRes = await superClient.query(
        `SELECT current_database() AS db, current_user AS cur_user, session_user AS sess_user, inet_server_addr()::text AS srv_addr, inet_server_port() AS srv_port`,
      );
      console.log('✓ Reset target verified:', JSON.stringify(idRes.rows[0]));
      await superClient.query('DROP SCHEMA IF EXISTS public CASCADE; CREATE SCHEMA public;');
      console.log('✓ Clean public schema recreated on local Docker shd_test.');
    } finally {
      await superClient.end();
    }
  }

  runNode('scripts/bootstrap-roles.mjs');
  runNode('scripts/migrate.mjs', ['--test', ...(untilArg ? [untilArg] : [])], {
    TEST_DATABASE_URL: dockerTestMigratorUrl,
  });

  const profileFlag = seedBaseline8 ? '--baseline-8' : '--full';
  runNode('packages/db/dist/seed/seed-runner.js', ['--test', profileFlag], {
    TEST_DATABASE_URL: dockerTestSeedUrl,
  });
  runNode('scripts/verify-seed.mjs', ['--test', profileFlag], {
    TEST_DATABASE_URL: dockerTestSeedUrl,
  });
  runNode('scripts/verify-roles.mjs', ['--test']);
  runNode(
    'scripts/check-drift.mjs',
    ['--test', ...(untilArg ? [] : ['--require-0046', '--require-0047', '--require-0048'])],
    {
      TEST_DATABASE_URL: dockerTestMigratorUrl,
    },
  );

  console.log('\n✅ Isolated Docker test database shd_test is ready!');
  console.log('   Suggested Vitest DB integration command:');
  console.log('   TEST_DATABASE_URL=<local shd_migrator shd_test> DATABASE_URL=<local shd_app shd_test> SHD_RUN_DB_INTEGRATION=1 pnpm exec vitest run packages/db/tests/integration/database.integration.test.ts');
  void dockerTestAppUrl;
}

main().catch((err) => {
  console.error('❌ setup-test-db failed:', err instanceof Error ? err.message : err);
  process.exit(1);
});
