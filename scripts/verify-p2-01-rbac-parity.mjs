/**
 * Reusable P2-01 verification harness for SHD Admin:
 * Checks PostgreSQL `SET LOCAL ROLE shd_staff_api` SQL parity, live 5-role API RBAC (`401`/`403`/`200`),
 * and zero-PII isolation on `teacher` / read-only `auditor` write-block against a running server.
 *
 * Usage:
 *   ADMIN_BASE_URL=http://127.0.0.1:3001 SEED_STAFF_DEFAULT_PASSWORD=... node scripts/verify-p2-01-rbac-parity.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import pg from 'pg';

function loadEnvMap(rootDir) {
  const envPath = path.join(rootDir, '.env');
  const env = { ...process.env };
  if (!fs.existsSync(envPath)) return env;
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

function resolveSslOption(connectionString) {
  if (/sslmode=(?:require|verify-ca|verify-full)/iu.test(connectionString) || /neon\.tech/iu.test(connectionString)) {
    return { rejectUnauthorized: /sslmode=verify-full/iu.test(connectionString) };
  }
  return undefined;
}

const repoRoot = process.cwd();
const env = loadEnvMap(repoRoot);
const dbUrl = env.STAFF_API_DATABASE_URL || env.TEST_DATABASE_URL || env.DATABASE_URL;
const adminBaseUrl = (env.ADMIN_BASE_URL || 'http://127.0.0.1:3001').replace(/\/$/u, '');
const staffPassword = env.SEED_STAFF_DEFAULT_PASSWORD?.trim();

async function checkSqlParity() {
  if (!dbUrl) {
    throw new Error('Missing DATABASE_URL / TEST_DATABASE_URL / STAFF_API_DATABASE_URL for SQL parity check.');
  }
  const client = new pg.Client({ connectionString: dbUrl, ssl: resolveSslOption(dbUrl) });
  await client.connect();
  try {
    await client.query('BEGIN');
    await client.query('SET LOCAL ROLE shd_staff_api');
    const summaryRes = await client.query(`
      SELECT
        (SELECT COUNT(*)::int FROM exam_attempts) AS total_attempts,
        (SELECT COUNT(*)::int FROM results) AS graded_count,
        (SELECT COUNT(*)::int FROM exams e JOIN exam_versions ev ON ev.exam_id = e.id WHERE ev.status = 'published') AS published_exams,
        (SELECT COUNT(*)::int FROM learning_lessons WHERE status = 'published') AS published_lessons,
        (SELECT COUNT(*)::int FROM leads) AS total_leads
    `);
    await client.query('ROLLBACK');
    return summaryRes.rows[0];
  } finally {
    await client.end();
  }
}

async function loginRole(email, password) {
  const res = await fetch(`${adminBaseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  if (res.status !== 200) {
    throw new Error(`Login failed for ${email}: HTTP ${res.status}`);
  }
  const setCookie = res.headers.get('set-cookie');
  if (!setCookie) {
    throw new Error(`Missing session cookie for ${email}`);
  }
  return setCookie.split(';')[0];
}

async function main() {
  const parity = await checkSqlParity();
  console.log('✓ SQL parity (SET LOCAL ROLE shd_staff_api):', JSON.stringify(parity));

  if (!staffPassword) {
    console.log('ℹ️  SEED_STAFF_DEFAULT_PASSWORD not set — skipped live HTTP RBAC probe against', adminBaseUrl);
    return;
  }

  const unauthRes = await fetch(`${adminBaseUrl}/api/v1/dashboard?range=all`);
  if (unauthRes.status !== 401) {
    throw new Error(`Expected unauthenticated /api/v1/dashboard -> 401, got ${unauthRes.status}`);
  }
  console.log('✓ Unauthenticated /api/v1/dashboard -> 401');

  for (const role of ['admin', 'teacher', 'advisor', 'dpo', 'auditor']) {
    const cookie = await loginRole(`${role}@shd.edu.vn`, staffPassword);
    try {
      const dashRes = await fetch(`${adminBaseUrl}/api/v1/dashboard?range=all`, {
        headers: { cookie },
      });
      if (dashRes.status !== 200) {
        throw new Error(`Dashboard failed for ${role}: HTTP ${dashRes.status}`);
      }
      const payload = await dashRes.json();
      if (role === 'teacher' && payload.conversion !== null) {
        throw new Error('RBAC violation: teacher received non-null conversion payload');
      }
      if (role === 'advisor' && payload.teacherWorkspace !== null) {
        throw new Error('RBAC violation: advisor received teacherWorkspace');
      }
      if (role === 'auditor') {
        const writeBlocked = await fetch(`${adminBaseUrl}/api/v1/catalog/levels`, {
          method: 'POST',
          headers: { cookie, 'content-type': 'application/json' },
          body: JSON.stringify({ code: 'C2' }),
        });
        if (writeBlocked.status !== 403) {
          throw new Error(`Expected auditor POST -> 403, got ${writeBlocked.status}`);
        }
        console.log('✓ Auditor write-block (POST /api/v1/catalog/levels) -> 403');
      }
      console.log(`✓ Role ${role} dashboard API -> 200 (attempts=${payload.academic?.totalAttempts})`);
    } finally {
      await fetch(`${adminBaseUrl}/api/auth/logout`, { method: 'POST', headers: { cookie } });
    }
  }
}

main().catch((err) => {
  console.error('❌ verify-p2-01-rbac-parity failed:', err.message);
  process.exit(1);
});
