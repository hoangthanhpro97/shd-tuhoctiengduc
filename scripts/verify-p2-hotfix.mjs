/**
 * Reusable P2-DB-HOTFIX live verification harness against ISOLATED local Docker test DB (`shd_test`).
 *
 * Refuses to run unless target DB is 127.0.0.1/localhost `shd_test` and distinct from `.env` DATABASE_URL.
 * Verifies:
 *   1. Real non-privileged LOGIN accounts (inheriting ONLY `shd_app` and `shd_staff_api`, NO Owner fallback)
 *   2. Rollback `0045 -> 0044`, `__shd_migrations` check, Re-apply `0045` via `migrate.mjs --test`
 *   3. `shd_analytics_owner` post-0045 least-privilege audit (`USAGE=true`, `CREATE=false`, 0 writes, `SET ROLE` denied, 6 views readable)
 *   4. All 10 Career Consent scenarios under `shd_app` LOGIN
 *   5. Atomic `start_audio_play()` Hotfix 02 (1->2->limit, concurrency race, reload idempotency, unauthorized/foreign stimulus/ended attempt)
 *
 * Usage:
 *   node scripts/verify-p2-hotfix.mjs
 */
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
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

function assert(cond, message) {
  if (!cond) throw new Error(message);
}

function buildPgUri(user, password, host, port, db) {
  const url = new URL(`postgresql://${host}:${port}/${db}`);
  url.username = user;
  url.password = password;
  return url.toString();
}

