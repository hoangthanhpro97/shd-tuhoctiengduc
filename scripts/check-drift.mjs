import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import pg from 'pg';

export const EXPECTED_SCHEMA_TABLES = [
  'tracks',
  'exam_standards',
  'levels',
  'skills',
  'question_types',
  'learning_topics',
  'exam_topic_tags',
  'learning_goals',
  'persona_types',
  'exams',
  'exam_versions',
  'staff_users',
  'staff_sessions',
  'content_reviews',
  'sections',
  'assets',
  'stimuli',
  'questions',
  'question_options',
  'answer_keys',
  'explanations',
  'visitors',
  'learners',
  'exam_attempts',
  'attempt_section_timers',
  'attempt_answers',
  'attempt_audio_plays',
  'attempt_entitlements',
  'results',
  'result_section_scores',
  'result_item_scores',
  'learning_events',
  'guardians',
  'otp_challenges',
  'consent_purposes',
  'consent_texts',
  'consents',
  'leads',
  'lead_signals',
  'crm_outbox',
  'crm_links',
  'crm_inbound_events',
  'idempotency_keys',
  'audit_logs',
  'data_requests',
  'app_settings',
  'site_settings',
  'admin_audit_logs',
  'admin_demo_leads',
  'admin_exam_drafts',
  'gift_codes',
  'learning_lessons',
];

export const EXPECTED_VIEWS = [
  'v_public_explanations',
  'v_attempt_item_scores',
  'v_masked_learners',
  'v_staff_learners',
  'v_masked_guardians',
  'v_masked_leads',
  'v_masked_otp_challenges',
  'v_masked_consents',
  'v_contactable_leads',
  'v_worker_contactable_leads',
  'v_readonly_contactable_leads',
];

export const EXPECTED_FUNCTIONS = [
  'load_grading_snapshot',
  'persist_grading_result',
  'submit_attempt',
  'finalize_expired_attempts',
  'save_attempt_answer',
  'get_attempt_state',
  'get_attempt_review',
  'get_attempt_result',
  'create_guardian',
  'get_verified_otp_learner',
  'get_lead_phone_envelope_for_reveal',
];

export const PROTECTED_TABLES = [
  'visitors',
  'exam_attempts',
  'attempt_section_timers',
  'attempt_answers',
  'attempt_audio_plays',
  'attempt_entitlements',
  'learners',
  'guardians',
  'otp_challenges',
  'consents',
  'leads',
  'lead_signals',
  'content_reviews',
  'idempotency_keys',
];

