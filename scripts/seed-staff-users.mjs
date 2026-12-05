import { randomBytes, scryptSync } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import pg from 'pg';

const ROOT_DIR = process.cwd();
const ENV_PATH = path.join(ROOT_DIR, '.env');

function loadEnvMap() {
  const env = { ...process.env };
  if (fs.existsSync(ENV_PATH)) {
    const lines = fs.readFileSync(ENV_PATH, 'utf-8').split(/\r?\n/u);
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const eqIdx = trimmed.indexOf('=');
      if (eqIdx === -1) continue;
      const key = trimmed.slice(0, eqIdx).trim();
      const val = trimmed.slice(eqIdx + 1).trim().replace(/^(['"])(.*)\1$/u, '$2');
      if (!env[key]) env[key] = val;
    }
  }
  return env;
}

function resolveSslOption(connectionString) {
  if (/sslmode=(?:require|verify-ca|verify-full)/iu.test(connectionString) || /neon\.tech/iu.test(connectionString)) {
    return {
      rejectUnauthorized: /sslmode=verify-full/iu.test(connectionString),
    };
  }
  return undefined;
}

function hashScryptPassword(plainPassword) {
  if (!plainPassword || plainPassword.length < 8) {
    throw new Error('Staff password must be at least 8 characters long.');
  }
  const N = 16384;
  const r = 8;
  const p = 1;
  const salt = randomBytes(16);
  const derived = scryptSync(plainPassword, salt, 64, { N, r, p });
  return `scrypt$${N}$${r}$${p}$${salt.toString('base64')}$${derived.toString('base64')}`;
}

function isStrictProduction(env) {
  const stage = env.SHD_RUNTIME_STAGE?.trim();
  if (stage === 'production') return true;
  if (stage === 'demo' || stage === 'development' || stage === 'test') return false;
  return env.NODE_ENV === 'production' && env.ALLOW_ADMIN_DEMO_LOGIN !== 'true' && env.SHD_DEMO_MODE !== 'true';
}

function resolveSeedPassword(role, env) {
  const perRoleKey = `SEED_STAFF_${role.toUpperCase()}_PASSWORD`;
  const configured = env[perRoleKey]?.trim() || env.SEED_STAFF_DEFAULT_PASSWORD?.trim();
  if (configured) return configured;

  if (isStrictProduction(env)) {
    throw new Error(
      `PRODUCTION_PASSWORD_REQUIRED: Set ${perRoleKey} or SEED_STAFF_DEFAULT_PASSWORD before seeding staff_users in production.`,
    );
  }

  return 'ShdDemo#2026!';
}

const STAFF_SEEDS = [
  { role: 'admin', email: 'admin@shd.edu.vn', fullName: 'Nguyễn Quản Trị (Admin)' },
  { role: 'teacher', email: 'teacher@shd.edu.vn', fullName: 'ThS. Trần Giảng Viên' },
  { role: 'advisor', email: 'advisor@shd.edu.vn', fullName: 'Lê Tư Vấn Tuyển Sinh' },
  { role: 'dpo', email: 'dpo@shd.edu.vn', fullName: 'Phạm Bảo Mật Dữ Liệu (DPO)' },
  { role: 'auditor', email: 'auditor@shd.edu.vn', fullName: 'Đỗ Kiểm Toán Nội Bộ' },
];

async function runSeedStaff() {
  const env = loadEnvMap();
  const dbUrl = env.MIGRATOR_DATABASE_URL || env.DATABASE_URL;
  if (!dbUrl) {
    console.error('❌ MIGRATOR_DATABASE_URL hoặc DATABASE_URL là bắt buộc.');
    process.exit(1);
  }

  const resetPasswords = process.argv.includes('--reset-passwords') || env.SEED_STAFF_RESET_PASSWORDS === 'true';
  const strictProd = isStrictProduction(env);

  const client = new pg.Client({
    connectionString: dbUrl,
    ssl: resolveSslOption(dbUrl),
  });

  try {
    await client.connect();
    console.log('--- Seed Tài khoản Nhân sự (`staff_users` - 5 vai trò chuẩn) ---');
    for (const seed of STAFF_SEEDS) {
      const plain = resolveSeedPassword(seed.role, env);
      const hashed = hashScryptPassword(plain);
      const res = await client.query(
        `INSERT INTO staff_users (email, full_name, role, is_active, password_hash, token_version)
         VALUES ($1, $2, $3, true, $4, 1)
         ON CONFLICT (email) DO UPDATE SET
           full_name = EXCLUDED.full_name,
           role = EXCLUDED.role,
           is_active = true,
           password_hash = CASE
             WHEN $5 OR staff_users.password_hash IS NULL THEN EXCLUDED.password_hash
             ELSE staff_users.password_hash
           END,
           updated_at = now()
         RETURNING id, email, role, is_active, token_version`,
        [seed.email, seed.fullName, seed.role, hashed, resetPasswords],
      );
      const row = res.rows[0];
      console.log(`✓ [${row.role}] ${row.email} (active=${row.is_active}, v${row.token_version})`);
    }
    if (!strictProd && !env.SEED_STAFF_DEFAULT_PASSWORD) {
      console.log('ℹ️ Non-production seed: đã dùng mật khẩu demo thử nghiệm (xem báo cáo WP04 để kiểm thử; không dùng ở Production).');
    }
    console.log('✅ Seed 5 tài khoản nhân sự hoàn tất (idempotent).');
  } catch (err) {
    console.error('❌ Lỗi seed nhân sự:', err instanceof Error ? err.message : err);
    process.exit(1);
  } finally {
    await client.end().catch(() => undefined);
  }
}

void runSeedStaff();
