/**
 * Reusable P2-DB-TEST end-to-end runtime verification against ISOLATED local test DB (`shd_test`).
 *
 * Verifies with REAL PostgreSQL least-privilege LOGIN accounts (NO DB Owner, NO SUPERUSER, NO BYPASSRLS, NO SET LOCAL ROLE shortcut):
 *   1. Real LOGIN identity (`current_user`, `session_user`, `rolsuper=false`, `rolbypassrls=false`) & pg.Pool isolation
 *   2. Student Web (@shd/web `next start`) with `shd_app` + `shd_worker` runtime LOGIN accounts:
 *      visitor creation -> exam start -> GET /attempts (visitors SELECT) -> save answers ->
 *      INSERT learning_events -> submit & grade -> lead-gate -> mock OTP verify -> entitlement unlock -> Playwright smoke
 *   3. Admin Portal (@shd/admin `next start`) with `shd_staff_api` runtime LOGIN account:
 *      real login/logout across 5 roles -> concurrent pool stress -> teacher zero-PII -> auditor 403 writes ->
 *      all 12 UI routes + API endpoints (0 errors 42501) -> /students/[id] via v_staff_learning_event_analytics -> SQL->API->UI parity
 *
 * Strictly refuses to run unless target DB is isolated from `.env` DATABASE_URL.
 *
 * Usage:
 *   node scripts/verify-p2-runtime-flows.mjs
 */
import crypto from 'node:crypto';
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import pg from 'pg';
import { chromium } from 'playwright';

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

function assertIsolatedTarget(targetUrlStr, prodUrlStr) {
  const target = new URL(targetUrlStr);
  if (prodUrlStr) {
    const prod = new URL(prodUrlStr);
    const sameHost = target.hostname.toLowerCase() === prod.hostname.toLowerCase();
    const samePort = (target.port || '5432') === (prod.port || '5432');
    const sameDb = target.pathname.replace(/^\//u, '') === prod.pathname.replace(/^\//u, '');
    if (sameHost && samePort && sameDb) {
      throw new Error(`BLOCKED: Runtime verification target matches active DATABASE_URL (${target.hostname}/${sameDb})!`);
    }
  }
  assert(
    target.hostname === '127.0.0.1' || target.hostname === 'localhost',
    `BLOCKED: Expected local isolated Docker test DB host, got ${target.hostname}`,
  );
  assert(
    target.pathname.replace(/^\//u, '') === 'shd_test',
    `BLOCKED: Expected database shd_test, got ${target.pathname}`,
  );
  return target;
}

async function waitForHttpReady(url, label, timeoutMs = 45000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(url);
      if (res.status < 500) return;
    } catch {
      // server starting
    }
    await new Promise((r) => setTimeout(r, 400));
  }
  throw new Error(`Timed out waiting for ${label} at ${url}`);
}

function stopChildTree(child) {
  if (!child || !child.pid) return;
  try {
    if (process.platform === 'win32') {
      execFileSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
    } else {
      child.kill('SIGTERM');
    }
  } catch {
    // ignore already exited
  }
}

async function provisionRuntimeRole(superClient, roleName, parentRole, dbName, password) {
  await superClient.query(`
    DO $$
    BEGIN
      IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = '${roleName}') THEN
        CREATE ROLE "${roleName}" WITH LOGIN PASSWORD '${password}' NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS INHERIT;
      ELSE
        ALTER ROLE "${roleName}" WITH LOGIN PASSWORD '${password}' NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS INHERIT;
      END IF;
    END $$;
  `);
  await superClient.query(`GRANT "${parentRole}" TO "${roleName}"`);
  await superClient.query(`GRANT CONNECT ON DATABASE "${dbName}" TO "${roleName}"`);
  await superClient.query(`GRANT USAGE ON SCHEMA public TO "${roleName}"`);
}

async function dropRuntimeRole(superClient, roleName, parentRole, dbName) {
  await superClient.query(`REVOKE ALL PRIVILEGES ON SCHEMA public FROM "${roleName}"`).catch(() => undefined);
  await superClient.query(`REVOKE ALL PRIVILEGES ON DATABASE "${dbName}" FROM "${roleName}"`).catch(() => undefined);
  await superClient.query(`REVOKE "${parentRole}" FROM "${roleName}"`).catch(() => undefined);
  await superClient.query(`DROP ROLE IF EXISTS "${roleName}"`).catch(() => undefined);
}