export function extractSchemaTablesFromSource(rootDir = process.cwd()) {
  const schemaPath = path.join(rootDir, 'packages', 'db', 'src', 'schema', 'tables.ts');
  const source = fs.readFileSync(schemaPath, 'utf-8');
  return [...source.matchAll(/pgTable\(\s*['"]([^'"]+)['"]/g)].map((m) => m[1]);
}

function loadEnvMap(rootDir) {
  const envPath = path.join(rootDir, '.env');
  const env = { ...process.env };
  if (!fs.existsSync(envPath)) {
    return env;
  }
  const lines = fs.readFileSync(envPath, 'utf-8').split('\n');
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIdx = trimmed.indexOf('=');
    if (eqIdx === -1) continue;
    const key = trimmed.slice(0, eqIdx).trim();
    const val = trimmed.slice(eqIdx + 1).trim().replace(/^["']|["']$/g, '');
    if (!env[key]) env[key] = val;
  }
  return env;
}

function resolveSslOption(connectionString) {
  if (/sslmode=(?:require|verify-ca|verify-full)/i.test(connectionString) || /neon\.tech/i.test(connectionString)) {
    return {
      rejectUnauthorized: /sslmode=verify-full/i.test(connectionString),
    };
  }
  return undefined;
}

export async function checkDrift() {
  const rootDir = process.cwd();
  const env = loadEnvMap(rootDir);
  const strictSec06 = process.argv.includes('--strict-sec06');
  const connectionString =
    env.MIGRATOR_DATABASE_URL ||
    env.DATABASE_URL ||
    (env.SHD_MIGRATOR_PASSWORD
      ? `postgresql://shd_migrator:${env.SHD_MIGRATOR_PASSWORD}@127.0.0.1:5432/shd_tuhoctiengduc`
      : '');

  if (!connectionString) {
    console.error('❌ MIGRATOR_DATABASE_URL or DATABASE_URL is required (run pnpm setup:env or configure .env).');
    process.exit(1);
  }

  const schemaTables = extractSchemaTablesFromSource(rootDir);
  const client = new pg.Client({
    connectionString,
    ssl: resolveSslOption(connectionString),
  });

  console.log('--- Kiểm tra Kiểm định Schema & Quyền Bảo Mật (Database Drift & Grant Verification) ---');
  try {
    await client.connect();

    // 1. Kiểm tra đồng bộ toàn bộ 48+ bảng giữa tables.ts và Postgres Live
    const schemaSet = new Set(schemaTables);
    const expectedSet = new Set(EXPECTED_SCHEMA_TABLES);
    const listDriftMissing = schemaTables.filter((t) => !expectedSet.has(t));
    const listDriftExtra = EXPECTED_SCHEMA_TABLES.filter((t) => !schemaSet.has(t));
    if (listDriftMissing.length > 0 || listDriftExtra.length > 0) {
      throw new Error(
        `EXPECTED_SCHEMA_TABLES lệch so với tables.ts (thiếu: ${listDriftMissing.join(', ')}; thừa: ${listDriftExtra.join(', ')})`,
      );
    }

    const tablesRes = await client.query(`
      SELECT table_name
      FROM information_schema.tables
      WHERE table_schema = 'public' AND table_type = 'BASE TABLE' AND table_name != '__shd_migrations'
      ORDER BY table_name;
    `);
    const actualTables = tablesRes.rows.map((r) => r.table_name);
    const actualSet = new Set(actualTables);
    const missingTables = EXPECTED_SCHEMA_TABLES.filter((t) => !actualSet.has(t));
    const unexpectedTables = actualTables.filter((t) => !expectedSet.has(t));

    console.log(`✓ Đếm số bảng cơ sở dữ liệu: ${actualTables.length}/${EXPECTED_SCHEMA_TABLES.length} bảng.`);
    if (missingTables.length > 0 || unexpectedTables.length > 0) {
      throw new Error(
        `Số lượng/danh sách bảng không khớp (thiếu: ${missingTables.join(', ') || 'none'}; ngoài schema: ${unexpectedTables.join(', ') || 'none'})`,
      );
    }

    // 2. Kiểm tra 10 Views
    const viewsRes = await client.query(`
      SELECT table_name
      FROM information_schema.views
      WHERE table_schema = 'public'
      ORDER BY table_name;
    `);
    const actualViews = viewsRes.rows.map((r) => r.table_name);
    const missingViews = EXPECTED_VIEWS.filter((v) => !actualViews.includes(v));
    console.log(`✓ Đếm số views bảo mật: ${actualViews.length}/${EXPECTED_VIEWS.length} views.`);
    if (missingViews.length > 0) {
      throw new Error(`Thiếu security views (${missingViews.join(', ')})`);
    }

    // 3. Kiểm tra Zero-Direct-Write trên 14 bảng bảo mật (INV-34)
    const grantsRes = await client.query(
      `
      SELECT grantee, table_name, privilege_type
      FROM information_schema.role_table_grants
      WHERE table_schema = 'public'
        AND grantee IN ('shd_app', 'shd_staff_api', 'shd_worker')
        AND privilege_type IN ('INSERT', 'UPDATE', 'DELETE')
        AND table_name = ANY($1::text[])
    `,
      [PROTECTED_TABLES],
    );

    if (grantsRes.rowCount > 0) {
      console.error('❌ Phát hiện vi phạm Zero-Direct-Write (INV-34):');
      for (const row of grantsRes.rows) {
        console.error(`  - Role [${row.grantee}] có quyền ${row.privilege_type} trực tiếp trên bảng [${row.table_name}]!`);
      }
      throw new Error('Vi phạm bất biến Zero-Direct-Write INV-34!');
    }
    console.log('✓ Bất biến INV-34 (Zero-Direct-Write): Connecting roles có ZERO quyền ghi trực tiếp trên 14 bảng bảo mật.');

    // 4. Kiểm tra INV-40: cấm SELECT trực tiếp trên learners và guardians cho shd_staff_api và shd_worker
    const piiDirectSelectRes = await client.query(`
      SELECT grantee, table_name
      FROM information_schema.role_table_grants
      WHERE table_schema = 'public'
        AND grantee IN ('shd_staff_api', 'shd_worker')
        AND privilege_type = 'SELECT'
        AND table_name IN ('learners', 'guardians')
    `);
    if (piiDirectSelectRes.rowCount > 0) {
      console.error('❌ Phát hiện vi phạm INV-40 (Direct PII Read):');
      for (const row of piiDirectSelectRes.rows) {
        console.error(`  - Role [${row.grantee}] có quyền SELECT trực tiếp trên bảng [${row.table_name}]!`);
      }
      throw new Error('Vi phạm bất biến INV-40!');
    }
    console.log('✓ Bất biến INV-40: shd_staff_api và shd_worker hoàn toàn CẤM SELECT trực tiếp trên bảng PII gốc (learners, guardians).');

    // 5. Kiểm tra INV-01: cấm SELECT trực tiếp trên answer_keys
    const answerKeySelectRes = await client.query(`
      SELECT grantee, table_name
      FROM information_schema.role_table_grants
      WHERE table_schema = 'public'
        AND grantee IN ('shd_app', 'shd_staff_api', 'shd_worker', 'shd_readonly')
        AND privilege_type = 'SELECT'
        AND table_name = 'answer_keys'
    `);
    const blockingAnswerKeyGrants = answerKeySelectRes.rows.filter(
      (row) => strictSec06 || row.grantee !== 'shd_staff_api',
    );
    if (blockingAnswerKeyGrants.length > 0) {
      throw new Error(
        `Vi phạm bất biến INV-01: answer_keys bị rò rỉ quyền SELECT cho [${blockingAnswerKeyGrants.map((r) => r.grantee).join(', ')}]!`,
      );
    }
    if (answerKeySelectRes.rows.some((row) => row.grantee === 'shd_staff_api')) {
      console.warn(
        '⚠️ Cảnh báo SEC-06 (chờ WP12): migration 0031 đang cấp SELECT ON answer_keys cho shd_staff_api; chạy với --strict-sec06 sau WP12 để chặn tuyệt đối.',
      );
    }
    console.log('✓ Bất biến INV-01: answer_keys được cô lập khỏi shd_app, shd_worker, shd_readonly.');

    const ownerRes = await client.query(`
      SELECT c.relname AS table_name, r.rolname AS owner
      FROM pg_class c JOIN pg_roles r ON r.oid = c.relowner
      WHERE c.relnamespace = 'public'::regnamespace
        AND c.relname IN ('answer_keys', 'results', 'result_section_scores', 'result_item_scores')
    `);
    const expectedOwners = new Map([
      ['answer_keys', 'shd_grader'],
      ['results', 'shd_grader'],
      ['result_section_scores', 'shd_grader'],
      ['result_item_scores', 'shd_grader'],
    ]);
    for (const row of ownerRes.rows) {
      if (expectedOwners.get(row.table_name) !== row.owner) {
        console.warn(`⚠️ Owner ${row.table_name}: ${row.owner} (kỳ vọng shd_grader ở Staging/VPS VN chuẩn).`);
      }
    }

    const functionRes = await client.query(
      `
      SELECT p.proname AS function_name
      FROM pg_proc p
      JOIN pg_namespace n ON n.oid = p.pronamespace
      WHERE n.nspname = 'public' AND p.proname = ANY($1::text[])
    `,
      [EXPECTED_FUNCTIONS],
    );
    const actualFunctions = new Set(functionRes.rows.map((row) => row.function_name));
    const missingFunctions = EXPECTED_FUNCTIONS.filter((name) => !actualFunctions.has(name));
    if (missingFunctions.length > 0) {
      throw new Error(`Thiếu grading functions: ${missingFunctions.join(', ')}`);
    }
    console.log('✓ Grading security functions tồn tại.');

    console.log('✅ KIỂM TRA DRIFT & MA TRẬN PHÂN QUYỀN THÀNH CÔNG!');
  } catch (err) {
    console.error('❌ Kiểm tra Drift thất bại:', err instanceof Error ? err.message : err);
    process.exit(1);
  } finally {
    await client.end().catch(() => undefined);
  }
}

const invokedPath = process.argv[1] ? pathToFileURL(path.resolve(process.argv[1])).href : '';
if (import.meta.url === invokedPath) {
  void checkDrift();
}
