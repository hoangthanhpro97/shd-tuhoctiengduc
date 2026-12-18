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
  'marketing_cost_ledger',
  'gift_code_redemptions',
];

export const BASELINE_VIEWS = [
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

export const P2_ANALYTICS_VIEWS = [
  'v_staff_visitor_analytics',
  'v_staff_learning_event_analytics',
  'v_staff_audio_usage_summary',
  'v_staff_entitlement_summary',
  'v_staff_audit_summary',
  'v_staff_crm_event_summary',
];

export const EXPECTED_VIEWS = [...BASELINE_VIEWS, ...P2_ANALYTICS_VIEWS];

export const P2_SENSITIVE_SOURCE_TABLES = [
  'visitors',
  'learning_events',
  'attempt_audio_plays',
  'attempt_entitlements',
  'audit_logs',
  'crm_inbound_events',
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
  'marketing_cost_ledger',
  'gift_code_redemptions',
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
  const require0044 = process.argv.includes('--require-0044');
  const require0045 = process.argv.includes('--require-0045');
  const require0046 = process.argv.includes('--require-0046');
  const require0047 = process.argv.includes('--require-0047');
  const require0048 = process.argv.includes('--require-0048');
  const isTestTarget = process.argv.includes('--test');
  const connectionString = isTestTarget
    ? (
        env.TEST_DATABASE_URL ||
        (env.SHD_MIGRATOR_PASSWORD
          ? `postgresql://shd_migrator:${env.SHD_MIGRATOR_PASSWORD}@127.0.0.1:5432/shd_test`
          : '')
      )
    : (
        env.MIGRATOR_DATABASE_URL ||
        env.DATABASE_URL ||
        (env.SHD_MIGRATOR_PASSWORD
          ? `postgresql://shd_migrator:${env.SHD_MIGRATOR_PASSWORD}@127.0.0.1:5432/shd_tuhoctiengduc`
          : '')
      );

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
    const { rows: m0047AppliedRows } = await client
      .query(
        `
      SELECT 1 FROM "__shd_migrations"
      WHERE "name" = '0047_li_biz_01b_attribution_cost_pql.sql'
      LIMIT 1
    `,
      )
      .catch(() => ({ rows: [] }));
    const { rows: m0048AppliedRows } = await client
      .query(
        `
      SELECT 1 FROM "__shd_migrations"
      WHERE "name" = '0048_wp_web_01_student_hub_profile.sql'
      LIMIT 1
    `,
      )
      .catch(() => ({ rows: [] }));
    const has0047Expected =
      require0047 || m0047AppliedRows.length > 0 || actualSet.has('marketing_cost_ledger');
    const has0048Expected =
      require0048 || m0048AppliedRows.length > 0 || actualSet.has('gift_code_redemptions');
    const effectiveExpectedTables = EXPECTED_SCHEMA_TABLES.filter((t) => {
      if (t === 'marketing_cost_ledger' && !has0047Expected) return false;
      if (t === 'gift_code_redemptions' && !has0048Expected) return false;
      return true;
    });
    const effectiveExpectedSet = new Set(effectiveExpectedTables);
    const missingTables = effectiveExpectedTables.filter((t) => !actualSet.has(t));
    const unexpectedTables = actualTables.filter((t) => !effectiveExpectedSet.has(t));

    console.log(
      `✓ Đếm số bảng cơ sở dữ liệu: ${actualTables.length}/${effectiveExpectedTables.length} bảng.`,
    );
    if (missingTables.length > 0 || unexpectedTables.length > 0) {
      throw new Error(
        `Số lượng/danh sách bảng không khớp (thiếu: ${missingTables.join(', ') || 'none'}; ngoài schema: ${unexpectedTables.join(', ') || 'none'})`,
      );
    }

    // 2. Kiểm tra 11 Baseline Views & 6 P2 Analytics Views (nếu 0044 đã áp dụng hoặc --require-0044)
    const mig0044Res = await client.query(
      `SELECT 1 FROM "__shd_migrations" WHERE "name" = '0044_p2_db_security_views.sql' LIMIT 1`,
    ).catch(() => ({ rowCount: 0 }));
    const verify0044 = require0044 || (mig0044Res.rowCount ?? 0) > 0;
    const viewsRes = await client.query(`
      SELECT table_name
      FROM information_schema.views
      WHERE table_schema = 'public'
      ORDER BY table_name;
    `);
    const actualViews = viewsRes.rows.map((r) => r.table_name);
    const targetViews = verify0044 ? EXPECTED_VIEWS : BASELINE_VIEWS;
    const missingViews = targetViews.filter((v) => !actualViews.includes(v));
    console.log(
      `✓ Đếm số views bảo mật: ${actualViews.length}/${targetViews.length} views (${verify0044 ? 'bao gồm 6 P2 Analytics Views' : 'mốc baseline trước 0044'}).`,
    );
    if (missingViews.length > 0) {
      throw new Error(`Thiếu security views (${missingViews.join(', ')})`);
    }

    if (verify0044) {
      // Xác minh 6 P2 views bật security_barrier=true, owner shd_analytics_owner ít quyền nhất và ZERO direct SELECT trên 6 bảng nhạy cảm
      const p2ViewMetaRes = await client.query(
        `SELECT c.relname AS view_name, r.rolname AS owner, COALESCE(c.reloptions, ARRAY[]::text[]) AS reloptions
         FROM pg_class c
         JOIN pg_roles r ON r.oid = c.relowner
         WHERE c.relnamespace = 'public'::regnamespace
           AND c.relkind = 'v'
           AND c.relname = ANY($1::text[])`,
        [P2_ANALYTICS_VIEWS],
      );
      for (const row of p2ViewMetaRes.rows) {
        if (row.owner !== 'shd_analytics_owner') {
          throw new Error(`View [${row.view_name}] đang thuộc [${row.owner}] thay vì [shd_analytics_owner]!`);
        }
        if (!Array.isArray(row.reloptions) || !row.reloptions.includes('security_barrier=true')) {
          throw new Error(`View [${row.view_name}] chưa bật security_barrier=true!`);
        }
      }

      const analyticsOwnerWrites = await client.query(
        `SELECT g.table_name, g.privilege_type
         FROM information_schema.role_table_grants g
         JOIN information_schema.tables t
           ON t.table_schema = g.table_schema AND t.table_name = g.table_name
         WHERE g.table_schema = 'public'
           AND t.table_type = 'BASE TABLE'
           AND g.grantee = 'shd_analytics_owner'
           AND g.privilege_type IN ('INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER')`,
      );
      if ((analyticsOwnerWrites.rowCount ?? 0) > 0) {
        throw new Error(`shd_analytics_owner có quyền ghi thừa trên bảng: ${analyticsOwnerWrites.rows.map((r) => `${r.table_name}.${r.privilege_type}`).join(', ')}`);
      }

      const p2RawSelectRes = await client.query(
        `SELECT grantee, table_name, privilege_type
         FROM information_schema.role_table_grants
         WHERE table_schema = 'public'
           AND grantee IN ('shd_staff_api', 'shd_readonly', 'PUBLIC')
           AND privilege_type IN ('SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE')
           AND table_name = ANY($1::text[])`,
        [P2_SENSITIVE_SOURCE_TABLES],
      );
      if ((p2RawSelectRes.rowCount ?? 0) > 0) {
        throw new Error(
          `Vi phạm P2-DB-VIEWS Least Privilege: [${p2RawSelectRes.rows.map((r) => `${r.grantee}:${r.privilege_type}->${r.table_name}`).join(', ')}] còn quyền trực tiếp!`,
        );
      }

      // Xác minh quyền nghiệp vụ hợp lệ được bảo toàn cho shd_app & shd_worker
      const appLearningInsertRes = await client.query(
        `SELECT 1 FROM information_schema.role_table_grants
         WHERE table_schema = 'public' AND grantee = 'shd_app' AND table_name = 'learning_events' AND privilege_type = 'INSERT'`,
      );
      if ((appLearningInsertRes.rowCount ?? 0) === 0) {
        throw new Error('Vi phạm bảo toàn quyền nghiệp vụ: shd_app mất quyền INSERT ON learning_events!');
      }
      const workerCrmRes = await client.query(
        `SELECT privilege_type FROM information_schema.role_table_grants
         WHERE table_schema = 'public' AND grantee = 'shd_worker' AND table_name = 'crm_inbound_events'`,
      );
      const workerPrivs = new Set(workerCrmRes.rows.map((r) => r.privilege_type));
      for (const reqPriv of ['SELECT', 'INSERT', 'UPDATE']) {
        if (!workerPrivs.has(reqPriv)) {
          throw new Error(`Vi phạm bảo toàn quyền nghiệp vụ: shd_worker mất quyền ${reqPriv} ON crm_inbound_events!`);
        }
      }

      console.log('✓ Bất biến P2-DB-VIEWS (0044): 6 security_barrier views thuộc shd_analytics_owner (0 quyền ghi), CẤM SELECT trực tiếp khỏi shd_staff_api/shd_readonly/PUBLIC và bảo toàn quyền nghiệp vụ shd_app/shd_worker.');
    } else {
      console.log('ℹ️  Migration 0044 chưa áp dụng trên DB này; chạy với --require-0044 trên TEST_DATABASE_URL sau khi migrate 0044.');
    }

    const mig0045Res = await client
      .query(`SELECT 1 FROM "__shd_migrations" WHERE "name" = '0045_p2_db_hotfixes.sql' LIMIT 1`)
      .catch(() => ({ rowCount: 0 }));
    const verify0045 = require0045 || (mig0045Res.rowCount ?? 0) > 0;
    if (verify0045) {
      const schemaPrivRes = await client.query(
        `SELECT
           has_schema_privilege('shd_analytics_owner', 'public', 'USAGE') AS has_usage,
           has_schema_privilege('shd_analytics_owner', 'public', 'CREATE') AS has_create`,
      );
      const priv = schemaPrivRes.rows[0];
      if (!priv?.has_usage || priv?.has_create) {
        throw new Error(
          `Vi phạm Least Privilege 0045 trên shd_analytics_owner: USAGE=${String(priv?.has_usage)}, CREATE=${String(priv?.has_create)} (yêu cầu USAGE=true, CREATE=false)!`,
        );
      }
      const hotfixFnRes = await client.query(
        `SELECT p.proname AS fn_name, p.prosecdef
         FROM pg_proc p
         JOIN pg_namespace n ON n.oid = p.pronamespace
         WHERE n.nspname = 'public'
           AND p.proname = ANY($1::text[])`,
        [['check_learner_career_consent_eligibility', 'record_consent', 'start_audio_play']],
      );
      const fnNames = new Set(hotfixFnRes.rows.filter((r) => r.prosecdef).map((r) => r.fn_name));
      for (const reqFn of ['check_learner_career_consent_eligibility', 'record_consent', 'start_audio_play']) {
        if (!fnNames.has(reqFn)) {
          throw new Error(`Thiếu SECURITY DEFINER function [${reqFn}] của Migration 0045!`);
        }
      }
      console.log('✓ Bất biến P2-DB-HOTFIX (0045): shd_analytics_owner chỉ giữ USAGE (CREATE revoked), check_learner_career_consent_eligibility & atomic start_audio_play sẵn sàng.');
    } else {
      console.log('ℹ️  Migration 0045 chưa áp dụng trên DB này; chạy với --require-0045 trên TEST_DATABASE_URL sau khi migrate 0045.');
    }

    const mig0046Res = await client
      .query(`SELECT 1 FROM "__shd_migrations" WHERE "name" = '0046_li_qa_01_analytics_integrity.sql' LIMIT 1`)
      .catch(() => ({ rowCount: 0 }));
    const verify0046 = require0046 || (mig0046Res.rowCount ?? 0) > 0;
    if (verify0046) {
      const eventIdColRes = await client.query(
        `SELECT 1 FROM information_schema.columns
         WHERE table_schema = 'public' AND table_name = 'learning_events' AND column_name = 'event_id'`,
      );
      if ((eventIdColRes.rowCount ?? 0) === 0) {
        throw new Error('Thiếu cột learning_events.event_id của Migration 0046!');
      }
      const eventIdUqRes = await client.query(
        `SELECT 1 FROM pg_constraint
         WHERE conname = 'uq_learning_events_event_id'
           AND conrelid = 'public.learning_events'::regclass
           AND contype = 'u'`,
      );
      if ((eventIdUqRes.rowCount ?? 0) === 0) {
        throw new Error('Thiếu ràng buộc UNIQUE uq_learning_events_event_id của Migration 0046!');
      }
      const viewColsRes = await client.query(
        `SELECT column_name
         FROM information_schema.columns
         WHERE table_schema = 'public' AND table_name = 'v_staff_learning_event_analytics'`,
      );
      const viewCols = new Set(viewColsRes.rows.map((r) => r.column_name));
      for (const reqCol of ['data_origin', 'session_id', 'lesson_run_id', 'event_id']) {
        if (!viewCols.has(reqCol)) {
          throw new Error(`Thiếu cột [${reqCol}] trong v_staff_learning_event_analytics (Migration 0046)!`);
        }
      }
      if (viewCols.has('event_payload')) {
        throw new Error('Vi phạm bảo mật 0046: v_staff_learning_event_analytics bị lộ raw event_payload!');
      }
      const viewMeta0046 = await client.query(
        `SELECT r.rolname AS owner, COALESCE(c.reloptions, ARRAY[]::text[]) AS reloptions
         FROM pg_class c
         JOIN pg_roles r ON r.oid = c.relowner
         WHERE c.relnamespace = 'public'::regnamespace
           AND c.relname = 'v_staff_learning_event_analytics'`,
      );
      const vm = viewMeta0046.rows[0];
      if (vm?.owner !== 'shd_analytics_owner' || !vm?.reloptions?.includes('security_barrier=true')) {
        throw new Error(`Vi phạm 0046 owner/security_barrier trên v_staff_learning_event_analytics: ${JSON.stringify(vm)}`);
      }
      const originCheckRes = await client.query(
        `SELECT has_schema_privilege('shd_analytics_owner', 'public', 'CREATE') AS has_create`,
      );
      if (originCheckRes.rows[0]?.has_create) {
        throw new Error('Vi phạm Least Privilege 0046: shd_analytics_owner bị cấp lại CREATE ON SCHEMA public!');
      }
      console.log('✓ Bất biến LI-QA-01 (0046): learning_events.event_id UNIQUE, view v_staff_learning_event_analytics đủ 4 cột chuẩn hóa (data_origin, session_id, lesson_run_id, event_id), không lộ raw payload & bảo toàn shd_analytics_owner.');
    } else {
      console.log('ℹ️  Migration 0046 chưa áp dụng trên DB này; chạy với --require-0046 trên TEST_DATABASE_URL sau khi migrate 0046.');
    }

    const has0047Migration = m0047AppliedRows.length > 0;
    if (require0047 && !has0047Migration) {
      throw new Error('Drift detected: thiếu migration bắt buộc 0047_li_biz_01b_attribution_cost_pql.sql (--require-0047).');
    }

    if (has0047Migration || require0047) {
      const { rows: mclOwnerRows } = await client.query(`
        SELECT pg_get_userbyid(c.relowner) AS owner_name
        FROM pg_class c
        JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname = 'public' AND c.relname = 'marketing_cost_ledger' AND c.relkind = 'r'
      `);
      if (mclOwnerRows[0]?.owner_name !== 'shd_ledger_admin') {
        throw new Error(`Drift detected: marketing_cost_ledger phải thuộc owner shd_ledger_admin (thực tế: ${mclOwnerRows[0]?.owner_name || 'none'}).`);
      }

      const { rows: attrColsRows } = await client.query(`
        SELECT table_name, array_agg(column_name::text) AS cols
        FROM information_schema.columns
        WHERE table_schema = 'public'
          AND table_name IN ('visitors', 'leads', 'v_staff_visitor_analytics', 'v_staff_learning_event_analytics')
        GROUP BY table_name
      `);
      const colsByTable = new Map(attrColsRows.map((r) => [r.table_name, new Set(r.cols)]));
      const requiredAttributionCols = [
        'first_utm_source',
        'first_utm_medium',
        'first_utm_campaign',
        'first_utm_content',
        'first_landing_page',
        'last_utm_source',
        'last_utm_medium',
        'last_utm_campaign',
        'trigger_content_slug',
        'channel_group',
        'device_type',
        'data_origin',
      ];
      for (const tbl of ['visitors', 'leads', 'v_staff_visitor_analytics', 'v_staff_learning_event_analytics']) {
        const set = colsByTable.get(tbl);
        const missing = requiredAttributionCols.filter((c) => !set?.has(c));
        if (missing.length > 0) {
          throw new Error(`Drift detected (0047): ${tbl} thiếu cột attribution: ${missing.join(', ')}`);
        }
      }

      const { rows: viewSecRows } = await client.query(`
        SELECT c.relname, pg_get_userbyid(c.relowner) AS owner_name
        FROM pg_class c
        JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname = 'public'
          AND c.relname IN ('v_staff_visitor_analytics', 'v_staff_learning_event_analytics')
      `);
      for (const r of viewSecRows) {
        if (r.owner_name !== 'shd_analytics_owner') {
          throw new Error(`Drift detected (0047): view ${r.relname} không thuộc shd_analytics_owner.`);
        }
      }

      const { rows: rpc0047Rows } = await client.query(`
        SELECT p.proname, pg_get_userbyid(p.proowner) AS owner_name, p.prosecdef
        FROM pg_proc p
        JOIN pg_namespace n ON n.oid = p.pronamespace
        WHERE n.nspname = 'public'
          AND p.proname IN (
            'record_visitor_attribution',
            'record_lead_attribution',
            'upsert_marketing_cost_entry',
            'delete_marketing_cost_entry'
          )
      `);
      const rpcMap = new Map(rpc0047Rows.map((r) => [r.proname, r]));
      const expectedRpcOwners = {
        record_visitor_attribution: 'shd_attempt_mgr',
        record_lead_attribution: 'shd_auth_admin',
        upsert_marketing_cost_entry: 'shd_ledger_admin',
        delete_marketing_cost_entry: 'shd_ledger_admin',
      };
      for (const [fn, expectedOwner] of Object.entries(expectedRpcOwners)) {
        const meta = rpcMap.get(fn);
        if (!meta || !meta.prosecdef || meta.owner_name !== expectedOwner) {
          throw new Error(`Drift detected (0047): RPC ${fn} thiếu hoặc sai SECURITY DEFINER/owner (${meta?.owner_name || 'missing'}).`);
        }
      }

      console.log('✓ Bất biến LI-BIZ-01B (0047): marketing_cost_ledger (INV-34 shd_ledger_admin), Dual-Touch UTM + data_origin trên visitors/leads/views & 4 RPC SECURITY DEFINER đạt chuẩn.');
    } else {
      console.log('ℹ️  Migration 0047 chưa áp dụng trên DB này; chạy với --require-0047 trên TEST_DATABASE_URL sau khi migrate 0047.');
    }

    const has0048Migration = m0048AppliedRows.length > 0;
    if (require0048 && !has0048Migration) {
      throw new Error('Drift detected: thiếu migration bắt buộc 0048_wp_web_01_student_hub_profile.sql (--require-0048).');
    }

    if (has0048Migration || require0048) {
      const { rows: gcrOwnerRows } = await client.query(`
        SELECT pg_get_userbyid(c.relowner) AS owner_name
        FROM pg_class c
        JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname = 'public' AND c.relname = 'gift_code_redemptions' AND c.relkind = 'r'
      `);
      if (gcrOwnerRows[0]?.owner_name !== 'shd_privacy_admin') {
        throw new Error(`Drift detected: gift_code_redemptions phải thuộc owner shd_privacy_admin (thực tế: ${gcrOwnerRows[0]?.owner_name || 'none'}).`);
      }

      const appForbiddenSelect = await client.query(`
        SELECT table_name, privilege_type
        FROM information_schema.role_table_grants
        WHERE table_schema = 'public'
          AND grantee = 'shd_app'
          AND privilege_type = 'SELECT'
          AND table_name IN ('learners', 'guardians', 'learning_events', 'answer_keys', 'gift_code_redemptions')
      `);
      if ((appForbiddenSelect.rowCount ?? 0) > 0) {
        throw new Error(
          `Drift detected (0048): shd_app vẫn còn SELECT trực tiếp trên [${appForbiddenSelect.rows.map((r) => r.table_name).join(', ')}]`,
        );
      }

      const { rows: rpc0048Rows } = await client.query(`
        SELECT p.proname, pg_get_userbyid(p.proowner) AS owner_name, p.prosecdef
        FROM pg_proc p
        JOIN pg_namespace n ON n.oid = p.pronamespace
        WHERE n.nspname = 'public'
          AND p.proname IN (
            'get_student_learning_hub',
            'get_student_account_profile',
            'update_student_account_goal',
            'revoke_student_career_consent',
            'redeem_gift_code_for_visitor'
          )
      `);
      const rpc0048Map = new Map(rpc0048Rows.map((r) => [r.proname, r]));
      const expected0048Owners = {
        get_student_learning_hub: 'shd_auth_admin',
        get_student_account_profile: 'shd_auth_admin',
        update_student_account_goal: 'shd_auth_admin',
        revoke_student_career_consent: 'shd_auth_admin',
        redeem_gift_code_for_visitor: 'shd_privacy_admin',
      };
      for (const [fn, expectedOwner] of Object.entries(expected0048Owners)) {
        const meta = rpc0048Map.get(fn);
        if (!meta || !meta.prosecdef || meta.owner_name !== expectedOwner) {
          throw new Error(`Drift detected (0048): RPC ${fn} thiếu hoặc sai SECURITY DEFINER/owner (${meta?.owner_name || 'missing'}).`);
        }
      }

      console.log('✓ Bất biến WP-WEB-01 (0048): gift_code_redemptions (INV-34 shd_privacy_admin), zero direct SELECT (learners/guardians/learning_events/answer_keys) & 5 RPC SECURITY DEFINER đạt chuẩn.');
    } else {
      console.log('ℹ️  Migration 0048 chưa áp dụng trên DB này; chạy với --require-0048 trên TEST_DATABASE_URL sau khi migrate 0048.');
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
