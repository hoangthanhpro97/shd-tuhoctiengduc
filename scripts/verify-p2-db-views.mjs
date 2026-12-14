/**
 * Reusable live verification harness for P2-DB-VIEWS (Migration 0044) against an ISOLATED test database ONLY.
 *
 * Strictly refuses to run unless TEST_DATABASE_URL points to a DIFFERENT host/database/branch from DATABASE_URL.
 * Verifies:
 *   1. Host/DB isolation check (TEST_DATABASE_URL != DATABASE_URL)
 *   2. View Owner least-privilege attributes & zero write grants (`shd_analytics_owner`)
 *   3. Positive SELECT on all 6 P2 Analytics Views + `v_staff_learners` under least-privilege LOGIN role
 *   4. Negative 42501 permission denied on all 6 sensitive tables + `learners` + `guardians` + `answer_keys`
 *   5. Negative 42501 on direct INSERT/UPDATE/DELETE (`INV-34`) and privilege escalation (`SET ROLE`)
 *   6. Column sanitization check via `information_schema.columns`
 *   7. Optional `--with-rollback-reapply` cycle verifying `0044_p2_db_security_views.down.sql` + re-apply
 *
 * Usage:
 *   TEST_DATABASE_URL=postgresql://shd_migrator:...@127.0.0.1:5432/shd_test node scripts/verify-p2-db-views.mjs [--with-rollback-reapply]
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import pg from 'pg';

const repoRoot = process.cwd();

function loadEnvMap() {
  const envPath = path.join(repoRoot, '.env');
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

function assertIsolatedTestDatabase(testUrl, prodOrActiveUrl) {
  if (!testUrl) {
    throw new Error('BLOCKED: TEST_DATABASE_URL is not configured. Never run P2-DB-VIEWS verification against DATABASE_URL.');
  }
  const parsedTest = new URL(testUrl);
  if (prodOrActiveUrl) {
    const parsedActive = new URL(prodOrActiveUrl);
    const sameHost = parsedTest.hostname.toLowerCase() === parsedActive.hostname.toLowerCase();
    const samePort = (parsedTest.port || '5432') === (parsedActive.port || '5432');
    const sameDb = parsedTest.pathname.replace(/^\//u, '') === parsedActive.pathname.replace(/^\//u, '');
    if (sameHost && samePort && sameDb) {
      throw new Error(
        `BLOCKED: TEST_DATABASE_URL targets the exact same database [${parsedTest.hostname}/${parsedTest.pathname.replace(/^\//u, '')}] as DATABASE_URL!`,
      );
    }
  }
  return parsedTest;
}

const P2_VIEWS = [
  'v_staff_visitor_analytics',
  'v_staff_learning_event_analytics',
  'v_staff_audio_usage_summary',
  'v_staff_entitlement_summary',
  'v_staff_audit_summary',
  'v_staff_crm_event_summary',
];

const BLOCKED_TABLES_FOR_STAFF_API = [
  'visitors',
  'learning_events',
  'attempt_audio_plays',
  'attempt_entitlements',
  'audit_logs',
  'crm_inbound_events',
  'learners',
  'guardians',
];

const BLOCKED_TABLES = [...BLOCKED_TABLES_FOR_STAFF_API, 'answer_keys'];

const FORBIDDEN_VIEW_COLUMNS = [
  'visitor_token_hash',
  'user_agent',
  'ip_hash',
  'current_session_token_hash',
  'event_payload',
  'payload',
  'details',
  'phone_hash',
  'phone_encrypted',
  'email',
  'full_name',
  'password_hash',
];

async function expectPermissionDenied(client, label, sql) {
  try {
    await client.query(sql);
    throw new Error(`SECURITY FAILURE [${label}]: Expected 42501 permission denied, but query succeeded.`);
  } catch (err) {
    if (err && typeof err === 'object' && 'code' in err && err.code === '42501') {
      console.log(`✓ Negative test [${label}] -> 42501 permission denied`);
      return;
    }
    throw err;
  }
}

async function withEphemeralLoginClient(adminClient, parsedTestUrl, testUrlSsl, parentRole, fn) {
  const dbName = parsedTestUrl.pathname.replace(/^\//u, '');
  const tempRole = `shd_p2_test_${parentRole || 'public'}_${crypto.randomBytes(3).toString('hex')}`;
  const tempPass = crypto.randomBytes(24).toString('hex');
  await adminClient.query(
    `CREATE ROLE "${tempRole}" WITH LOGIN PASSWORD '${tempPass}' NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS`,
  );
  if (parentRole) {
    await adminClient.query(`GRANT "${parentRole}" TO "${tempRole}"`);
  }
  await adminClient.query(`GRANT CONNECT ON DATABASE "${dbName}" TO "${tempRole}"`);

  const loginUrl = new URL(parsedTestUrl.toString());
  loginUrl.username = tempRole;
  loginUrl.password = tempPass;
  const client = new pg.Client({ connectionString: loginUrl.toString(), ssl: testUrlSsl });

  try {
    await client.connect();
    await fn(client, tempRole);
  } finally {
    await client.end().catch(() => undefined);
    await adminClient.query(`REVOKE ALL PRIVILEGES ON DATABASE "${dbName}" FROM "${tempRole}"`).catch(() => undefined);
    if (parentRole) {
      await adminClient.query(`REVOKE "${parentRole}" FROM "${tempRole}"`).catch(() => undefined);
    }
    await adminClient.query(`DROP ROLE IF EXISTS "${tempRole}"`).catch(() => undefined);
  }
}

async function resolveRoleAdminClient(adminClient, parsedTestUrl, env, testUrlSsl) {
  const capRes = await adminClient.query(
    `SELECT (r.rolsuper OR r.rolcreaterole) AS can_create_role
     FROM pg_roles r WHERE r.rolname = current_user`,
  );
  if (capRes.rows[0]?.can_create_role) {
    return { roleClient: adminClient, ownsRoleClient: false };
  }

  const isLocalHost = parsedTestUrl.hostname === '127.0.0.1' || parsedTestUrl.hostname === 'localhost';
  const dbName = parsedTestUrl.pathname.replace(/^\//u, '');
  if (env.TEST_ROLE_ADMIN_URL) {
    assertIsolatedTestDatabase(env.TEST_ROLE_ADMIN_URL, env.DATABASE_URL);
    const roleClient = new pg.Client({ connectionString: env.TEST_ROLE_ADMIN_URL, ssl: resolveSslOption(env.TEST_ROLE_ADMIN_URL) });
    await roleClient.connect();
    return { roleClient, ownsRoleClient: true };
  }
  if (isLocalHost && env.POSTGRES_PASSWORD) {
    const localAdminUrl = `postgresql://${env.POSTGRES_USER || 'postgres'}:${env.POSTGRES_PASSWORD}@${parsedTestUrl.hostname}:${parsedTestUrl.port || '5432'}/${dbName}`;
    assertIsolatedTestDatabase(localAdminUrl, env.DATABASE_URL);
    const roleClient = new pg.Client({ connectionString: localAdminUrl, ssl: testUrlSsl });
    await roleClient.connect();
    return { roleClient, ownsRoleClient: true };
  }
  throw new Error('TEST_DATABASE_URL lacks CREATEROLE and neither TEST_ROLE_ADMIN_URL nor local POSTGRES_PASSWORD is available.');
}

async function runPermissionChecks(adminClient, roleAdminClient, parsedTestUrl, testUrlSsl) {
  // 1. Audit View Owner `shd_analytics_owner`
  const ownerRoleRes = await adminClient.query(
    `SELECT rolname, rolsuper, rolbypassrls, rolcreaterole, rolcreatedb, rolcanlogin
     FROM pg_roles WHERE rolname = 'shd_analytics_owner'`,
  );
  if (ownerRoleRes.rowCount !== 1) {
    throw new Error('Role shd_analytics_owner does not exist on isolated test DB.');
  }
  const ownerAttrs = ownerRoleRes.rows[0];
  if (ownerAttrs.rolsuper || ownerAttrs.rolbypassrls || ownerAttrs.rolcreaterole || ownerAttrs.rolcreatedb || ownerAttrs.rolcanlogin) {
    throw new Error(`shd_analytics_owner has unsafe privileges: ${JSON.stringify(ownerAttrs)}`);
  }

  const ownerWriteGrants = await adminClient.query(
    `SELECT g.table_name, g.privilege_type
     FROM information_schema.role_table_grants g
     JOIN information_schema.tables t
       ON t.table_schema = g.table_schema AND t.table_name = g.table_name
     WHERE g.table_schema = 'public'
       AND t.table_type = 'BASE TABLE'
       AND g.grantee = 'shd_analytics_owner'
       AND g.privilege_type IN ('INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER')`,
  );
  if ((ownerWriteGrants.rowCount ?? 0) > 0) {
    throw new Error(`shd_analytics_owner has unexpected write grants: ${JSON.stringify(ownerWriteGrants.rows)}`);
  }

  // 2. Column sanitization verification across all 6 new views
  const colsRes = await adminClient.query(
    `SELECT table_name, column_name
     FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = ANY($1::text[])`,
    [P2_VIEWS],
  );
  for (const row of colsRes.rows) {
    if (FORBIDDEN_VIEW_COLUMNS.includes(row.column_name)) {
      throw new Error(`Forbidden sensitive column [${row.table_name}.${row.column_name}] exposed in P2 view!`);
    }
  }
  console.log('✓ Column sanitization verified: 0 sensitive/PII/hash/raw-JSONB columns across 6 views.');

  // 3. Real LOGIN verification for shd_staff_api
  await withEphemeralLoginClient(roleAdminClient, parsedTestUrl, testUrlSsl, 'shd_staff_api', async (staffLoginClient) => {
    const whoRes = await staffLoginClient.query(
      `SELECT current_user, session_user, r.rolsuper, r.rolbypassrls
       FROM pg_roles r WHERE r.rolname = current_user`,
    );
    console.log('✓ Real least-privilege shd_staff_api LOGIN identity:', JSON.stringify(whoRes.rows[0]));

    for (const viewName of [...P2_VIEWS, 'v_staff_learners', 'v_masked_consents', 'v_masked_guardians']) {
      await staffLoginClient.query(`SELECT COUNT(*)::int AS cnt FROM "${viewName}"`);
      console.log(`✓ [shd_staff_api] Positive SELECT on [${viewName}] succeeded`);
    }

    for (const tableName of BLOCKED_TABLES_FOR_STAFF_API) {
      await expectPermissionDenied(staffLoginClient, `shd_staff_api SELECT ${tableName}`, `SELECT 1 FROM "${tableName}" LIMIT 1`);
    }
    await expectPermissionDenied(staffLoginClient, 'shd_staff_api INSERT leads (INV-34)', `INSERT INTO "leads" DEFAULT VALUES`);
    await expectPermissionDenied(staffLoginClient, 'shd_staff_api SET ROLE shd_migrator', `SET ROLE shd_migrator`);
  });

  // 4. Real LOGIN verification for shd_readonly
  await withEphemeralLoginClient(roleAdminClient, parsedTestUrl, testUrlSsl, 'shd_readonly', async (roClient) => {
    for (const viewName of [...P2_VIEWS, 'v_masked_learners', 'v_masked_consents', 'v_masked_guardians']) {
      await roClient.query(`SELECT COUNT(*)::int AS cnt FROM "${viewName}"`);
    }
    console.log('✓ [shd_readonly] Positive SELECT on 6 P2 views + baseline masked views succeeded');
    for (const tableName of BLOCKED_TABLES) {
      await expectPermissionDenied(roClient, `shd_readonly SELECT ${tableName}`, `SELECT 1 FROM "${tableName}" LIMIT 1`);
    }
    await expectPermissionDenied(roClient, 'shd_readonly SET ROLE shd_migrator', `SET ROLE shd_migrator`);
  });

  // 5. Real LOGIN verification for PUBLIC (ungranted role)
  await withEphemeralLoginClient(roleAdminClient, parsedTestUrl, testUrlSsl, null, async (pubClient) => {
    for (const viewName of P2_VIEWS) {
      await expectPermissionDenied(pubClient, `PUBLIC SELECT ${viewName}`, `SELECT 1 FROM "public"."${viewName}" LIMIT 1`);
    }
    for (const tableName of BLOCKED_TABLES) {
      await expectPermissionDenied(pubClient, `PUBLIC SELECT ${tableName}`, `SELECT 1 FROM "public"."${tableName}" LIMIT 1`);
    }
    await expectPermissionDenied(pubClient, 'PUBLIC SET ROLE shd_staff_api', `SET ROLE shd_staff_api`);
  });

  // 6. Business permission preservation + negative boundary for shd_app (Student Web App)
  await withEphemeralLoginClient(roleAdminClient, parsedTestUrl, testUrlSsl, 'shd_app', async (appClient) => {
    for (const viewName of P2_VIEWS) {
      await expectPermissionDenied(appClient, `shd_app SELECT ${viewName}`, `SELECT 1 FROM "${viewName}" LIMIT 1`);
    }
    for (const blocked of ['learning_events', 'audit_logs', 'crm_inbound_events', 'learners', 'guardians', 'answer_keys']) {
      await expectPermissionDenied(appClient, `shd_app SELECT ${blocked}`, `SELECT 1 FROM "${blocked}" LIMIT 1`);
    }
    await appClient.query('SELECT COUNT(*)::int FROM "visitors"');
    await appClient.query('SELECT COUNT(*)::int FROM "attempt_audio_plays"');
    await appClient.query('SELECT COUNT(*)::int FROM "attempt_entitlements"');
    await appClient.query('BEGIN');
    await appClient.query(
      `INSERT INTO "learning_events" ("event_name", "event_payload") VALUES ('p2_test_probe', '{"module":"diktat"}'::jsonb)`,
    );
    await appClient.query('ROLLBACK');
    console.log('✓ [shd_app] Business reads (visitors/audio/entitlements) & INSERT learning_events preserved; raw PII/analytics blocked');
  });

  // 7. Business permission preservation + negative boundary for shd_worker (Integration Worker)
  await withEphemeralLoginClient(roleAdminClient, parsedTestUrl, testUrlSsl, 'shd_worker', async (workerClient) => {
    for (const viewName of P2_VIEWS) {
      await expectPermissionDenied(workerClient, `shd_worker SELECT ${viewName}`, `SELECT 1 FROM "${viewName}" LIMIT 1`);
    }
    for (const blocked of ['visitors', 'learning_events', 'attempt_audio_plays', 'attempt_entitlements', 'audit_logs', 'learners', 'guardians', 'answer_keys']) {
      await expectPermissionDenied(workerClient, `shd_worker SELECT ${blocked}`, `SELECT 1 FROM "${blocked}" LIMIT 1`);
    }
    await expectPermissionDenied(workerClient, 'shd_worker DELETE crm_inbound_events', `DELETE FROM "crm_inbound_events" WHERE false`);
    await workerClient.query('BEGIN');
    await workerClient.query('SELECT COUNT(*)::int FROM "crm_inbound_events"');
    await workerClient.query(
      `INSERT INTO "crm_inbound_events" ("external_event_id", "event_type", "payload")
       VALUES ($1, 'probe', '{}'::jsonb)`,
      [`probe-${crypto.randomBytes(6).toString('hex')}`],
    );
    await workerClient.query(
      `UPDATE "crm_inbound_events" SET "processed" = true WHERE "external_event_id" = $1`,
      ['non-existent-probe-id'],
    );
    await workerClient.query('ROLLBACK');
    console.log('✓ [shd_worker] SELECT/INSERT/UPDATE on crm_inbound_events preserved; DELETE & 5 other sensitive tables blocked');
  });
}

async function main() {
  const env = loadEnvMap();
  const parsedTestUrl = assertIsolatedTestDatabase(env.TEST_DATABASE_URL, env.DATABASE_URL);
  const testUrlSsl = resolveSslOption(env.TEST_DATABASE_URL);
  const withRollbackReapply = process.argv.includes('--with-rollback-reapply');

  console.log(`✓ Isolated test DB verified: host=${parsedTestUrl.hostname}, db=${parsedTestUrl.pathname.replace(/^\//u, '')}`);

  const adminClient = new pg.Client({ connectionString: env.TEST_DATABASE_URL, ssl: testUrlSsl });
  await adminClient.connect();
  const { roleClient: roleAdminClient, ownsRoleClient } = await resolveRoleAdminClient(
    adminClient,
    parsedTestUrl,
    env,
    testUrlSsl,
  );
  try {
    await runPermissionChecks(adminClient, roleAdminClient, parsedTestUrl, testUrlSsl);

    if (withRollbackReapply) {
      console.log('--- Running 0044 Rollback + Clean State Check + Re-apply Verification ---');
      const downSql = fs.readFileSync(
        path.join(repoRoot, 'packages/db/drizzle/rollback/0044_p2_db_security_views.down.sql'),
        'utf8',
      );
      const upSql = fs.readFileSync(
        path.join(repoRoot, 'packages/db/drizzle/0044_p2_db_security_views.sql'),
        'utf8',
      );
      const has0045Res = await adminClient.query(
        `SELECT checksum FROM "__shd_migrations" WHERE "name" = '0045_p2_db_hotfixes.sql'`,
      );
      const has0045 = (has0045Res.rowCount ?? 0) > 0;
      const down0045Sql = has0045
        ? fs.readFileSync(path.join(repoRoot, 'packages/db/drizzle/rollback/0045_p2_db_hotfixes.down.sql'), 'utf8')
        : null;
      const up0045Sql = has0045
        ? fs.readFileSync(path.join(repoRoot, 'packages/db/drizzle/0045_p2_db_hotfixes.sql'), 'utf8')
        : null;
      const has0046Res = await adminClient.query(
        `SELECT checksum FROM "__shd_migrations" WHERE "name" = '0046_li_qa_01_analytics_integrity.sql'`,
      );
      const has0046 = (has0046Res.rowCount ?? 0) > 0;
      const down0046Sql = has0046
        ? fs.readFileSync(path.join(repoRoot, 'packages/db/drizzle/rollback/0046_li_qa_01_analytics_integrity.down.sql'), 'utf8')
        : null;
      const up0046Sql = has0046
        ? fs.readFileSync(path.join(repoRoot, 'packages/db/drizzle/0046_li_qa_01_analytics_integrity.sql'), 'utf8')
        : null;

      await adminClient.query('BEGIN');
      try {
        if (down0046Sql) {
          await adminClient.query(down0046Sql);
        }
        if (down0045Sql) {
          await adminClient.query(down0045Sql);
        }
        await adminClient.query(downSql);
        const afterDownRes = await adminClient.query(
          `SELECT COUNT(*)::int AS cnt FROM information_schema.views WHERE table_schema = 'public' AND table_name = ANY($1::text[])`,
          [P2_VIEWS],
        );
        if (afterDownRes.rows[0].cnt !== 0) {
          throw new Error(`Rollback failed: ${afterDownRes.rows[0].cnt} P2 views still remain.`);
        }
        console.log('✓ Rollback verified: 0/6 P2 views remain.');

        for (const stmt of upSql.split('--> statement-breakpoint').map((s) => s.trim()).filter(Boolean)) {
          await adminClient.query(stmt);
        }
        const afterUpRes = await adminClient.query(
          `SELECT COUNT(*)::int AS cnt FROM information_schema.views WHERE table_schema = 'public' AND table_name = ANY($1::text[])`,
          [P2_VIEWS],
        );
        if (afterUpRes.rows[0].cnt !== 6) {
          throw new Error(`Re-apply failed: expected 6 P2 views, found ${afterUpRes.rows[0].cnt}`);
        }
        console.log('✓ Re-apply verified: 6/6 P2 views restored cleanly.');

        if (up0045Sql) {
          for (const stmt of up0045Sql.split('--> statement-breakpoint').map((s) => s.trim()).filter(Boolean)) {
            await adminClient.query(stmt);
          }
          const checksum0045 = crypto.createHash('sha256').update(up0045Sql, 'utf8').digest('hex');
          await adminClient.query(
            `INSERT INTO "__shd_migrations" ("name", "checksum", "execution_ms") VALUES ('0045_p2_db_hotfixes.sql', $1, 0) ON CONFLICT ("name") DO UPDATE SET "checksum" = EXCLUDED."checksum"`,
            [checksum0045],
          );
          console.log('✓ Re-applied 0045_p2_db_hotfixes.sql cleanly after 0044 round-trip.');
        }
        if (up0046Sql) {
          for (const stmt of up0046Sql.split('--> statement-breakpoint').map((s) => s.trim()).filter(Boolean)) {
            await adminClient.query(stmt);
          }
          const checksum0046 = crypto.createHash('sha256').update(up0046Sql, 'utf8').digest('hex');
          await adminClient.query(
            `INSERT INTO "__shd_migrations" ("name", "checksum", "execution_ms") VALUES ('0046_li_qa_01_analytics_integrity.sql', $1, 0) ON CONFLICT ("name") DO UPDATE SET "checksum" = EXCLUDED."checksum"`,
            [checksum0046],
          );
          console.log('✓ Re-applied 0046_li_qa_01_analytics_integrity.sql cleanly after 0045 round-trip.');
        }
        await adminClient.query('COMMIT');
      } catch (err) {
        await adminClient.query('ROLLBACK').catch(() => undefined);
        throw err;
      }
      await runPermissionChecks(adminClient, roleAdminClient, parsedTestUrl, testUrlSsl);
    }

    console.log('✅ verify-p2-db-views PASSED!');
  } finally {
    if (ownsRoleClient) {
      await roleAdminClient.end().catch(() => undefined);
    }
    await adminClient.end().catch(() => undefined);
  }
}

main().catch((err) => {
  console.error('❌ verify-p2-db-views failed:', err instanceof Error ? err.message : err);
  process.exit(1);
});