async function verifyPoolIdentity(connectionString, expectedUser) {
  const pool = new pg.Pool({ connectionString, max: 4 });
  try {
    const checks = await Promise.all(
      Array.from({ length: 16 }, () =>
        pool.query(
          `SELECT current_user, session_user, r.rolsuper, r.rolbypassrls, r.rolcreaterole
           FROM pg_roles r WHERE r.rolname = current_user`,
        ),
      ),
    );
    for (const res of checks) {
      const row = res.rows[0];
      assert(row.current_user === expectedUser, `Expected current_user=${expectedUser}, got ${row.current_user}`);
      assert(row.session_user === expectedUser, `Expected session_user=${expectedUser}, got ${row.session_user}`);
      assert(row.rolsuper === false, `Role ${expectedUser} must not be superuser`);
      assert(row.rolbypassrls === false, `Role ${expectedUser} must not have bypassrls`);
      assert(row.rolcreaterole === false, `Role ${expectedUser} must not have createrole`);
    }
    return checks[0].rows[0];
  } finally {
    await pool.end();
  }
}

function buildPgUri(user, password, host, port, db) {
  const url = new URL(`postgresql://${host}:${port}/${db}`);
  url.username = user;
  url.password = password;
  return url.toString();
}

async function main() {
  const env = loadEnvMap();
  const pgHost = env.POSTGRES_HOST || '127.0.0.1';
  const pgPort = Number(env.POSTGRES_PORT || '5432');
  const superUrl = buildPgUri(env.POSTGRES_USER || 'postgres', env.POSTGRES_PASSWORD, pgHost, pgPort, 'shd_test');
  assertIsolatedTarget(superUrl, env.DATABASE_URL);
  assert(env.POSTGRES_PASSWORD, 'POSTGRES_PASSWORD is required in .env for local shd_test runtime test.');

  // Seed 5 staff accounts on isolated shd_test ONLY
  execFileSync(process.execPath, [path.join(repoRoot, 'scripts/seed-staff-users.mjs'), '--reset-passwords'], {
    cwd: repoRoot,
    stdio: 'inherit',
    env: {
      ...process.env,
      NODE_ENV: 'development',
      SHD_RUNTIME_STAGE: 'demo',
      MIGRATOR_DATABASE_URL: superUrl,
      DATABASE_URL: superUrl,
    },
  });

  const superClient = new pg.Client({ connectionString: superUrl });
  await superClient.connect();

  const suffix = crypto.randomBytes(3).toString('hex');
  const staffRuntimeRole = `shd_staff_runtime_test_${suffix}`;
  const appRuntimeRole = `shd_app_runtime_test_${suffix}`;
  const workerRuntimeRole = `shd_worker_runtime_test_${suffix}`;
  const rolePass = crypto.randomBytes(24).toString('hex');

  const staffUrl = buildPgUri(staffRuntimeRole, rolePass, pgHost, pgPort, 'shd_test');
  const appUrl = buildPgUri(appRuntimeRole, rolePass, pgHost, pgPort, 'shd_test');
  const workerUrl = buildPgUri(workerRuntimeRole, rolePass, pgHost, pgPort, 'shd_test');

  const testAdminSecret = crypto.randomBytes(32).toString('hex');
  const testPiiKey = crypto.randomBytes(32).toString('hex');
  const testPepper = crypto.randomBytes(32).toString('hex');

  let webServer = null;
  let adminServer = null;
  let browser = null;

  try {
    await provisionRuntimeRole(superClient, staffRuntimeRole, 'shd_staff_api', 'shd_test', rolePass);
    await provisionRuntimeRole(superClient, appRuntimeRole, 'shd_app', 'shd_test', rolePass);
    await provisionRuntimeRole(superClient, workerRuntimeRole, 'shd_worker', 'shd_test', rolePass);

    const staffIdentity = await verifyPoolIdentity(staffUrl, staffRuntimeRole);
    const appIdentity = await verifyPoolIdentity(appUrl, appRuntimeRole);
    const workerIdentity = await verifyPoolIdentity(workerUrl, workerRuntimeRole);
    console.log('✓ Verified real LOGIN identities & 16-query pool isolation:');
    console.log('  - Admin runtime:', JSON.stringify(staffIdentity));
    console.log('  - Web app runtime:', JSON.stringify(appIdentity));
    console.log('  - Grader worker runtime:', JSON.stringify(workerIdentity));

    const webStdoutLines = [];
    const webStderrLines = [];
    const adminStderrLines = [];
    const adminErrors = [];
    const webErrors = [];

    const webNextBin = path.join(repoRoot, 'apps/web/node_modules/next/dist/bin/next');
    const adminNextBin = path.join(repoRoot, 'apps/admin/node_modules/next/dist/bin/next');

    // Start @shd/web on port 3101 using shd_app + shd_worker runtime roles ONLY
    webServer = spawn(process.execPath, [webNextBin, 'start', '-p', '3101'], {
      cwd: path.join(repoRoot, 'apps/web'),
      env: {
        ...process.env,
        NODE_ENV: 'production',
        SHD_RUNTIME_STAGE: 'demo',
        DATABASE_URL: appUrl,
        WORKER_DATABASE_URL: workerUrl,
        MIGRATOR_DATABASE_URL: '',
        TEST_DATABASE_URL: '',
        STAFF_API_DATABASE_URL: '',
        READONLY_DATABASE_URL: '',
        PII_ENCRYPTION_KEY: testPiiKey,
        PHONE_HASH_PEPPER: testPepper,
        OTP_HASH_PEPPER: testPepper,
        VISITOR_TOKEN_PEPPER: testPepper,
        OTP_PROVIDER: 'mock',
        NEXT_PUBLIC_APP_URL: 'http://localhost:3101',
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    webServer.stdout.on('data', (chunk) => {
      for (const line of String(chunk).split(/\r?\n/u)) {
        if (line.trim()) webStdoutLines.push(line.trim());
      }
    });
    webServer.stderr.on('data', (chunk) => {
      const msg = String(chunk).trim();
      if (msg) {
        webStderrLines.push(msg);
        if (msg.includes('42501')) webErrors.push(msg);
      }
    });

    // Start @shd/admin on port 3102 using shd_staff_api runtime role ONLY
    adminServer = spawn(process.execPath, [adminNextBin, 'start', '-p', '3102'], {
      cwd: path.join(repoRoot, 'apps/admin'),
      env: {
        ...process.env,
        NODE_ENV: 'production',
        SHD_RUNTIME_STAGE: 'demo',
        ALLOW_ADMIN_DEMO_LOGIN: 'false',
        SHD_DEMO_MODE: 'false',
        DATABASE_URL: staffUrl,
        MIGRATOR_DATABASE_URL: '',
        TEST_DATABASE_URL: '',
        WORKER_DATABASE_URL: '',
        STAFF_API_DATABASE_URL: '',
        READONLY_DATABASE_URL: '',
        ADMIN_SESSION_SECRET: testAdminSecret,
        PII_ENCRYPTION_KEY: testPiiKey,
        PHONE_HASH_PEPPER: testPepper,
        OTP_HASH_PEPPER: testPepper,
        VISITOR_TOKEN_PEPPER: testPepper,
        NEXT_PUBLIC_STUDENT_WEB_URL: 'http://localhost:3101',
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    adminServer.stderr.on('data', (chunk) => {
      const msg = String(chunk).trim();
      if (msg) {
        adminStderrLines.push(msg);
        if (msg.includes('42501')) adminErrors.push(msg);
      }
    });

    try {
      await Promise.all([
        waitForHttpReady('http://localhost:3101/api/healthz', '@shd/web'),
        waitForHttpReady('http://localhost:3102/api/healthz', '@shd/admin'),
      ]);
    } catch (bootErr) {
      throw new Error(
        `${bootErr.message}\n@shd/web stderr: ${webStderrLines.slice(-5).join(' | ')}\n@shd/admin stderr: ${adminStderrLines.slice(-5).join(' | ')}`,
      );
    }
    console.log('✓ Started @shd/web (:3101) and @shd/admin (:3102) cleanly.');

    // --- PART A: @shd/web Student Flows under shd_app_runtime_test & shd_worker_runtime_test ---
    console.log('\n=== PART A: @shd/web Business Flows (shd_app + shd_worker LOGIN) ===');
    const webExamsRes = await fetch('http://localhost:3101/api/v1/exams');
    assert(webExamsRes.status === 200, `GET /api/v1/exams failed: ${webExamsRes.status}`);
    const webExamsJson = await webExamsRes.json();
    assert(Array.isArray(webExamsJson.items) && webExamsJson.items.length >= 8, `Expected >= 8 exams from /api/v1/exams, got ${webExamsJson.items?.length}`);
    assert(!JSON.stringify(webExamsJson).includes('serverGradingKeys'), 'Answer keys leaked in GET /api/v1/exams!');

    const startRes = await fetch('http://localhost:3101/api/v1/attempts', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ slug: 'b2-osd-mock-01', mode: 'exam', sectionFilter: 'all' }),
    });
    assert(startRes.status === 201, `POST /api/v1/attempts failed: ${startRes.status}`);
    const visitorSetCookie = startRes.headers.get('set-cookie');
    assert(visitorSetCookie, 'Missing shd_visitor cookie on attempt start');
    const visitorCookie = visitorSetCookie.split(';')[0];
    const startPayload = await startRes.json();
    const attemptId = startPayload.attemptId;
    assert(attemptId, 'Missing attemptId');

    const historyRes = await fetch('http://localhost:3101/api/v1/attempts', {
      headers: { cookie: visitorCookie },
    });
    assert(historyRes.status === 200, `GET /api/v1/attempts (visitors JOIN) failed: ${historyRes.status}`);
    const historyJson = await historyRes.json();
    assert(historyJson.items.some((it) => it.attemptId === attemptId), 'Attempt history missing new attempt');

    const stateRes = await fetch(`http://localhost:3101/api/v1/attempts/${attemptId}`, {
      headers: { cookie: visitorCookie },
    });
    assert(stateRes.status === 200, `GET /api/v1/attempts/${attemptId} failed: ${stateRes.status}`);

    const ans1 = await fetch(`http://localhost:3101/api/v1/attempts/${attemptId}/answers`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json', cookie: visitorCookie },
      body: JSON.stringify({ questionId: 'OSD_B2_L_Q01', selectedOption: 'B', revision: 0, timeSpentSeconds: 12 }),
    });
    assert(ans1.status === 200, `Save answer 1 failed: ${ans1.status}`);
    const ans2 = await fetch(`http://localhost:3101/api/v1/attempts/${attemptId}/answers`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json', cookie: visitorCookie },
      body: JSON.stringify({ questionId: 'OSD_B2_L_Q02', selectedOption: 'A', revision: 0, timeSpentSeconds: 9 }),
    });
    assert(ans2.status === 200, `Save answer 2 failed: ${ans2.status}`);

    // Probe real audio tracking & Phase 3 learning_events insert directly under shd_app LOGIN role
    const appClient = new pg.Client({ connectionString: appUrl });
    await appClient.connect();
    try {
      const dbExamCnt = await appClient.query(`SELECT count(*)::int AS cnt FROM exams`);
      assert(dbExamCnt.rows[0]?.cnt === 8, `Expected 8 baseline exams on isolated shd_test, got ${dbExamCnt.rows[0]?.cnt}`);
      const visRow = await appClient.query(`SELECT visitor_id FROM exam_attempts WHERE id = $1`, [attemptId]);
      const visitorId = visRow.rows[0]?.visitor_id;
      // Verify attempt_audio_plays read + Phase 3 learning_events INSERT under shd_app LOGIN role
      // (Note: 0003 start_audio_play() has a pre-existing uncalled NULL play_count bug when no row exists;
      //  @shd/web serves audio via /api/v1/media/stream without invoking start_audio_play.)
      await appClient.query(`SELECT count(*)::int FROM attempt_audio_plays WHERE attempt_id = $1`, [attemptId]);
      await appClient.query(
        `INSERT INTO learning_events (attempt_id, visitor_id, event_name, event_payload)
         VALUES ($1, $2, 'diktat_completed', '{"module":"diktat","skill":"Hoeren","examSlug":"b2-osd-mock-01","durationSec":42}'::jsonb)`,
        [attemptId, visitorId],
      );
    } finally {
      await appClient.end();
    }

    const submitRes = await fetch(`http://localhost:3101/api/v1/attempts/${attemptId}/submit`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie: visitorCookie },
      body: JSON.stringify({ userAnswers: [], timeSpentPerItem: { OSD_B2_L_Q01: 12, OSD_B2_L_Q02: 9 } }),
    });
    assert(submitRes.status === 200, `POST /submit failed: ${submitRes.status}`);

    const leadGateRes = await fetch(`http://localhost:3101/api/v1/attempts/${attemptId}/lead-gate`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie: visitorCookie },
      body: JSON.stringify({
        fullName: 'Nguyen Van Kiem Thu',
        phoneNumber: '0910000001',
        birthYear: 2002,
        ageGroup: 'university',
        learningTarget: 'ausbildung',
        consentShdEducation: true,
        consentShdCareer: true,
      }),
    });
    assert(leadGateRes.status === 201, `POST /lead-gate failed: ${leadGateRes.status}`);
    const leadGateJson = await leadGateRes.json();
    const challengeId = leadGateJson.challengeId;
    assert(challengeId, 'Missing OTP challengeId');

    // Parse mock OTP from @shd/web stdout (mock mode only)
    let otpCode = null;
    for (let attempt = 0; attempt < 20 && !otpCode; attempt++) {
      const otpLine = webStdoutLines.find((l) => l.includes(challengeId) && l.includes('mock OTP issued'));
      if (otpLine) {
        const match = /(\d{6})\s*$/u.exec(otpLine);
        if (match) otpCode = match[1];
      }
      if (!otpCode) await new Promise((r) => setTimeout(r, 100));
    }
    assert(otpCode, 'Could not find mock OTP code in @shd/web stdout');

    // Complete OTP verify with consentShdEducation=true (uses SECURITY DEFINER mark_phone_verified & record_consent)
    const verifyOtpRes = await fetch(`http://localhost:3101/api/v1/attempts/${attemptId}/otp/verify`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie: visitorCookie },
      body: JSON.stringify({
        challengeId,
        code: otpCode,
        consentShdEducation: true,
        consentShdCareer: false,
      }),
    });
    assert(verifyOtpRes.status === 200, `POST /otp/verify failed: ${verifyOtpRes.status} body=${await verifyOtpRes.text()} stderr=${webStderrLines.slice(-5).join(' | ')}`);

    const unlockRes = await fetch(`http://localhost:3101/api/v1/attempts/${attemptId}/unlock`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie: visitorCookie },
      body: JSON.stringify({ challengeId }),
    });
    assert(unlockRes.status === 200, `POST /unlock failed: ${unlockRes.status}`);
    const unlockJson = await unlockRes.json();
    assert(unlockJson.unlocked === true, 'Attempt solution was not unlocked');

    // Complete Attempt #2 end-to-end with consentShdCareer=true under shd_app LOGIN (proves Hotfix 01 HTTP 200)
    const start2Res = await fetch('http://localhost:3101/api/v1/attempts', {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie: visitorCookie },
      body: JSON.stringify({ slug: 'b2-osd-mock-01', mode: 'exam', sectionFilter: 'all' }),
    });
    assert(start2Res.status === 201, `POST /api/v1/attempts (Career Consent flow) failed: ${start2Res.status}`);
    const attempt2Id = (await start2Res.json()).attemptId;
    await fetch(`http://localhost:3101/api/v1/attempts/${attempt2Id}/answers`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json', cookie: visitorCookie },
      body: JSON.stringify({ questionId: 'OSD_B2_L_Q01', selectedOption: 'B', revision: 0, timeSpentSeconds: 10 }),
    });
    const submit2Res = await fetch(`http://localhost:3101/api/v1/attempts/${attempt2Id}/submit`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie: visitorCookie },
      body: JSON.stringify({ userAnswers: [], timeSpentPerItem: { OSD_B2_L_Q01: 10 } }),
    });
    assert(submit2Res.status === 200, `POST /submit (Career Consent flow) failed: ${submit2Res.status}`);

    const lg2Res = await fetch(`http://localhost:3101/api/v1/attempts/${attempt2Id}/lead-gate`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie: visitorCookie },
      body: JSON.stringify({
        fullName: 'Nguyen Thi Career Consent',
        phoneNumber: '0910000002',
        birthYear: 1999,
        ageGroup: 'worker',
        learningTarget: 'ausbildung',
        consentShdEducation: true,
        consentShdCareer: true,
      }),
    });
    assert(lg2Res.status === 201, `POST /lead-gate (Career Consent flow) failed: ${lg2Res.status}`);
    const lg2Json = await lg2Res.json();
    assert(lg2Json.marketingOptInRecorded === true, 'Expected marketingOptInRecorded=true for adult lead-gate');

    let otp2 = null;
    for (let attempt = 0; attempt < 20 && !otp2; attempt++) {
      const otpLine = webStdoutLines.find((l) => l.includes(lg2Json.challengeId) && l.includes('mock OTP issued'));
      if (otpLine) {
        const match = /(\d{6})\s*$/u.exec(otpLine);
        if (match) otp2 = match[1];
      }
      if (!otp2) await new Promise((r) => setTimeout(r, 100));
    }
    assert(otp2, 'Could not find mock OTP code for Career Consent attempt 2');

    const careerOtpRes = await fetch(`http://localhost:3101/api/v1/attempts/${attempt2Id}/otp/verify`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie: visitorCookie },
      body: JSON.stringify({
        challengeId: lg2Json.challengeId,
        code: otp2,
        consentShdEducation: true,
        consentShdCareer: true,
      }),
    });
    assert(
      careerOtpRes.status === 200,
      `POST /otp/verify (consentShdCareer=true) expected 200 after Hotfix 01, got ${careerOtpRes.status}: ${await careerOtpRes.text()}`,
    );
    const unlock2Res = await fetch(`http://localhost:3101/api/v1/attempts/${attempt2Id}/unlock`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie: visitorCookie },
      body: JSON.stringify({ challengeId: lg2Json.challengeId }),
    });
    assert(unlock2Res.status === 200, `POST /unlock (Career Consent flow) failed: ${unlock2Res.status}`);
    console.log('✓ @shd/web full runtime flow + Career Consent (consentShdCareer=true HTTP 200) PASS with 0 errors 42501!');

    // --- PART B: @shd/admin API + Concurrent Pool + All Modules under shd_staff_runtime_test ---
    console.log('\n=== PART B: @shd/admin 5-Role Auth, Concurrency, Modules & SQL->API Parity ===');
    const unauthDash = await fetch('http://localhost:3102/api/v1/dashboard?range=all');
    assert(unauthDash.status === 401, `Expected unauth /api/v1/dashboard=401, got ${unauthDash.status}`);

    const cookiesByRole = {};
    for (const role of ['admin', 'teacher', 'advisor', 'dpo', 'auditor']) {
      const loginRes = await fetch('http://localhost:3102/api/auth/login', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ email: `${role}@shd.edu.vn`, password: 'ShdDemo#2026!' }),
      });
      assert(loginRes.status === 200, `Admin login failed for ${role}: ${loginRes.status}`);
      const sc = loginRes.headers.get('set-cookie');
      assert(sc, `Missing session cookie for ${role}`);
      cookiesByRole[role] = sc.split(';')[0];

      const meRes = await fetch('http://localhost:3102/api/auth/me', { headers: { cookie: cookiesByRole[role] } });
      assert(meRes.status === 200, `GET /api/auth/me failed for ${role}`);
      const meJson = await meRes.json();
      assert(meJson.user.role === role, `Role mismatch for ${role}: ${meJson.user.role}`);
    }
    console.log('✓ Real scrypt login & /api/auth/me verified for all 5 roles.');

    // Concurrent pg.Pool stress across 5 roles (25 requests)
    await Promise.all(
      Array.from({ length: 25 }, (_, i) => {
        const role = ['admin', 'teacher', 'advisor', 'dpo', 'auditor'][i % 5];
        return fetch('http://localhost:3102/api/v1/dashboard?range=all', {
          headers: { cookie: cookiesByRole[role] },
        }).then(async (res) => {
          assert(res.status === 200, `Concurrent dashboard failed for ${role}: ${res.status}`);
          const data = await res.json();
          if (role === 'teacher') {
            assert(data.conversion === null, 'SECURITY VIOLATION: teacher dashboard leaked conversion/lead data!');
          }
        });
      }),
    );
    console.log('✓ 25 concurrent mixed-role pool requests PASS (zero pool leak, teacher conversion===null).');

    // Verify auditor blocked 403 on write operations
    for (const [method, endpoint, body] of [
      ['POST', '/api/v1/catalog/topics', { code: 'p2-probe', name: 'Probe Topic' }],
      ['POST', '/api/v1/lessons/import-static', {}],
      ['PUT', '/api/v1/settings', { key: 'homepage_hero_config', value: {} }],
      ['POST', '/api/v1/staff', { email: 'probe@shd.edu.vn', fullName: 'Probe', role: 'advisor', password: 'TestPassword#2026' }],
    ]) {
      const writeRes = await fetch(`http://localhost:3102${endpoint}`, {
        method,
        headers: { 'content-type': 'application/json', cookie: cookiesByRole.auditor },
        body: JSON.stringify(body),
      });
      assert(writeRes.status === 403, `Expected auditor ${method} ${endpoint} -> 403, got ${writeRes.status}`);
    }
    console.log('✓ Auditor write isolation verified: 403 Forbidden on mutating APIs.');

    // Exercise ALL Admin modules under admin login (least-privilege shd_staff_runtime_test)
    const adminCookie = cookiesByRole.admin;
    const importRes = await fetch('http://localhost:3102/api/v1/lessons/import-static', {
      method: 'POST',
      headers: { cookie: adminCookie },
    });
    assert(importRes.status === 200, `POST /api/v1/lessons/import-static failed: ${importRes.status}`);

    for (const ep of [
      '/api/v1/catalog',
      '/api/v1/exams',
      '/api/v1/exams/drafts',
      '/api/v1/lessons',
      '/api/v1/media',
      '/api/v1/students',
      '/api/v1/leads',
      '/api/v1/settings',
      '/api/v1/staff',
      '/api/v1/gift-codes',
    ]) {
      const r = await fetch(`http://localhost:3102${ep}`, { headers: { cookie: adminCookie } });
      assert(r.status === 200, `GET ${ep} failed under shd_staff_runtime_test: ${r.status}`);
    }

    const studentsRes = await fetch('http://localhost:3102/api/v1/students', { headers: { cookie: adminCookie } });
    const studentsJson = await studentsRes.json();
    assert(studentsJson.items.length >= 1, 'Expected at least 1 synthetic student after Lead Gate flow');
    const learnerId = studentsJson.items[0].id;

    // Crucial test of updated students-service.ts query reading v_staff_learning_event_analytics
    const studentDetailRes = await fetch(`http://localhost:3102/api/v1/students/${learnerId}`, {
      headers: { cookie: adminCookie },
    });
    assert(studentDetailRes.status === 200, `GET /api/v1/students/${learnerId} failed: ${studentDetailRes.status}`);
    const studentDetail = await studentDetailRes.json();
    assert(
      studentDetail.timeline.some((item) => item.eventName === 'diktat_completed'),
      'Student detail timeline missing diktat_completed from v_staff_learning_event_analytics!',
    );
    console.log('✓ All Admin module APIs (including /students/[id] via v_staff_learning_event_analytics) returned 200 OK!');

    // SQL -> API parity using shd_staff_runtime_test directly
    const staffClient = new pg.Client({ connectionString: staffUrl });
    await staffClient.connect();
    let sqlParity;
    try {
      const q = await staffClient.query(`
        SELECT
          (SELECT COUNT(*)::int FROM exam_attempts) AS total_attempts,
          (SELECT COUNT(*)::int FROM results) AS graded_count,
          (SELECT COUNT(*)::int FROM v_staff_learners) AS students_count,
          (SELECT COUNT(*)::int FROM leads) AS leads_count,
          (SELECT COUNT(*)::int FROM learning_lessons WHERE status = 'published') AS published_lessons,
          (SELECT COUNT(*)::int FROM v_staff_visitor_analytics) AS visitors_count,
          (SELECT COUNT(*)::int FROM v_staff_learning_event_analytics) AS events_count,
          (SELECT COUNT(*)::int FROM v_staff_entitlement_summary WHERE full_solution_unlocked = true) AS unlocked_count
      `);
      sqlParity = q.rows[0];
    } finally {
      await staffClient.end();
    }
    const apiDashRes = await fetch('http://localhost:3102/api/v1/dashboard?range=all', { headers: { cookie: adminCookie } });
    const apiDash = await apiDashRes.json();
    assert(apiDash.academic.totalAttempts === sqlParity.total_attempts, `SQL->API mismatch totalAttempts: ${apiDash.academic.totalAttempts} vs ${sqlParity.total_attempts}`);
    assert(apiDash.academic.gradedCount === sqlParity.graded_count, `SQL->API mismatch gradedCount: ${apiDash.academic.gradedCount} vs ${sqlParity.graded_count}`);
    assert(apiDash.conversion.totalLeads === sqlParity.leads_count, `SQL->API mismatch totalLeads: ${apiDash.conversion.totalLeads} vs ${sqlParity.leads_count}`);
    assert(sqlParity.events_count >= 1 && sqlParity.unlocked_count >= 1 && sqlParity.visitors_count >= 1, 'Expected >=1 P2 analytics view rows after Web flow');
    console.log('✓ SQL -> API Parity confirmed on shd_test:', JSON.stringify(sqlParity));

    // --- PART C: Playwright Headless Chromium UI Regression across @shd/web & all Admin Routes + Roles ---
    console.log('\n=== PART C: Playwright Headless Browser UI Regression (@shd/web + @shd/admin) ===');
    browser = await chromium.launch({ headless: true });

    // Web browser smoke
    const webCtx = await browser.newContext();
    const webPage = await webCtx.newPage();
    const webPageErrors = [];
    webPage.on('pageerror', (e) => webPageErrors.push(e.message));
    webPage.on('response', (res) => {
      if (res.status() >= 500) webPageErrors.push(`HTTP ${res.status()} ${res.url()}`);
    });
    for (const webRoute of ['/', '/de-thi', '/hoc-tap']) {
      await webPage.goto(`http://localhost:3101${webRoute}`, { waitUntil: 'networkidle' });
    }
    await webCtx.close();
    assert(webPageErrors.length === 0, `Web Playwright errors: ${webPageErrors.join('; ')}`);
    console.log('✓ @shd/web Playwright UI smoke PASS (/, /de-thi, /hoc-tap).');

    // Admin browser regression across 5 roles & all 12 routes
    const adminRoutes = [
      '/',
      '/catalog',
      '/exams',
      '/exams/reviews',
      '/lessons',
      '/media',
      '/students',
      `/students/${learnerId}`,
      '/leads',
      '/settings',
      '/staff',
      '/gift-codes',
    ];

    const adminCtx = await browser.newContext({ viewport: { width: 1366, height: 768 } });
    const adminPage = await adminCtx.newPage();
    const adminBrowserErrors = [];
    adminPage.on('pageerror', (e) => adminBrowserErrors.push(e.message));
    adminPage.on('response', (res) => {
      if (res.status() >= 500) adminBrowserErrors.push(`HTTP ${res.status()} ${res.url()}`);
    });

    await adminPage.goto('http://localhost:3102/login', { waitUntil: 'networkidle' });
    await adminPage.fill('input[type="email"]', 'admin@shd.edu.vn');
    await adminPage.fill('input[type="password"]', 'ShdDemo#2026!');
    await Promise.all([
      adminPage.waitForURL((u) => new URL(u).pathname === '/', { timeout: 15000 }),
      adminPage.click('button[type="submit"]'),
    ]);

    for (const route of adminRoutes) {
      await adminPage.goto(`http://localhost:3102${route}`, { waitUntil: 'networkidle' });
      const bodyText = await adminPage.locator('body').innerText();
      assert(!bodyText.includes('Application error'), `Application error rendered on ${route}`);
      assert(!bodyText.includes('42501'), `Permission error 42501 leaked to UI on ${route}`);
      if (route === '/') {
        assert(bodyText.includes('Trung tâm điều hành'), 'Missing dashboard heading on /');
        assert(
          bodyText.includes(String(sqlParity.total_attempts)) && bodyText.includes(String(sqlParity.graded_count)),
          `SQL->API->UI parity missing rendered KPI values (${sqlParity.total_attempts}/${sqlParity.graded_count}) on /`,
        );
      }
      if (route === `/students/${learnerId}`) {
        assert(bodyText.includes('Hoàn thành Diktat'), 'Missing learning_event timeline title in /students/[id] UI!');
      }
    }
    await adminCtx.close();
    assert(adminBrowserErrors.length === 0, `Admin Playwright errors: ${adminBrowserErrors.join('; ')}`);
    console.log(`✓ @shd/admin Playwright UI regression PASS across ${adminRoutes.length} routes + SQL->API->UI check!`);

    // Verify 4 other roles render cleanly in browser too
    for (const [role, expectedTitle] of [
      ['teacher', 'Trung tâm học thuật'],
      ['advisor', 'Trung tâm tư vấn'],
      ['dpo', 'Trung tâm giám sát tuân thủ'],
      ['auditor', 'Trung tâm điều hành · Giám sát'],
    ]) {
      const rCtx = await browser.newContext({ viewport: { width: 1366, height: 768 } });
      const rPage = await rCtx.newPage();
      const errs = [];
      rPage.on('pageerror', (e) => errs.push(e.message));
      rPage.on('response', (res) => {
        if (res.status() >= 500) errs.push(`HTTP ${res.status()} ${res.url()}`);
      });
      await rPage.goto('http://localhost:3102/login', { waitUntil: 'networkidle' });
      await rPage.fill('input[type="email"]', `${role}@shd.edu.vn`);
      await rPage.fill('input[type="password"]', 'ShdDemo#2026!');
      await Promise.all([
        rPage.waitForURL((u) => new URL(u).pathname === '/', { timeout: 15000 }),
        rPage.click('button[type="submit"]'),
      ]);
      await rPage.waitForLoadState('networkidle');
      const txt = await rPage.locator('body').innerText();
      assert(txt.includes(expectedTitle), `Expected "${expectedTitle}" for role=${role} UI`);
      if (role === 'teacher') {
        const tabsText = await rPage.locator('nav[aria-label="Phân khu bảng điều khiển"]').innerText();
        assert(!tabsText.includes('Tăng trưởng') && !tabsText.includes('Vận hành'), `Teacher UI unexpectedly rendered restricted tab in [${tabsText}]!`);
        assert(!txt.includes('0910000001') && !txt.includes('091****001'), 'Teacher UI unexpectedly leaked student/lead phone PII!');
      }
      await rCtx.close();
      assert(errs.length === 0, `Playwright errors for role=${role}: ${errs.join('; ')}`);
    }
    console.log('✓ Browser login & dashboard workspace check PASS for teacher, advisor, dpo, auditor!');

    // Verify logout revokes session
    const logoutRes = await fetch('http://localhost:3102/api/auth/logout', {
      method: 'POST',
      headers: { cookie: adminCookie },
    });
    assert(logoutRes.status === 200, `POST /api/auth/logout failed: ${logoutRes.status}`);
    const afterLogoutMe = await fetch('http://localhost:3102/api/auth/me', {
      headers: { cookie: adminCookie },
    });
    assert(afterLogoutMe.status === 401, `Expected /api/auth/me after logout -> 401, got ${afterLogoutMe.status}`);
    console.log('✓ Session logout invalidation verified (HTTP 401 post-logout).');

    assert(webErrors.length === 0, `@shd/web stderr 42501 errors: ${webErrors.join('; ')}`);
    assert(adminErrors.length === 0, `@shd/admin stderr 42501 errors: ${adminErrors.join('; ')}`);
    console.log('\n✅ ALL RUNTIME LEAST-PRIVILEGE FLOWS PASSED (0 errors 42501)!');
  } finally {
    if (browser) await browser.close().catch(() => undefined);
    stopChildTree(webServer);
    stopChildTree(adminServer);
    await dropRuntimeRole(superClient, staffRuntimeRole, 'shd_staff_api', 'shd_test');
    await dropRuntimeRole(superClient, appRuntimeRole, 'shd_app', 'shd_test');
    await dropRuntimeRole(superClient, workerRuntimeRole, 'shd_worker', 'shd_test');
    await superClient.end().catch(() => undefined);
  }
}

main().catch((err) => {
  console.error('❌ verify-p2-runtime-flows failed:', err instanceof Error ? err.message : err);
  process.exit(1);
});