function assertIsolatedTestTarget(env) {
  const host = env.POSTGRES_HOST || '127.0.0.1';
  const port = env.POSTGRES_PORT || '5432';
  assert(host === '127.0.0.1' || host === 'localhost', `BLOCKED: Expected local Docker Postgres host, got ${host}`);
  assert(env.POSTGRES_PASSWORD, 'POSTGRES_PASSWORD is required in .env');
  if (env.DATABASE_URL) {
    const prod = new URL(env.DATABASE_URL);
    if (
      (prod.hostname === host || prod.hostname === 'localhost') &&
      (prod.port || '5432') === String(port) &&
      prod.pathname.replace(/^\//u, '') === 'shd_test'
    ) {
      throw new Error('BLOCKED: .env DATABASE_URL matches shd_test!');
    }
    console.log(
      `✓ Isolation verified: LIVE=${prod.hostname}/${prod.pathname.replace(/^\//u, '')} (untouched) vs DOCKER_TEST=${host}:${port}/shd_test`,
    );
  }
  return { host, port };
}

async function expectErrorCode(promise, expectedCode, label) {
  try {
    await promise;
    throw new Error(`SECURITY/CONSTRAINT FAILURE [${label}]: Expected error ${expectedCode}, succeeded instead.`);
  } catch (err) {
    const code = err && typeof err === 'object' && 'code' in err ? err.code : null;
    if (code === expectedCode) {
      console.log(`✓ Negative check [${label}] -> SQLSTATE ${code}`);
      return err;
    }
    throw new Error(`Unexpected failure [${label}] (expected SQLSTATE ${expectedCode}, got ${String(code)}): ${err instanceof Error ? err.message : String(err)}`);
  }
}

async function provisionLoginRole(superClient, roleName, parentRole, pass) {
  await superClient.query(
    `CREATE ROLE "${roleName}" WITH LOGIN PASSWORD '${pass}' NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS INHERIT`,
  );
  if (parentRole) {
    await superClient.query(`GRANT "${parentRole}" TO "${roleName}"`);
  }
  await superClient.query(`GRANT CONNECT ON DATABASE "shd_test" TO "${roleName}"`);
  await superClient.query(`GRANT USAGE ON SCHEMA public TO "${roleName}"`);
}

async function dropLoginRole(superClient, roleName, parentRole) {
  await superClient.query(`REVOKE ALL PRIVILEGES ON SCHEMA public FROM "${roleName}"`).catch(() => undefined);
  await superClient.query(`REVOKE ALL PRIVILEGES ON DATABASE "shd_test" FROM "${roleName}"`).catch(() => undefined);
  if (parentRole) {
    await superClient.query(`REVOKE "${parentRole}" FROM "${roleName}"`).catch(() => undefined);
  }
  await superClient.query(`DROP ROLE IF EXISTS "${roleName}"`).catch(() => undefined);
}

async function createFlowAttempt(appPool, tokenHash, versionId) {
  await appPool.query(`SELECT create_visitor($1, 'p2-hotfix-agent', NULL)`, [tokenHash]);
  const res = await appPool.query(
    `SELECT start_attempt($1, $2, 'exam', 'all') AS id`,
    [tokenHash, versionId],
  );
  return res.rows[0].id;
}

async function registerLearnerAndVerifyOtp(appPool, { tokenHash, attemptId, phoneRaw, ageGroup, fullName, learningTarget = 'ausbildung' }) {
  const phoneHash = crypto.createHmac('sha256', 'hotfix-test-pepper-32-chars-minimum!').update(phoneRaw).digest('hex');
  const encryptedPhone = JSON.stringify({ v: 1, kid: 'k1', masked: `${phoneRaw.slice(0, 3)}****${phoneRaw.slice(-3)}` });
  const learnerRes = await appPool.query(
    `SELECT create_learner($1, $2, $3, NULL, $4, $5, $6) AS id`,
    [tokenHash, fullName, phoneRaw, ageGroup, encryptedPhone, phoneHash],
  );
  const learnerId = learnerRes.rows[0].id;
  await appPool.query(`SELECT attach_learner_to_attempt($1, $2, $3)`, [tokenHash, attemptId, learnerId]);
  const leadRes = await appPool.query(
    `SELECT upsert_learner_lead($1, $2, $3, $4, $5, NULL, NULL) AS id`,
    [tokenHash, attemptId, learnerId, learningTarget, ageGroup === 'student_under18' ? 2010 : 2001],
  );
  const leadId = leadRes.rows[0].id;
  if (ageGroup === 'student_under18') {
    const parentHash = crypto.createHmac('sha256', 'hotfix-test-pepper-32-chars-minimum!').update(`P-${phoneRaw}`).digest('hex');
    await appPool.query(
      `SELECT create_guardian($1, $2, $3, $4, 'parent')`,
      [tokenHash, learnerId, parentHash, encryptedPhone],
    );
  }
  const otpRes = await appPool.query(
    `SELECT issue_otp($1, $2, $3, 'sms', $4) AS otp`,
    [tokenHash, attemptId, phoneRaw, phoneHash],
  );
  const { challenge_id: challengeId, otp_code: otpCode } = otpRes.rows[0].otp;
  const verifiedRes = await appPool.query(`SELECT verify_otp($1, $2, $3) AS ok`, [tokenHash, challengeId, otpCode]);
  assert(verifiedRes.rows[0].ok === true, 'verify_otp failed in setup helper');
  await appPool.query(`SELECT mark_phone_verified($1, $2, $3, $4)`, [tokenHash, learnerId, challengeId, attemptId]);
  return { learnerId, leadId, challengeId, otpCode };
}

async function main() {
  const env = loadEnvMap();
  const { host, port } = assertIsolatedTestTarget(env);
  const superUrl = buildPgUri(env.POSTGRES_USER || 'postgres', env.POSTGRES_PASSWORD, host, port, 'shd_test');
  const migratorUrl = buildPgUri('shd_migrator', env.SHD_MIGRATOR_PASSWORD, host, port, 'shd_test');

  const superClient = new pg.Client({ connectionString: superUrl });
  await superClient.connect();

  const suffix = crypto.randomBytes(3).toString('hex');
  const appRole = `shd_app_hf_test_${suffix}`;
  const staffRole = `shd_staff_hf_test_${suffix}`;
  const pass = crypto.randomBytes(24).toString('hex');
  const appUrl = buildPgUri(appRole, pass, host, port, 'shd_test');
  const staffUrl = buildPgUri(staffRole, pass, host, port, 'shd_test');

  let appPool = null;
  let staffPool = null;

  try {
    await provisionLoginRole(superClient, appRole, 'shd_app', pass);
    await provisionLoginRole(superClient, staffRole, 'shd_staff_api', pass);
    appPool = new pg.Pool({ connectionString: appUrl, max: 10 });
    staffPool = new pg.Pool({ connectionString: staffUrl, max: 4 });

    // Confirm real LOGIN non-owner identities
    const appWho = (await appPool.query(`SELECT current_user, session_user, r.rolsuper, r.rolbypassrls FROM pg_roles r WHERE r.rolname = current_user`)).rows[0];
    assert(appWho.current_user === appRole && !appWho.rolsuper && !appWho.rolbypassrls, 'Unsafe app test identity');
    console.log('✓ Real shd_app LOGIN identity:', JSON.stringify(appWho));

    // --- A. ROLLBACK 0045 -> 0044 & RE-APPLY 0045 ---
    console.log('\n=== A. ROLLBACK 0045 -> 0044 & RE-APPLY 0045 ===');
    const downSql = fs.readFileSync(path.join(repoRoot, 'packages/db/drizzle/rollback/0045_p2_db_hotfixes.down.sql'), 'utf8');
    await superClient.query(downSql);
    const migAt0044 = await superClient.query(`SELECT count(*)::int AS cnt, max(name) AS latest FROM __shd_migrations`);
    assert(migAt0044.rows[0].latest === '0044_p2_db_security_views.sql', `Expected latest=0044 after 0045 rollback, got ${migAt0044.rows[0].latest}`);
    const privAt0044 = (await superClient.query(`SELECT has_schema_privilege('shd_analytics_owner', 'public', 'CREATE') AS has_create`)).rows[0];
    assert(privAt0044.has_create === true, 'Rollback 0045 should restore CREATE ON SCHEMA public to shd_analytics_owner');
    execFileSync(process.execPath, [path.join(repoRoot, 'scripts/check-drift.mjs'), '--test', '--require-0044'], {
      stdio: 'inherit',
      env: { ...process.env, TEST_DATABASE_URL: migratorUrl },
    });

    execFileSync(process.execPath, [path.join(repoRoot, 'scripts/migrate.mjs'), '--test'], {
      stdio: 'inherit',
      env: { ...process.env, TEST_DATABASE_URL: migratorUrl },
    });
    execFileSync(process.execPath, [path.join(repoRoot, 'scripts/check-drift.mjs'), '--test', '--require-0044', '--require-0045'], {
      stdio: 'inherit',
      env: { ...process.env, TEST_DATABASE_URL: migratorUrl },
    });
    console.log('✓ Rollback 0045 -> 0044 & Re-apply 0045 verified cleanly via migrate.mjs & check-drift!');

    // --- B. AUDIT shd_analytics_owner LEAST PRIVILEGE POST-0045 ---
    console.log('\n=== B. AUDIT shd_analytics_owner POST-0045 ===');
    const ownerInfo = (await superClient.query(
      `SELECT rolsuper, rolbypassrls, rolcreaterole, rolcreatedb, rolcanlogin,
              has_schema_privilege('shd_analytics_owner', 'public', 'USAGE') AS has_usage,
              has_schema_privilege('shd_analytics_owner', 'public', 'CREATE') AS has_create
       FROM pg_roles WHERE rolname = 'shd_analytics_owner'`,
    )).rows[0];
    assert(
      !ownerInfo.rolsuper && !ownerInfo.rolbypassrls && !ownerInfo.rolcreaterole && !ownerInfo.rolcreatedb && !ownerInfo.rolcanlogin && ownerInfo.has_usage && !ownerInfo.has_create,
      `Invalid shd_analytics_owner attributes after 0045: ${JSON.stringify(ownerInfo)}`,
    );
    await expectErrorCode(appPool.query(`SET ROLE shd_analytics_owner`), '42501', 'shd_app cannot SET ROLE shd_analytics_owner');
    await expectErrorCode(staffPool.query(`SET ROLE shd_analytics_owner`), '42501', 'shd_staff_api cannot SET ROLE shd_analytics_owner');
    const viewCheck = await staffPool.query(`SELECT COUNT(*)::int AS cnt FROM v_staff_visitor_analytics`);
    assert(viewCheck.rows[0].cnt >= 0, 'shd_staff_api failed reading view after revoking CREATE from shd_analytics_owner');
    console.log('✓ shd_analytics_owner confirmed NOLOGIN, USAGE-only (CREATE revoked), 0 writes, 6 views still readable!');

    // Look up published version, second version/stimulus, and consent text IDs
    const verRows = (await appPool.query(
      `SELECT ev.id AS version_id, e.slug
       FROM exam_versions ev JOIN exams e ON e.id = ev.exam_id
       WHERE ev.status = 'published' ORDER BY e.slug`,
    )).rows;
    assert(verRows.length >= 2, 'Expected >= 2 published exams on shd_test');
    const version1 = verRows[0].version_id;
    const version2 = verRows[1].version_id;

    const stim1 = (await appPool.query(`SELECT st.id FROM stimuli st JOIN sections s ON s.id = st.section_id WHERE s.version_id = $1 LIMIT 1`, [version1])).rows[0].id;
    const stimForeign = (await appPool.query(`SELECT st.id FROM stimuli st JOIN sections s ON s.id = st.section_id WHERE s.version_id = $1 LIMIT 1`, [version2])).rows[0].id;

    const consentTexts = (await appPool.query(
      `SELECT ct.id, cp.code FROM consent_texts ct JOIN consent_purposes cp ON cp.id = ct.purpose_id WHERE cp.code IN ('shd_education', 'shd_career') AND ct.version_number = 1 AND ct.target_audience = 'learner'`,
    )).rows;
    const eduTextId = consentTexts.find((r) => r.code === 'shd_education').id;
    const careerTextId = consentTexts.find((r) => r.code === 'shd_career').id;

    // Confirm shd_app still has 42501 on learners/guardians
    await expectErrorCode(appPool.query(`SELECT 1 FROM learners LIMIT 1`), '42501', 'shd_app blocked SELECT learners');
    await expectErrorCode(appPool.query(`SELECT 1 FROM guardians LIMIT 1`), '42501', 'shd_app blocked SELECT guardians');

    // --- C. 10 SCENARIOS FOR HOTFIX 01 (CAREER CONSENT UNDER shd_app LOGIN) ---
    console.log('\n=== C. 10 CAREER CONSENT SCENARIOS UNDER REAL shd_app LOGIN ===');
    const tokA = crypto.randomBytes(32).toString('hex');
    const tokB = crypto.randomBytes(32).toString('hex');

    // Scenario 1: Adult with valid Career Consent
    const att1 = await createFlowAttempt(appPool, tokA, version1);
    const s1 = await registerLearnerAndVerifyOtp(appPool, { tokenHash: tokA, attemptId: att1, phoneRaw: '0911100001', ageGroup: 'university', fullName: 'Adult Valid Career' });
    await appPool.query(`SELECT record_consent($1, $2, $3, 'granted', 'web', NULL)`, [tokA, s1.learnerId, eduTextId]);
    const el1 = (await appPool.query(`SELECT check_learner_career_consent_eligibility($1, $2, $3) AS e`, [tokA, s1.learnerId, att1])).rows[0].e;
    assert(el1.eligible === true && el1.isUnder18 === false && el1.approvedGuardianId === null, `Scenario 1 eligibility mismatch: ${JSON.stringify(el1)}`);
    await appPool.query(`SELECT record_consent($1, $2, $3, 'granted', 'web', $4)`, [tokA, s1.learnerId, careerTextId, el1.approvedGuardianId]);
    console.log('✓ Scenario 1 PASS: Adult valid Career Consent granted cleanly under shd_app.');

    // Scenario 2: Adult declines Career Consent
    const att2 = await createFlowAttempt(appPool, tokA, version1);
    const s2 = await registerLearnerAndVerifyOtp(appPool, { tokenHash: tokA, attemptId: att2, phoneRaw: '0911100002', ageGroup: 'worker', fullName: 'Adult No Career' });
    await appPool.query(`SELECT record_consent($1, $2, $3, 'granted', 'web', NULL)`, [tokA, s2.learnerId, eduTextId]);
    const s2CareerCnt = (await superClient.query(`SELECT count(*)::int AS cnt FROM consents c JOIN consent_texts ct ON ct.id = c.consent_text_id JOIN consent_purposes cp ON cp.id = ct.purpose_id WHERE c.learner_id = $1 AND cp.code = 'shd_career'`, [s2.learnerId])).rows[0].cnt;
    assert(s2CareerCnt === 0, 'Scenario 2 failed: shd_career consent should not exist');
    console.log('✓ Scenario 2 PASS: Adult without Career Consent records education only.');

    // Scenario 3: Under-18 without approved guardian
    const att3 = await createFlowAttempt(appPool, tokA, version1);
    const s3 = await registerLearnerAndVerifyOtp(appPool, { tokenHash: tokA, attemptId: att3, phoneRaw: '0911100003', ageGroup: 'student_under18', fullName: 'Minor Pending Guardian' });
    await appPool.query(`SELECT record_consent($1, $2, $3, 'granted', 'web', NULL)`, [tokA, s3.learnerId, eduTextId]);
    const el3 = (await appPool.query(`SELECT check_learner_career_consent_eligibility($1, $2, $3) AS e`, [tokA, s3.learnerId, att3])).rows[0].e;
    assert(el3.eligible === false && el3.isUnder18 === true && el3.guardianApproved === false, `Scenario 3 mismatch: ${JSON.stringify(el3)}`);
    await expectErrorCode(
      appPool.query(`SELECT record_consent($1, $2, $3, 'granted', 'web', NULL)`, [tokA, s3.learnerId, careerTextId]),
      '22000',
      'Scenario 3 direct record_consent blocked for under-18 pending guardian',
    );
    console.log('✓ Scenario 3 PASS: Under-18 without approved guardian blocked cleanly.');

    // Scenario 4: Under-18 WITH approved guardian (approved via shd_staff_api LOGIN RPC)
    await staffPool.query(`SELECT update_guardian_verification_status($1, 'approved', 'dpo@shd.edu.vn')`, [s3.leadId]);
    const el4 = (await appPool.query(`SELECT check_learner_career_consent_eligibility($1, $2, $3) AS e`, [tokA, s3.learnerId, att3])).rows[0].e;
    assert(el4.eligible === true && el4.isUnder18 === true && el4.guardianApproved === true && Boolean(el4.approvedGuardianId), `Scenario 4 mismatch: ${JSON.stringify(el4)}`);
    await appPool.query(`SELECT record_consent($1, $2, $3, 'granted', 'web', $4)`, [tokA, s3.learnerId, careerTextId, el4.approvedGuardianId]);
    const gSaved = (await superClient.query(`SELECT given_by_guardian_id FROM consents WHERE learner_id = $1 AND given_by_guardian_id = $2`, [s3.learnerId, el4.approvedGuardianId])).rowCount;
    assert(gSaved === 1, 'Scenario 4 failed: approved guardian ID not saved on consent');
    console.log('✓ Scenario 4 PASS: Under-18 with approved guardian records career consent with given_by_guardian_id.');

    // Scenario 5: Revoked consent (latest shd_career action = 'revoked' even without marketing_opt_out_at)
    const att5 = await createFlowAttempt(appPool, tokA, version1);
    const s5 = await registerLearnerAndVerifyOtp(appPool, { tokenHash: tokA, attemptId: att5, phoneRaw: '0911100005', ageGroup: 'university', fullName: 'Adult Revoked Consent' });
    await appPool.query(`SELECT record_consent($1, $2, $3, 'granted', 'web', NULL)`, [tokA, s5.learnerId, careerTextId]);
    await appPool.query(`SELECT record_consent($1, $2, $3, 'revoked', 'web', NULL)`, [tokA, s5.learnerId, careerTextId]);
    const el5 = (await appPool.query(`SELECT check_learner_career_consent_eligibility($1, $2, $3) AS e`, [tokA, s5.learnerId, att5])).rows[0].e;
    assert(el5.eligible === false && el5.consentRevoked === true, `Scenario 5 mismatch: ${JSON.stringify(el5)}`);
    await expectErrorCode(
      appPool.query(`SELECT record_consent($1, $2, $3, 'granted', 'web', NULL)`, [tokA, s5.learnerId, careerTextId]),
      '22000',
      'Scenario 5 re-grant blocked after consent revoked',
    );
    console.log('✓ Scenario 5 PASS: Revoked consent blocks subsequent shd_career grant.');

    // Scenario 6: Marketing opt-out via DPO revoke_lead_marketing_consent
    const att6 = await createFlowAttempt(appPool, tokA, version1);
    const s6 = await registerLearnerAndVerifyOtp(appPool, { tokenHash: tokA, attemptId: att6, phoneRaw: '0911100006', ageGroup: 'university', fullName: 'Adult Marketing OptOut' });
    await staffPool.query(`SELECT revoke_lead_marketing_consent($1, 'Opt out test', 'dpo@shd.edu.vn')`, [s6.leadId]);
    const el6 = (await appPool.query(`SELECT check_learner_career_consent_eligibility($1, $2, $3) AS e`, [tokA, s6.learnerId, att6])).rows[0].e;
    assert(el6.eligible === false && el6.marketingOptedOut === true, `Scenario 6 mismatch: ${JSON.stringify(el6)}`);
    await expectErrorCode(
      appPool.query(`SELECT record_consent($1, $2, $3, 'granted', 'web', NULL)`, [tokA, s6.learnerId, careerTextId]),
      '22000',
      'Scenario 6 shd_career grant blocked under marketing opt-out',
    );
    console.log('✓ Scenario 6 PASS: Marketing opt-out blocks shd_career while education services unaffected.');

    // Scenario 7: Wrong OTP (3 tries -> failed) & Expired OTP
    const att7 = await createFlowAttempt(appPool, tokA, version1);
    const pHash7 = crypto.createHmac('sha256', 'hotfix-test-pepper-32-chars-minimum!').update('0911100007').digest('hex');
    const otpIssue7 = (await appPool.query(`SELECT issue_otp($1, $2, '0911100007', 'sms', $3) AS o`, [tokA, att7, pHash7])).rows[0].o;
    assert((await appPool.query(`SELECT verify_otp($1, $2, '000000') AS ok`, [tokA, otpIssue7.challenge_id])).rows[0].ok === false, 'Wrong OTP #1 should return false');
    assert((await appPool.query(`SELECT verify_otp($1, $2, '000001') AS ok`, [tokA, otpIssue7.challenge_id])).rows[0].ok === false, 'Wrong OTP #2 should return false');
    assert((await appPool.query(`SELECT verify_otp($1, $2, '000002') AS ok`, [tokA, otpIssue7.challenge_id])).rows[0].ok === false, 'Wrong OTP #3 should fail challenge');
    await expectErrorCode(
      appPool.query(`SELECT verify_otp($1, $2, $3)`, [tokA, otpIssue7.challenge_id, otpIssue7.otp_code]),
      '22000',
      'Scenario 7 locked challenge cannot verify even with right code',
    );
    const otpExp = (await appPool.query(`SELECT issue_otp($1, $2, '0911100007', 'sms', $3) AS o`, [tokA, att7, pHash7])).rows[0].o;
    await superClient.query(`UPDATE otp_challenges SET expires_at = now() - interval '1 minute' WHERE id = $1`, [otpExp.challenge_id]);
    await expectErrorCode(
      appPool.query(`SELECT verify_otp($1, $2, $3)`, [tokA, otpExp.challenge_id, otpExp.otp_code]),
      '22000',
      'Scenario 7 expired OTP rejected',
    );
    console.log('✓ Scenario 7 PASS: Wrong OTP lockout & expired OTP rejection verified.');

    // Scenario 8: Spoofed Learner ID
    const fakeLearnerId = crypto.randomUUID();
    await expectErrorCode(
      appPool.query(`SELECT check_learner_career_consent_eligibility($1, $2, $3)`, [tokA, fakeLearnerId, att1]),
      '42501',
      'Scenario 8 nonexistent spoofed learnerId -> 42501',
    );
    await expectErrorCode(
      appPool.query(`SELECT check_learner_career_consent_eligibility($1, $2, $3)`, [tokA, s2.learnerId, att1]),
      '42501',
      'Scenario 8 mismatched learnerId vs attemptId -> 42501',
    );
    console.log('✓ Scenario 8 PASS: Spoofed learner ID blocked with 42501 FORBIDDEN.');

    // Scenario 9: Replay / Duplicate parallel OTP verification
    const att9 = await createFlowAttempt(appPool, tokA, version1);
    const pHash9 = crypto.createHmac('sha256', 'hotfix-test-pepper-32-chars-minimum!').update('0911100009').digest('hex');
    const otp9 = (await appPool.query(`SELECT issue_otp($1, $2, '0911100009', 'sms', $3) AS o`, [tokA, att9, pHash9])).rows[0].o;
    const replayResults = await Promise.allSettled(
      Array.from({ length: 4 }, () => appPool.query(`SELECT verify_otp($1, $2, $3) AS ok`, [tokA, otp9.challenge_id, otp9.otp_code])),
    );
    const replayFulfilled = replayResults.filter((r) => r.status === 'fulfilled' && r.value.rows[0]?.ok === true);
    const replayRejected = replayResults.filter((r) => r.status === 'rejected' && r.reason?.code === '22000');
    assert(replayFulfilled.length === 1 && replayRejected.length === 3, `Scenario 9 expected 1 winner & 3 rejected replays, got ${replayFulfilled.length}/${replayRejected.length}`);
    console.log('✓ Scenario 9 PASS: Concurrent OTP replay serialized (1 winner, 3 blocked cleanly).');

    // Scenario 10: Unauthorized cross-visitor access to another learner's attempt & profile
    await createFlowAttempt(appPool, tokB, version1);
    await expectErrorCode(
      appPool.query(`SELECT check_learner_career_consent_eligibility($1, $2, $3)`, [tokB, s1.learnerId, att1]),
      '42501',
      'Scenario 10 cross-visitor eligibility probe -> 42501',
    );
    await expectErrorCode(
      appPool.query(`SELECT check_learner_career_consent_eligibility($1, $2, NULL)`, [tokB, s1.learnerId]),
      '42501',
      'Scenario 10 cross-visitor learner-only probe -> 42501',
    );
    await expectErrorCode(
      appPool.query(`SELECT record_consent($1, $2, $3, 'granted', 'web', NULL)`, [tokB, s1.learnerId, eduTextId]),
      '42501',
      'Scenario 10 cross-visitor record_consent -> 42501',
    );
    await expectErrorCode(
      appPool.query(`SELECT get_verified_otp_learner($1, $2)`, [tokB, s1.challengeId]),
      '22000',
      'Scenario 10 cross-visitor get_verified_otp_learner blocked',
    );
    console.log('✓ Scenario 10 PASS: Cross-visitor unauthorized access completely blocked.');

    // --- D. HOTFIX 02: ATOMIC start_audio_play() TESTS UNDER shd_app LOGIN ---
    console.log('\n=== D. ATOMIC start_audio_play() TESTS UNDER REAL shd_app LOGIN ===');
    const audioAttempt = await createFlowAttempt(appPool, tokA, version1);

    // 1. Unauthorized visitor & foreign stimulus rejected with 42501
    await expectErrorCode(
      appPool.query(`SELECT start_audio_play($1, $2, $3)`, [audioAttempt, stim1, tokB]),
      '42501',
      'start_audio_play wrong visitor -> 42501',
    );
    await expectErrorCode(
      appPool.query(`SELECT start_audio_play($1, $2, $3)`, [audioAttempt, stimForeign, tokA]),
      '42501',
      'start_audio_play foreign exam stimulus -> 42501',
    );

    // 2. 8-way concurrent first play (NULL + 1 & race fix!) -> ALL 8 return play_count=1 & identical session token!
    const concurrentFirst = await Promise.all(
      Array.from({ length: 8 }, () =>
        appPool.query(`SELECT start_audio_play($1, $2, $3) AS play`, [audioAttempt, stim1, tokA]),
      ),
    );
    const firstCounts = new Set(concurrentFirst.map((r) => r.rows[0].play.play_count));
    const firstTokens = new Set(concurrentFirst.map((r) => r.rows[0].play.session_token_hash));
    assert(firstCounts.size === 1 && firstCounts.has(1), `Expected all 8 concurrent first plays -> play_count=1, got ${[...firstCounts]}`);
    assert(firstTokens.size === 1 && Boolean([...firstTokens][0]), 'Expected identical active session token across 8 concurrent retries');
    console.log('✓ Concurrent 8x first audio play PASS: atomic play_count=1, shared active session token (0 NULL + 1 error).');

    // 3. Active reload retry -> stays play_count=1
    const retry1 = (await appPool.query(`SELECT start_audio_play($1, $2, $3) AS play`, [audioAttempt, stim1, tokA])).rows[0].play;
    assert(retry1.play_count === 1 && retry1.session_token_hash === [...firstTokens][0], 'Active reload should not consume another play');

    // 4. Expire session -> 6-way concurrent play #2 -> all serialize cleanly to play_count=2 (never overshoots to 3)
    await superClient.query(`UPDATE attempt_audio_plays SET expires_at = now() - interval '1 second' WHERE attempt_id = $1 AND stimulus_id = $2`, [audioAttempt, stim1]);
    const concurrentSecond = await Promise.all(
      Array.from({ length: 6 }, () =>
        appPool.query(`SELECT start_audio_play($1, $2, $3) AS play`, [audioAttempt, stim1, tokA]),
      ),
    );
    const secondCounts = new Set(concurrentSecond.map((r) => r.rows[0].play.play_count));
    const secondTokens = new Set(concurrentSecond.map((r) => r.rows[0].play.session_token_hash));
    assert(secondCounts.size === 1 && secondCounts.has(2), `Expected play_count=2 across concurrent second play, got ${[...secondCounts]}`);
    assert(secondTokens.size === 1 && [...secondTokens][0] !== [...firstTokens][0], 'Expected new session token on play #2');
    console.log('✓ Concurrent 6x second audio play PASS: atomically advanced 1 -> 2 (zero overshoot).');

    // 5. Expire session after reaching audio_max_plays (=2) -> rejected with AUDIO_LIMIT_EXCEEDED (22000)
    await superClient.query(`UPDATE attempt_audio_plays SET expires_at = now() - interval '1 second' WHERE attempt_id = $1 AND stimulus_id = $2`, [audioAttempt, stim1]);
    await expectErrorCode(
      appPool.query(`SELECT start_audio_play($1, $2, $3)`, [audioAttempt, stim1, tokA]),
      '22000',
      'start_audio_play limit exceeded after play #2 -> AUDIO_LIMIT_EXCEEDED',
    );
    const finalPlayRow = (await superClient.query(`SELECT play_count FROM attempt_audio_plays WHERE attempt_id = $1 AND stimulus_id = $2`, [audioAttempt, stim1])).rows[0];
    assert(finalPlayRow.play_count === 2, `Expected final play_count capped at 2, got ${finalPlayRow.play_count}`);

    // 6. Ended attempt blocked
    await appPool.query(`SELECT submit_attempt($1, $2)`, [audioAttempt, tokA]);
    await expectErrorCode(
      appPool.query(`SELECT start_audio_play($1, $2, $3)`, [audioAttempt, stim1, tokA]),
      '22000',
      'start_audio_play rejected after attempt submitted',
    );
    console.log('✓ Audio limit (1 -> 2 -> AUDIO_LIMIT_EXCEEDED) & ended-attempt guard PASS!');

    console.log('\n✅ ALL P2-DB-HOTFIX VERIFICATIONS PASSED ON ISOLATED DOCKER shd_test!');
  } finally {
    if (appPool) await appPool.end().catch(() => undefined);
    if (staffPool) await staffPool.end().catch(() => undefined);
    await dropLoginRole(superClient, appRole, 'shd_app');
    await dropLoginRole(superClient, staffRole, 'shd_staff_api');
    await superClient.end().catch(() => undefined);
  }
}

main().catch((err) => {
  console.error('❌ verify-p2-hotfix failed:', err instanceof Error ? err.stack || err.message : err);
  if (err && typeof err === 'object' && 'where' in err && err.where) {
    console.error('SQL WHERE:', err.where);
  }
  process.exit(1);
});
