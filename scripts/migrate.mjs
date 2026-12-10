import fs from 'node:fs';
import path from 'node:path';
import pg from 'pg';
import crypto from 'node:crypto';

const ROOT_DIR = process.cwd();
const ENV_PATH = path.join(ROOT_DIR, '.env');

// Parse .env manually when present (env vars injected by CI/Vercel take precedence)
const env = {};
if (fs.existsSync(ENV_PATH)) {
  const lines = fs.readFileSync(ENV_PATH, 'utf-8').split(/\r?\n/u);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIdx = trimmed.indexOf('=');
    if (eqIdx !== -1) {
      const key = trimmed.slice(0, eqIdx).trim();
      const val = trimmed.slice(eqIdx + 1).trim().replace(/^(['"])(.*)\1$/u, '$2');
      env[key] = val;
    }
  }
}

const isTestDb = process.argv.includes('--test');
const untilArg = process.argv.find((arg) => arg.startsWith('--until='));
const untilPrefix = untilArg ? untilArg.slice('--until='.length).trim() : null;
const dbUrl = isTestDb
  ? (
      process.env.TEST_DATABASE_URL ||
      env.TEST_DATABASE_URL ||
      (env.SHD_MIGRATOR_PASSWORD
        ? `postgresql://shd_migrator:${env.SHD_MIGRATOR_PASSWORD}@127.0.0.1:5432/shd_test`
        : '')
    )
  : (
      process.env.MIGRATOR_DATABASE_URL ||
      env.MIGRATOR_DATABASE_URL ||
      process.env.DATABASE_URL ||
      env.DATABASE_URL ||
      (env.SHD_MIGRATOR_PASSWORD
        ? `postgresql://shd_migrator:${env.SHD_MIGRATOR_PASSWORD}@127.0.0.1:5432/shd_tuhoctiengduc`
        : '')
    );

if (!dbUrl) {
  console.error('❌ Thiếu MIGRATOR_DATABASE_URL / DATABASE_URL (hoặc .env với SHD_MIGRATOR_PASSWORD).');
  process.exit(1);
}

let targetDb = isTestDb ? 'shd_test' : 'shd_tuhoctiengduc';
try {
  targetDb = new URL(dbUrl).pathname.replace(/^\//u, '') || targetDb;
} catch {
  // Keep default label if connection string is non-URL
}

function resolveSslOption(connectionString) {
  try {
    const parsed = new URL(connectionString);
    const sslMode = parsed.searchParams.get('sslmode')?.toLowerCase();
    const isLocalHost = parsed.hostname === '127.0.0.1' || parsed.hostname === 'localhost';
    if (sslMode === 'disable') return undefined;
    if (sslMode === 'verify-full' || sslMode === 'verify-ca') return { rejectUnauthorized: true };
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

const ssl = resolveSslOption(dbUrl);
const client = new pg.Client({ connectionString: dbUrl, ...(ssl ? { ssl } : {}) });

const SHD_NOLOGIN_ROLES = [
  'shd_migrator_owner',
  'shd_ledger_admin',
  'shd_attempt_mgr',
  'shd_auth_admin',
  'shd_exam_admin',
  'shd_privacy_admin',
  'shd_grader',
  'shd_analytics_owner',
];

const SHD_RUNTIME_ROLES = [
  'shd_migrator',
  'shd_app',
  'shd_worker',
  'shd_staff_api',
  'shd_readonly',
];

async function ensureManagedDatabaseRoles() {
  const { rows: [actor] } = await client.query('SELECT current_user AS current_user');
  const currentUser = actor.current_user;
  const allRoles = [...SHD_NOLOGIN_ROLES, ...SHD_RUNTIME_ROLES];
  const existingRes = await client.query(
    'SELECT rolname FROM pg_roles WHERE rolname = ANY($1::text[])',
    [allRoles],
  );
  const existing = new Set(existingRes.rows.map((r) => r.rolname));
  const missing = allRoles.filter((r) => !existing.has(r));

  if (missing.length > 0) {
    console.log(`⏳ Khởi tạo ${missing.length} PostgreSQL role cho managed database (${missing.join(', ')})...`);
    for (const role of missing) {
      await client.query(`CREATE ROLE "${role}" NOLOGIN`);
    }
  }

  if (currentUser !== 'shd_migrator') {
    for (const role of allRoles) {
      if (role !== currentUser) {
        await client.query(`GRANT "${role}" TO "${currentUser}" WITH INHERIT TRUE`);
      }
    }
    const mig0045Applied = await client
      .query(`SELECT 1 FROM "__shd_migrations" WHERE "name" = '0045_p2_db_hotfixes.sql' LIMIT 1`)
      .then((res) => (res.rowCount ?? 0) > 0)
      .catch(() => false);

    await client.query(`GRANT USAGE, CREATE ON SCHEMA public TO "${currentUser}"`);
    await client.query(
      `GRANT USAGE, CREATE ON SCHEMA public TO shd_migrator_owner, shd_ledger_admin, shd_attempt_mgr, shd_auth_admin, shd_exam_admin, shd_privacy_admin, shd_grader, shd_migrator`,
    );
    if (!mig0045Applied) {
      await client.query(`GRANT USAGE, CREATE ON SCHEMA public TO shd_analytics_owner`);
    } else {
      await client.query(`GRANT USAGE ON SCHEMA public TO shd_analytics_owner`);
    }
    await client.query(`GRANT USAGE ON SCHEMA public TO shd_app, shd_worker, shd_staff_api, shd_readonly`);
  }

  return currentUser;
}

async function runMigrations() {
  console.log(`--- Bắt đầu áp dụng Migrations cho Database [${targetDb}] ---`);
  const drizzleDir = path.join(ROOT_DIR, 'packages', 'db', 'drizzle');
  if (!fs.existsSync(drizzleDir)) {
    console.error(`❌ Thư mục migrations không tồn tại: ${drizzleDir}`);
    process.exit(1);
  }

  try {
    await client.connect();
    const currentUser = await ensureManagedDatabaseRoles();
    console.log(`✓ Đã kết nối tới [${targetDb}] với tư cách [${currentUser}].`);

    // 1. Tạo bảng theo dõi migration nếu chưa có
    await client.query(`
      CREATE TABLE IF NOT EXISTS "__shd_migrations" (
        "id" serial PRIMARY KEY,
        "name" varchar(255) NOT NULL UNIQUE,
        "checksum" varchar(64),
        "execution_ms" integer,
        "applied_at" timestamptz NOT NULL DEFAULT clock_timestamp()
      );
    `);
    await client.query(`ALTER TABLE "__shd_migrations" ADD COLUMN IF NOT EXISTS "checksum" varchar(64);`);
    await client.query(`ALTER TABLE "__shd_migrations" ADD COLUMN IF NOT EXISTS "execution_ms" integer;`);
    await client.query('SELECT pg_advisory_lock(hashtext($1))', ['shd-tuhoctiengduc-migrations']);

    // 2. Đọc tất cả file .sql (hỗ trợ --until=0043 cho kiểm thử baseline)
    const files = fs.readdirSync(drizzleDir)
      .filter((f) => f.endsWith('.sql') && (!untilPrefix || f.slice(0, 4) <= untilPrefix))
      .sort();

    let appliedCount = 0;
    for (const file of files) {
      const checkRes = await client.query(
        `SELECT checksum FROM "__shd_migrations" WHERE "name" = $1`,
        [file]
      );
      if (checkRes.rowCount > 0) {
        const currentChecksum = crypto.createHash('sha256').update(fs.readFileSync(path.join(drizzleDir, file))).digest('hex');
        if (checkRes.rows[0].checksum && checkRes.rows[0].checksum !== currentChecksum) {
          throw new Error(`Checksum migration thay đổi sau khi đã áp dụng: [${file}]`);
        }
        continue;
      }

      console.log(`⏳ Đang thực thi migration: [${file}]...`);
      const sqlContent = fs.readFileSync(path.join(drizzleDir, file), 'utf-8');

      // Tách statement theo Drizzle separator "--> statement-breakpoint" nếu có
      const statements = sqlContent
        .split('--> statement-breakpoint')
        .map((s) => s.trim())
        .filter((s) => s.length > 0);

      const checksum = crypto.createHash('sha256').update(sqlContent).digest('hex');
      const startedAt = Date.now();
      await client.query('BEGIN;');
      try {
        for (const stmt of statements) {
          await client.query(stmt);
        }
        await client.query(
          `INSERT INTO "__shd_migrations" ("name", "checksum", "execution_ms") VALUES ($1, $2, $3)`,
          [file, checksum, Date.now() - startedAt]
        );
        await client.query('COMMIT;');
        console.log(`✓ Áp dụng thành công migration: [${file}]`);
        appliedCount++;
      } catch (err) {
        await client.query('ROLLBACK;');
        throw new Error(`Lỗi khi thực thi [${file}]: ${err.message}`);
      }
    }

    if (appliedCount === 0) {
      console.log(`✓ Database [${targetDb}] đã ở trạng thái mới nhất (no-op).`);
    } else {
      console.log(`✅ Đã áp dụng thành công ${appliedCount} migration(s) cho [${targetDb}].`);
    }
  } catch (err) {
    console.error(`❌ Lỗi migration trên [${targetDb}]:`, err.message);
    process.exit(1);
  } finally {
    try { await client.query('SELECT pg_advisory_unlock(hashtext($1))', ['shd-tuhoctiengduc-migrations']); } catch {}
    await client.end();
  }
}

runMigrations();
