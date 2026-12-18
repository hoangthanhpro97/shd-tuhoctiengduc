#!/usr/bin/env node
/**
 * WP-WEB-01 End-to-End Verification Script (Isolated Docker `shd_test` ONLY)
 * Kiểm định toàn trình dưới role `shd_app LOGIN` (0 lỗi `42501`):
 *   - 2 học viên độc lập A & B: cô lập tuyệt đối & chống IDOR (A không đọc/sửa được dữ liệu của B)
 *   - Tính đúng Streak (Asia/Ho_Chi_Minh), tách `Full Test` vs `Luyện kỹ năng`, chỉ đúng kỹ năng/Teil yếu nhất & lọc `data_origin` theo `SHD_RUNTIME_STAGE='test'`
 *   - Cập nhật `learning_goals` & Gift Code redemption lịch sử thật + rút Consent Opt-out (Luật 91/2025/QH15)
 *   - Playwright kiểm tra giao diện thật `/hoc-tap` & `/tai-khoan` ở `390x844` (Mobile) & `1366x768` (Desktop) với `0px` tràn ngang.
 */
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createHmac } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import pg from 'pg';
import { chromium } from 'playwright';

function loadEnvMap(rootDir) {
  const map = { ...process.env };
  const envPath = path.join(rootDir, '.env');
  if (fs.existsSync(envPath)) {
    for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/u)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const eq = trimmed.indexOf('=');
      if (eq === -1) continue;
      const key = trimmed.slice(0, eq).trim();
      const val = trimmed.slice(eq + 1).trim().replace(/^(['"])(.*)\1$/u, '$2');
      if (!map[key]) map[key] = val;
    }
  }
  return map;
}

async function waitForHttpReady(url, timeoutMs = 20000) {
  const started = Date.now();
  let lastStatus = 'unreachable';
  while (Date.now() - started < timeoutMs) {
    try {
      const res = await fetch(url, { redirect: 'manual' });
      lastStatus = `HTTP ${res.status}`;
      if (res.status < 500) return;
    } catch (err) {
      lastStatus = err instanceof Error ? err.message : String(err);
    }
    await new Promise((r) => setTimeout(r, 400));
  }
  throw new Error(`Web HTTP server did not become ready within ${timeoutMs}ms (last: ${lastStatus})`);
}

function makeFakePhoneEnvelope(phone) {
  const digits = phone.replace(/\D/g, '');
  const masked = `${digits.slice(0, 3)}****${digits.slice(-3)}`;
  return JSON.stringify({
    v: 1,
    alg: 'test-e2e',
    masked,
    ciphertext: Buffer.from(phone).toString('base64'),
  });
}

function extractCookieValue(setCookieHeaders, cookieName) {
  for (const header of setCookieHeaders) {
    const firstPart = header.split(';')[0] ?? '';
    const eq = firstPart.indexOf('=');
    if (eq === -1) continue;
    const name = firstPart.slice(0, eq).trim();
    if (name === cookieName) {
      return firstPart.slice(eq + 1).trim();
    }
  }
  return null;
}

function buildLocalPgUri(user, password, host, port) {
  const url = new URL('postgresql://127.0.0.1:5432/shd_test');
  url.username = user;
  url.password = password;
  url.hostname = host;
  url.port = String(port);
  url.search = '?sslmode=disable';
  return url.toString();
}

async function main() {
  const rootDir = process.cwd();
  const env = loadEnvMap(rootDir);

  const migPw = env.SHD_MIGRATOR_PASSWORD;
  const appPw = env.SHD_APP_PASSWORD;
  assert.ok(migPw && appPw, 'Thiếu mật khẩu SHD_MIGRATOR_PASSWORD / SHD_APP_PASSWORD trong .env');

  const pgHost = env.POSTGRES_HOST && env.POSTGRES_HOST !== 'postgres' ? env.POSTGRES_HOST : '127.0.0.1';
  const pgPort = env.POSTGRES_PORT || '5432';

  const migratorUrl = buildLocalPgUri('shd_migrator', migPw, pgHost, pgPort);
  const appUrl = buildLocalPgUri('shd_app', appPw, pgHost, pgPort);

  const migPool = new pg.Pool({ connectionString: migratorUrl });
  const appPool = new pg.Pool({ connectionString: appUrl });

  const visitorPepper = 'e2e-wp-web-01-visitor-pepper-32chars!!';
  const phonePepper = 'e2e-wp-web-01-phone-pepper-32chars!!';
  const piiKey = 'e2e-wp-web-01-pii-encryption-key-32!!';
  const webPort = 3199;
  const webBaseUrl = `http://127.0.0.1:${webPort}`;
  let webProc = null;
  let browser = null;

  const createdVisitorIds = [];
  const createdLearnerIds = [];
  const createdAttemptIds = [];
  let createdGiftCode = null;
  const testPrefix = `wpweb01_${Date.now()}`;

  try {
    console.log('1. Kiểm tra kết nối role shd_app & bảo toàn chặn SELECT trực tiếp (INV-34 / INV-40 / INV-01)...');
    const who = await appPool.query('SELECT current_user AS role');
    assert.equal(who.rows[0]?.role, 'shd_app');

    for (const forbiddenTable of ['learners', 'guardians', 'learning_events', 'answer_keys', 'gift_code_redemptions']) {
      await assert.rejects(
        appPool.query(`SELECT 1 FROM ${forbiddenTable} LIMIT 1`),
        /permission denied/i,
        `shd_app KHÔNG được phép SELECT trực tiếp trên [${forbiddenTable}]`,
      );
    }

    console.log('2. Khởi động @shd/web (next start) nối Docker shd_test bằng shd_app LOGIN...');
    const nextCli = path.join(rootDir, 'apps', 'web', 'node_modules', 'next', 'dist', 'bin', 'next');
    assert.ok(fs.existsSync(nextCli), `Không tìm thấy Next.js binary tại ${nextCli}`);

    webProc = spawn(process.execPath, [nextCli, 'start', '-H', '127.0.0.1', '-p', String(webPort)], {
      cwd: path.join(rootDir, 'apps', 'web'),
      env: {
        ...process.env,
        NODE_ENV: 'production',
        DATABASE_URL: appUrl,
        WORKER_DATABASE_URL: appUrl,
        SHD_RUNTIME_STAGE: 'test',
        VISITOR_TOKEN_PEPPER: visitorPepper,
        PHONE_HASH_PEPPER: phonePepper,
        PII_ENCRYPTION_KEY: piiKey,
        OTP_PROVIDER: 'mock',
        ALLOW_DEMO_AUTH: 'true',
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    });

    let serverErrLog = '';
    webProc.stderr.on('data', (chunk) => {
      serverErrLog += chunk.toString();
    });

    await waitForHttpReady(`${webBaseUrl}/api/healthz`);
    console.log('   @shd/web đã sẵn sàng tại', webBaseUrl);

    console.log('3. Khởi tạo 2 học viên độc lập A & B qua HTTP cookie shd_visitor...');
    async function initVisitorSession() {
      const res = await fetch(`${webBaseUrl}/api/v1/account/profile?init=1`, { cache: 'no-store' });
      assert.equal(res.status, 200);
      const setCookies = res.headers.getSetCookie();
      const rawToken = extractCookieValue(setCookies, 'shd_visitor');
      assert.ok(rawToken, 'Phải cấp được HttpOnly cookie shd_visitor');
      const tokenHash = createHmac('sha256', visitorPepper).update(rawToken).digest('hex');
      const vRes = await migPool.query(`SELECT id FROM visitors WHERE visitor_token_hash = $1`, [tokenHash]);
      const visitorId = vRes.rows[0]?.id;
      assert.ok(visitorId, 'Visitor phải tồn tại trong DB sau khi init');
      createdVisitorIds.push(visitorId);
      return { rawToken, cookie: `shd_visitor=${rawToken}`, tokenHash, visitorId };
    }

    const studentA = await initVisitorSession();
    const studentB = await initVisitorSession();

    // Lấy 1 đề B1 published có cả section Lesen và Hoeren
    const examRes = await migPool.query(
      `SELECT e.id AS exam_id, e.slug, e.title, ev.id AS version_id
       FROM exams e
       JOIN levels lv ON lv.id = e.level_id
       JOIN exam_versions ev ON ev.exam_id = e.id AND ev.status = 'published'
       WHERE lv.code = 'B1'
         AND EXISTS (SELECT 1 FROM sections s JOIN skills sk ON sk.id = s.skill_id WHERE s.version_id = ev.id AND lower(sk.code) = 'lesen')
         AND EXISTS (SELECT 1 FROM sections s JOIN skills sk ON sk.id = s.skill_id WHERE s.version_id = ev.id AND lower(sk.code) = 'hoeren')
       ORDER BY e.slug ASC
       LIMIT 1`,
    );
    assert.ok(examRes.rows.length === 1, 'Cần ít nhất 1 đề B1 published có đủ Lesen và Hören trên shd_test');
    const examB1 = examRes.rows[0];

    const secRes = await migPool.query(
      `SELECT s.id, s.title, lower(sk.code) AS skill_code, s.section_order
       FROM sections s
       JOIN skills sk ON sk.id = s.skill_id
       WHERE s.version_id = $1
       ORDER BY s.section_order ASC`,
      [examB1.version_id],
    );
    const lesenSec = secRes.rows.find((r) => r.skill_code === 'lesen');
    const hoerenSec = secRes.rows.find((r) => r.skill_code === 'hoeren');
    assert.ok(lesenSec && hoerenSec);

    // Gán data_origin = 'test' cho visitor A & B giống luồng web runtime
    await appPool.query(
      `SELECT record_visitor_attribution($1, 'test', 'google', 'cpc', 'wpweb01_test', NULL, '/de-thi', NULL, NULL, NULL, $2, 'paid_ads', 'mobile')`,
      [studentA.tokenHash, examB1.slug],
    );
    await appPool.query(
      `SELECT record_visitor_attribution($1, 'test', NULL, NULL, NULL, NULL, '/', NULL, NULL, NULL, NULL, 'direct', 'desktop')`,
      [studentB.tokenHash],
    );

    console.log('4. Nạp dữ liệu học tập thật cho Học viên A (Streak 3 ngày VN, Full Test yếu Hören, Luyện kỹ năng, Lead Gate + Consent)...');
    // Attempt A1: Full Test hôm nay -> Lesen 8/10 (80%), Hören 2/10 (20%)
    const attA1 = (await appPool.query(`SELECT start_attempt($1, $2, 'exam', 'all') AS id`, [studentA.tokenHash, examB1.version_id])).rows[0].id;
    createdAttemptIds.push(attA1);
    await appPool.query(`SELECT submit_attempt($1, $2)`, [attA1, studentA.tokenHash]);
    const resA1 = (
      await migPool.query(
        `INSERT INTO results (attempt_id, total_score, max_possible_score, percentage, passing_percentage_snapshot, cefr_estimate_code, benchmark_status_code)
         VALUES ($1, 10.00, 20.00, 50.00, 60.00, 'A2', 'not_pass') RETURNING id`,
        [attA1],
      )
    ).rows[0].id;
    await migPool.query(
      `INSERT INTO result_section_scores (result_id, section_id, score, max_score, cefr_code)
       VALUES ($1, $2, 8.00, 10.00, 'B1'), ($1, $3, 2.00, 10.00, 'A2')`,
      [resA1, lesenSec.id, hoerenSec.id],
    );
    // Đặt started_at & submitted_at hôm nay theo Asia/Ho_Chi_Minh với 12 phút học
    await migPool.query(
      `UPDATE exam_attempts
       SET started_at = clock_timestamp() - interval '12 minutes',
           submitted_at = clock_timestamp()
       WHERE id = $1`,
      [attA1],
    );

    // Attempt A2: Luyện kỹ năng Lesen hôm qua -> Lesen 9/10 (90%)
    const attA2 = (await appPool.query(`SELECT start_attempt($1, $2, 'practice', 'lesen') AS id`, [studentA.tokenHash, examB1.version_id])).rows[0].id;
    createdAttemptIds.push(attA2);
    await appPool.query(`SELECT submit_attempt($1, $2)`, [attA2, studentA.tokenHash]);
    const resA2 = (
      await migPool.query(
        `INSERT INTO results (attempt_id, total_score, max_possible_score, percentage, passing_percentage_snapshot, cefr_estimate_code, benchmark_status_code)
         VALUES ($1, 9.00, 10.00, 90.00, 60.00, 'B1', 'pass') RETURNING id`,
        [attA2],
      )
    ).rows[0].id;
    await migPool.query(
      `INSERT INTO result_section_scores (result_id, section_id, score, max_score, cefr_code)
       VALUES ($1, $2, 9.00, 10.00, 'B1')`,
      [resA2, lesenSec.id],
    );
    await migPool.query(
      `UPDATE exam_attempts
       SET started_at = clock_timestamp() - interval '1 day 15 minutes',
           submitted_at = clock_timestamp() - interval '1 day'
       WHERE id = $1`,
      [attA2],
    );

    // Attempt A3: Đang làm dở hôm nay
    const attA3 = (await appPool.query(`SELECT start_attempt($1, $2, 'exam', 'all') AS id`, [studentA.tokenHash, examB1.version_id])).rows[0].id;
    createdAttemptIds.push(attA3);

    // Learning event Diktat của A vào 2 ngày trước -> tạo Streak liên tiếp 3 ngày (Hôm nay, Hôm qua, Hôm kia)
    await appPool.query(
      `INSERT INTO learning_events (attempt_id, visitor_id, event_name, event_payload, event_id, created_at)
       VALUES (NULL, $1, 'diktat_completed', $2::jsonb, $3, clock_timestamp() - interval '2 days')`,
      [
        studentA.visitorId,
        JSON.stringify({ data_origin: 'test', module: 'diktat', slug: 'diktat-a2-am-arbeitsplatz', durationSec: 360 }),
        `${testPrefix}_diktat_d2`.slice(0, 64),
      ],
    );

    // Chèn 1 event ở môi trường 'production' vào 3 ngày trước cho CHÍNH visitor A để chứng minh bộ lọc SHD_RUNTIME_STAGE='test' cô lập hoàn toàn!
    await appPool.query(
      `INSERT INTO learning_events (attempt_id, visitor_id, event_name, event_payload, event_id, created_at)
       VALUES (NULL, $1, 'lesson_completed', $2::jsonb, $3, clock_timestamp() - interval '3 days')`,
      [
        studentA.visitorId,
        JSON.stringify({ data_origin: 'production', module: 'diktat', slug: 'prod-only-lesson', durationSec: 7000 }),
        `${testPrefix}_prod_isolated`.slice(0, 64),
      ],
    );

    // Đưa Học viên A qua Lead Gate & Consent (`shd_education` + `shd_career`) dưới `shd_app`
    const phoneA = '0911112222';
    const learnerAId = (
      await appPool.query(
        `SELECT create_learner($1, $2, $3, $4, $5, $6, $7) AS id`,
        [
          studentA.tokenHash,
          'Nguyễn Văn Học Viên A',
          phoneA,
          'hocviena_e2e@example.com',
          'university',
          makeFakePhoneEnvelope(phoneA),
          `${testPrefix}_phA`.slice(0, 64),
        ],
      )
    ).rows[0].id;
    createdLearnerIds.push(learnerAId);
    await appPool.query(`SELECT attach_learner_to_attempt($1, $2, $3)`, [studentA.tokenHash, attA1, learnerAId]);
    await appPool.query(`SELECT upsert_learner_lead($1, $2, $3, $4, 2004, NULL, NULL)`, [studentA.tokenHash, attA1, learnerAId, 'Du học nghề Đức']);

    const otpRes = await appPool.query(`SELECT issue_otp($1, $2, $3, 'sms', $4) AS v`, [
      studentA.tokenHash,
      attA1,
      phoneA,
      `${testPrefix}_phA`.slice(0, 64),
    ]);
    const chId = otpRes.rows[0].v.challenge_id;
    await appPool.query(`SELECT verify_otp($1, $2, $3)`, [studentA.tokenHash, chId, otpRes.rows[0].v.otp_code]);
    await appPool.query(`SELECT mark_phone_verified($1, $2, $3, $4)`, [studentA.tokenHash, learnerAId, chId, attA1]);

    const cTexts = await migPool.query(
      `SELECT ct.id, cp.code FROM consent_texts ct JOIN consent_purposes cp ON cp.id = ct.purpose_id WHERE cp.code IN ('shd_education', 'shd_career')`,
    );
    const eduTextId = cTexts.rows.find((r) => r.code === 'shd_education')?.id;
    const careerTextId = cTexts.rows.find((r) => r.code === 'shd_career')?.id;
    assert.ok(eduTextId && careerTextId);
    await appPool.query(`SELECT record_consent($1, $2, $3, 'granted', 'web', NULL)`, [studentA.tokenHash, learnerAId, eduTextId]);
    await appPool.query(`SELECT record_consent($1, $2, $3, 'granted', 'web', NULL)`, [studentA.tokenHash, learnerAId, careerTextId]);

    // Nạp Học viên B độc lập (chỉ có goal B2 / career_18b và 1 attempt riêng)
    const attB1 = (await appPool.query(`SELECT start_attempt($1, $2, 'exam', 'all') AS id`, [studentB.tokenHash, examB1.version_id])).rows[0].id;
    createdAttemptIds.push(attB1);
    const phoneB = '0988887777';
    const learnerBId = (
      await appPool.query(
        `SELECT create_learner($1, $2, $3, $4, $5, $6, $7) AS id`,
        [
          studentB.tokenHash,
          'Trần Thị Học Viên B',
          phoneB,
          'hocvienb_e2e@example.com',
          'worker',
          makeFakePhoneEnvelope(phoneB),
          `${testPrefix}_phB`.slice(0, 64),
        ],
      )
    ).rows[0].id;
    createdLearnerIds.push(learnerBId);
    await appPool.query(`SELECT attach_learner_to_attempt($1, $2, $3)`, [studentB.tokenHash, attB1, learnerBId]);

    // Tạo Gift Code test trên DB để Học viên A kích hoạt
    createdGiftCode = `E2E-WEB01-${String(Date.now()).slice(-6)}`;
    await migPool.query(
      `INSERT INTO gift_codes (code, description, days_granted, max_uses, used_count, is_active, created_by)
       VALUES ($1, 'Gift Code E2E WP-WEB-01', 14, 5, 0, true, 'admin@shd.edu.vn')`,
      [createdGiftCode],
    );

    console.log('5. Kiểm định API HTTP (Learning Hub, Profile Goals, Gift Code, Consents Opt-Out & Chống IDOR)...');
    // 5a. PATCH Profile Goal cho A
    const patchARes = await fetch(`${webBaseUrl}/api/v1/account/profile`, {
      method: 'PATCH',
      headers: { cookie: studentA.cookie, 'content-type': 'application/json' },
      body: JSON.stringify({
        currentLevelCode: 'A2',
        targetLevelCode: 'B1',
        learningGoalCode: 'ausbildung',
        preferredExamStandardCode: 'oesd',
        expectedExamDate: '2027-06-15',
      }),
    });
    assert.equal(patchARes.status, 200);
    const profA = await patchARes.json();
    assert.equal(profA.goal.currentLevelCode, 'A2');
    assert.equal(profA.goal.targetLevelCode, 'B1');
    assert.equal(profA.goal.learningGoalCode, 'ausbildung');
    assert.equal(profA.goal.preferredExamStandardCode, 'oesd');
    assert.equal(profA.goal.expectedExamDate, '2027-06-15');
    // Kiểm tra KHÔNG lộ SĐT hay email thô
    const profAText = JSON.stringify(profA);
    assert.ok(!profAText.includes(phoneA), 'Không được phép lộ SĐT thô');
    assert.ok(!profAText.includes('hocviena_e2e@example.com'), 'Không được phép lộ email thô');
    assert.equal(profA.identity.phoneMasked, '091****222');
    assert.equal(profA.identity.emailMasked, '*******@example.com');
    assert.equal(profA.identity.phoneVerified, true);

    // 5b. Redeem Gift Code bằng cookie A & check lịch sử DB thật
    const redeemRes = await fetch(`${webBaseUrl}/api/v1/account/gift-code`, {
      method: 'POST',
      headers: { cookie: studentA.cookie, 'content-type': 'application/json' },
      body: JSON.stringify({ code: createdGiftCode }),
    });
    assert.equal(redeemRes.status, 200);
    const redeemJson = await redeemRes.json();
    assert.equal(redeemJson.redeemed, true);
    assert.equal(redeemJson.daysGranted, 14);

    const giftHistRes = await fetch(`${webBaseUrl}/api/v1/account/gift-code`, {
      headers: { cookie: studentA.cookie },
    });
    assert.equal(giftHistRes.status, 200);
    const giftHistJson = await giftHistRes.json();
    assert.ok(giftHistJson.items.some((x) => x.giftCode === createdGiftCode && x.status === 'active'));
    assert.equal(giftHistJson.activeGiftPass?.giftCode, createdGiftCode);

    // 5c. Learning Hub cho A: Streak = 3, Kỹ năng yếu = Hoeren, tách Full Test vs Luyện kỹ năng, cô lập data_origin
    const hubARes = await fetch(`${webBaseUrl}/api/v1/account/learning-hub`, {
      headers: { cookie: studentA.cookie },
    });
    assert.equal(hubARes.status, 200);
    const hubA = await hubARes.json();
    assert.equal(hubA.dataOrigin, 'test');
    assert.equal(hubA.streak.currentStreakDays, 3, 'Streak phải đúng 3 ngày VN, không dính event production ngày thứ 4');
    assert.equal(hubA.competency.fullTest.attemptsCount, 1);
    assert.equal(hubA.competency.skillPractice.attemptsCount, 1);
    assert.equal(hubA.competency.all.weakestSkill.skillCode, 'Hoeren');
    assert.ok(hubA.competency.all.weakestSection.sectionTitle === hoerenSec.title);
    assert.ok(hubA.recommendations.length >= 2 && hubA.recommendations.length <= 3);
    assert.ok(hubA.attempts.length === 3);
    const hubAText = JSON.stringify(hubA);
    assert.ok(!hubAText.includes('correctOption') && !hubAText.includes('answerKeys'));

    // 5d. Rút Consent Opt-out (Luật 91/2025/QH15) của Học viên A
    const revokeRes = await fetch(`${webBaseUrl}/api/v1/account/consents`, {
      method: 'POST',
      headers: { cookie: studentA.cookie, 'content-type': 'application/json' },
      body: JSON.stringify({
        action: 'revoke_career_consent',
        reason: 'E2E Opt-out Luat 91/2025/QH15',
      }),
    });
    assert.equal(revokeRes.status, 200);
    const revokeJson = await revokeRes.json();
    assert.equal(revokeJson.revoked, true);
    assert.equal(revokeJson.marketingOptedOut, true);
    const careerConsentA = revokeJson.consents.find((c) => c.purposeCode === 'shd_career');
    assert.equal(careerConsentA.status, 'revoked');

    const dbConsentCheck = await migPool.query(
      `SELECT
         (SELECT action FROM consents WHERE learner_id = $1 ORDER BY recorded_at DESC LIMIT 1) AS latest_action,
         (SELECT marketing_opt_out_at IS NOT NULL FROM leads WHERE learner_id = $1) AS opted_out,
         (SELECT COUNT(*)::int FROM data_requests WHERE learner_id = $1 AND request_type = 'revoke_consent') AS req_cnt,
         (SELECT COUNT(*)::int FROM audit_logs WHERE target_entity_id = $1 AND action = 'LEARNER_REVOKE_CONSENT') AS audit_cnt`,
      [learnerAId],
    );
    assert.equal(dbConsentCheck.rows[0].latest_action, 'revoked');
    assert.equal(dbConsentCheck.rows[0].opted_out, true);
    assert.equal(dbConsentCheck.rows[0].req_cnt, 1);
    assert.equal(dbConsentCheck.rows[0].audit_cnt, 1);

    // 5e. Cô lập 2 học viên B vs A & Chống IDOR tuyệt đối
    await fetch(`${webBaseUrl}/api/v1/account/profile`, {
      method: 'PATCH',
      headers: { cookie: studentB.cookie, 'content-type': 'application/json' },
      body: JSON.stringify({ targetLevelCode: 'B2', learningGoalCode: 'career_18b' }),
    });

    const hubBRes = await fetch(`${webBaseUrl}/api/v1/account/learning-hub`, {
      headers: { cookie: studentB.cookie },
    });
    assert.equal(hubBRes.status, 200);
    const hubB = await hubBRes.json();
    assert.equal(hubB.attempts.length, 1);
    assert.equal(hubB.attempts[0].attemptId, attB1);
    assert.ok(!hubB.attempts.some((x) => x.attemptId === attA1 || x.attemptId === attA2));
    assert.equal(hubB.activeGiftPass, null, 'Học viên B không được thấy Gift Code của A');

    const profBRes = await fetch(`${webBaseUrl}/api/v1/account/profile`, {
      headers: { cookie: studentB.cookie },
    });
    const profB = await profBRes.json();
    assert.equal(profB.goal.targetLevelCode, 'B2');
    assert.equal(profB.giftRedemptions.length, 0);
    assert.equal(profB.marketingOptedOut, false);

    // Tấn công IDOR từ Học viên B nhằm đọc/sửa dữ liệu Học viên A -> phải bị chặn!
    const idor1 = await fetch(`${webBaseUrl}/api/v1/account/learning-hub?learnerId=${learnerAId}`, { headers: { cookie: studentB.cookie } });
    assert.equal(idor1.status, 400);
    const idor2 = await fetch(`${webBaseUrl}/api/v1/account/profile?visitorId=${studentA.visitorId}`, { headers: { cookie: studentB.cookie } });
    assert.equal(idor2.status, 400);
    const idor3 = await fetch(`${webBaseUrl}/api/v1/account/profile`, {
      method: 'PATCH',
      headers: { cookie: studentB.cookie, 'content-type': 'application/json' },
      body: JSON.stringify({ targetLevelCode: 'A1', learnerId: learnerAId }),
    });
    assert.equal(idor3.status, 400);
    const idor4 = await fetch(`${webBaseUrl}/api/v1/attempts/${attA1}/result`, { headers: { cookie: studentB.cookie } });
    assert.equal(idor4.status, 403);

    console.log('6. Kiểm định UI thật & Responsive Playwright (390x844 Mobile & 1366x768 Desktop, 0px tràn ngang)...');
    browser = await chromium.launch({ headless: true });
    for (const vp of [
      { name: 'mobile-390x844', width: 390, height: 844 },
      { name: 'desktop-1366x768', width: 1366, height: 768 },
    ]) {
      const context = await browser.newContext({ viewport: { width: vp.width, height: vp.height } });
      await context.addCookies([
        {
          name: 'shd_visitor',
          value: studentA.rawToken,
          domain: '127.0.0.1',
          path: '/',
          httpOnly: true,
          sameSite: 'Lax',
        },
      ]);
      const page = await context.newPage();

      // Test /hoc-tap
      await page.goto(`${webBaseUrl}/hoc-tap`, { waitUntil: 'networkidle' });
      await page.waitForSelector('h1', { timeout: 10000 });
      const hubBodyText = await page.evaluate(() => document.body.innerText);
      assert.ok(hubBodyText.includes('3 ngày'), `[${vp.name}] /hoc-tap phải hiển thị Streak thật 3 ngày`);
      assert.ok(hubBodyText.includes('Hören'), `[${vp.name}] /hoc-tap phải hiển thị điểm yếu Hören`);
      assert.ok(hubBodyText.includes(createdGiftCode), `[${vp.name}] /hoc-tap phải hiển thị Gift Code đang hiệu lực`);
      assert.ok(!hubBodyText.includes('1.240') && !hubBodyText.includes('còn 23 ngày'), `[${vp.name}] /hoc-tap không được còn số tĩnh giả`);
      const hubOverflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      assert.ok(hubOverflow <= 0, `[${vp.name}] /hoc-tap bị tràn ngang ${hubOverflow}px`);

      // Test /tai-khoan
      await page.goto(`${webBaseUrl}/tai-khoan`, { waitUntil: 'networkidle' });
      await page.waitForSelector('#privacy-center', { timeout: 10000 });
      const accBodyText = await page.evaluate(() => document.body.innerText);
      assert.ok(accBodyText.includes(createdGiftCode), `[${vp.name}] /tai-khoan phải hiển thị lịch sử Gift Code thật`);
      assert.ok(accBodyText.includes('Đã rút lại (Opt-out)'), `[${vp.name}] /tai-khoan phải hiển thị trạng thái đã opt-out consent`);
      assert.ok(accBodyText.includes('091****222'), `[${vp.name}] /tai-khoan phải hiển thị SĐT đã che ẩn`);
      assert.ok(!accBodyText.includes(phoneA), `[${vp.name}] /tai-khoan tuyệt đối không được lộ SĐT thô`);
      const accOverflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      assert.ok(accOverflow <= 0, `[${vp.name}] /tai-khoan bị tràn ngang ${accOverflow}px`);

      await context.close();
      console.log(`   ✓ Responsive ${vp.name}: /hoc-tap (overflow=${hubOverflow}px) & /tai-khoan (overflow=${accOverflow}px) PASS!`);
    }

    assert.ok(!serverErrLog.includes('42501') && !serverErrLog.includes('permission denied'), `Phát hiện lỗi quyền 42501 trong server log:\n${serverErrLog}`);

    console.log('✅ E2E WP-WEB-01 PASSED 100% (shd_app LOGIN, 0 lỗi 42501, cô lập Học viên A/B, chống IDOR, Streak/Competency/Goals/GiftCode/Consent thật & Responsive 0px overflow)!');
  } finally {
    if (browser) {
      await browser.close().catch(() => undefined);
    }
    if (webProc) {
      webProc.kill('SIGTERM');
    }

    // Dọn dẹp toàn bộ bản ghi fixture trên shd_test để DB luôn sạch nguyên vẹn
    try {
      for (const vid of createdVisitorIds) {
        await migPool.query('DELETE FROM gift_code_redemptions WHERE visitor_id = $1', [vid]).catch(() => undefined);
      }
      if (createdGiftCode) {
        await migPool.query('DELETE FROM gift_codes WHERE code = $1', [createdGiftCode]).catch(() => undefined);
      }
      for (const aid of createdAttemptIds) {
        await migPool.query('DELETE FROM result_section_scores WHERE result_id IN (SELECT id FROM results WHERE attempt_id = $1)', [aid]).catch(() => undefined);
        await migPool.query('DELETE FROM result_item_scores WHERE result_id IN (SELECT id FROM results WHERE attempt_id = $1)', [aid]).catch(() => undefined);
        await migPool.query('DELETE FROM results WHERE attempt_id = $1', [aid]).catch(() => undefined);
        await migPool.query('DELETE FROM attempt_entitlements WHERE attempt_id = $1', [aid]).catch(() => undefined);
        await migPool.query('DELETE FROM attempt_answers WHERE attempt_id = $1', [aid]).catch(() => undefined);
        await migPool.query('DELETE FROM attempt_section_timers WHERE attempt_id = $1', [aid]).catch(() => undefined);
      }
      for (const lid of createdLearnerIds) {
        await migPool.query('DELETE FROM audit_logs WHERE target_entity_id = $1', [lid]).catch(() => undefined);
        await migPool.query('DELETE FROM data_requests WHERE learner_id = $1', [lid]).catch(() => undefined);
        await migPool.query('DELETE FROM consents WHERE learner_id = $1', [lid]).catch(() => undefined);
        await migPool.query('DELETE FROM lead_signals WHERE lead_id IN (SELECT id FROM leads WHERE learner_id = $1)', [lid]).catch(() => undefined);
        await migPool.query('DELETE FROM leads WHERE learner_id = $1', [lid]).catch(() => undefined);
        await migPool.query('DELETE FROM otp_challenges WHERE attempt_id = ANY($1::uuid[])', [createdAttemptIds]).catch(() => undefined);
        await migPool.query('DELETE FROM exam_attempts WHERE learner_id = $1', [lid]).catch(() => undefined);
        await migPool.query('DELETE FROM learners WHERE id = $1', [lid]).catch(() => undefined);
      }
      for (const vid of createdVisitorIds) {
        await migPool.query('DELETE FROM learning_events WHERE visitor_id = $1', [vid]).catch(() => undefined);
        await migPool.query('DELETE FROM exam_attempts WHERE visitor_id = $1', [vid]).catch(() => undefined);
        await migPool.query('DELETE FROM visitors WHERE id = $1', [vid]).catch(() => undefined);
      }
    } catch {
      // ignore cleanup errors
    }

    await migPool.end();
    await appPool.end();
  }
}

main().catch((err) => {
  console.error('❌ E2E WP-WEB-01 FAILED:', err);
  process.exit(1);
});
