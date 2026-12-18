#!/usr/bin/env node
/**
 * LI-BIZ-01B End-to-End Verification Script (Isolated Docker `shd_test` ONLY)
 * Kiểm định toàn trình dưới role `shd_app LOGIN` + `shd_staff_api LOGIN` (0 lỗi `42501`):
 *   - Traffic Organic (SEO/GEO) + 2 chiến dịch Paid UTM + 4 nhóm `data_origin`
 *   - Sổ chi phí (`marketing_cost_ledger`): INV-34 chặn ghi trực tiếp, `teacher` 403, `auditor` chỉ đọc 403 ghi, `admin` CRUD + Audit Log
 *   - Đối soát SQL -> API -> UI: 3 tầng CPL (Media / Blended / Fully-Loaded), Tách Organic vs Paid, Campaign Scorecard, Content-to-Lead, 4 lớp Richness & PQL 4 nhóm.
 */
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createHmac } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import pg from 'pg';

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

function signAdminSessionCookie(user, secret) {
  const payload = { ...user, exp: Date.now() + 60 * 60 * 1000 };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = createHmac('sha256', secret.trim()).update(encoded).digest('base64url');
  return `shd_admin_session=${encoded}.${sig}`;
}

async function waitForHttpReady(url, timeoutMs = 15000) {
  const started = Date.now();
  let lastStatus = 'unreachable';
  while (Date.now() - started < timeoutMs) {
    try {
      const res = await fetch(url, { redirect: 'manual' });
      lastStatus = `HTTP ${res.status}`;
      if (res.status < 500) return;
      const body = await res.text().catch(() => '');
      lastStatus = `HTTP ${res.status}: ${body.slice(0, 200)}`;
    } catch (err) {
      lastStatus = err instanceof Error ? err.message : String(err);
    }
    await new Promise((r) => setTimeout(r, 400));
  }
  throw new Error(`Admin HTTP server did not become ready within ${timeoutMs}ms (last: ${lastStatus})`);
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

async function main() {
  const rootDir = process.cwd();
  const env = loadEnvMap(rootDir);

  const migPw = env.SHD_MIGRATOR_PASSWORD;
  const appPw = env.SHD_APP_PASSWORD;
  const staffPw = env.SHD_STAFF_API_PASSWORD;
  assert.ok(migPw && appPw && staffPw, 'Thiếu mật khẩu roles shd_migrator/shd_app/shd_staff_api trong .env');

  const pgHost = env.POSTGRES_HOST && env.POSTGRES_HOST !== 'postgres' ? env.POSTGRES_HOST : '127.0.0.1';
  const pgPort = env.POSTGRES_PORT || '5432';
  const buildLocalPgUri = (roleUser, rolePass) => {
    const uri = new URL('postgresql://127.0.0.1:5432/shd_test');
    uri.username = roleUser;
    uri.password = rolePass;
    uri.hostname = pgHost;
    uri.port = String(pgPort);
    uri.search = '?sslmode=disable';
    return uri.toString();
  };

  const migratorUrl = buildLocalPgUri('shd_migrator', migPw);
  const appUrl = buildLocalPgUri('shd_app', appPw);
  const staffUrl = buildLocalPgUri('shd_staff_api', staffPw);

  const migPool = new pg.Pool({ connectionString: migratorUrl });
  const appPool = new pg.Pool({ connectionString: appUrl });
  const staffPool = new pg.Pool({ connectionString: staffUrl });

  const sessionSecret = 'e2e-li-biz-01b-admin-session-secret-32chars!!';
  const adminPort = 3198;
  const adminBaseUrl = `http://127.0.0.1:${adminPort}`;
  let adminProc = null;

  const createdVisitorHashes = [];
  const createdLearnerIds = [];
  const createdAttemptIds = [];
  const createdSessionIds = [];
  const createdCostIds = [];
  const createdAuditIds = [];
  const testPrefix = `li_biz_01b_${Date.now()}`;

  try {
    console.log('1. Kiểm tra kết nối 2 role LOGIN shd_app & shd_staff_api trên Docker shd_test...');
    const appWho = await appPool.query('SELECT current_user AS role');
    const staffWho = await staffPool.query('SELECT current_user AS role');
    assert.equal(appWho.rows[0]?.role, 'shd_app');
    assert.equal(staffWho.rows[0]?.role, 'shd_staff_api');

    // Lấy dữ liệu danh mục đề thi B1 & consent texts hợp lệ
    const examRes = await migPool.query(
      `SELECT e.id AS exam_id, e.slug, ev.id AS version_id
       FROM exams e
       JOIN levels lv ON lv.id = e.level_id
       JOIN exam_versions ev ON ev.exam_id = e.id AND ev.status = 'published'
       WHERE lv.code = 'B1'
       ORDER BY e.slug ASC
       LIMIT 3`,
    );
    assert.ok(examRes.rows.length >= 2, 'Cần ít nhất 2 đề B1 published trên shd_test');
    const exam1 = examRes.rows[0];
    const exam2 = examRes.rows[1];

    const secRes = await migPool.query(
      `SELECT sec.id AS section_id, lower(sk.code) AS skill_code
       FROM sections sec
       JOIN skills sk ON sk.id = sec.skill_id
       WHERE sec.version_id = $1`,
      [exam1.version_id],
    );
    const lesenSec1 = secRes.rows.find((r) => r.skill_code === 'lesen');
    const hoerenSec1 = secRes.rows.find((r) => r.skill_code === 'hoeren');

    const consentRes = await migPool.query(
      `SELECT ct.id, cp.code
       FROM consent_texts ct
       JOIN consent_purposes cp ON cp.id = ct.purpose_id
       WHERE cp.code IN ('shd_education', 'shd_career')`,
    );
    const eduConsentId = consentRes.rows.find((r) => r.code === 'shd_education')?.id;
    const careerConsentId = consentRes.rows.find((r) => r.code === 'shd_career')?.id;
    assert.ok(eduConsentId && careerConsentId, 'Thiếu consent_texts shd_education / shd_career');

    // Helper chạy flow thực dưới shd_app LOGIN -> tạo visitor, attribution, attempt, learner, lead, consent
    async function seedFullUserJourney(cfg) {
      const tokenHash = `${testPrefix}_${cfg.key}_th`.slice(0, 64);
      createdVisitorHashes.push(tokenHash);

      const visRes = await appPool.query(
        `SELECT record_visitor_attribution($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13) AS visitor_id`,
        [
          tokenHash,
          cfg.dataOrigin,
          cfg.firstUtmSource ?? null,
          cfg.firstUtmMedium ?? null,
          cfg.firstUtmCampaign ?? null,
          cfg.firstUtmContent ?? null,
          cfg.firstLandingPage ?? '/',
          cfg.lastUtmSource ?? cfg.firstUtmSource ?? null,
          cfg.lastUtmMedium ?? cfg.firstUtmMedium ?? null,
          cfg.lastUtmCampaign ?? cfg.firstUtmCampaign ?? null,
          cfg.triggerSlug ?? cfg.examVersion.slug,
          cfg.channelGroup,
          cfg.deviceType ?? 'desktop',
        ],
      );
      const visitorId = visRes.rows[0]?.visitor_id;
      assert.ok(visitorId, `shd_app record_visitor_attribution failed for ${cfg.key}`);

      // Ghi learning events có sessionId + đa trang để kiểm định pages_per_session & activation
      const sessId = `${testPrefix}_sess_${cfg.key}`.slice(0, 64);
      for (const [idx, pagePath] of (cfg.pages ?? ['/']).entries()) {
        await appPool.query(
          `INSERT INTO learning_events (attempt_id, visitor_id, event_name, event_payload, event_id)
           VALUES (NULL, $1, $2, $3::jsonb, $4)`,
          [
            visitorId,
            idx === 0 ? 'page_feature_opened' : 'lesson_started',
            JSON.stringify({
              data_origin: cfg.dataOrigin,
              sessionId: sessId,
              module: cfg.module ?? 'online_test',
              ...(cfg.lessonType ? { lessonType: cfg.lessonType } : {}),
              pagePath,
              triggerContentSlug: cfg.triggerSlug ?? cfg.examVersion.slug,
              channelGroup: cfg.channelGroup,
              deviceType: cfg.deviceType ?? 'desktop',
              firstUtmCampaign: cfg.firstUtmCampaign ?? null,
              lastUtmCampaign: cfg.lastUtmCampaign ?? cfg.firstUtmCampaign ?? null,
            }),
            `${testPrefix}_ev_${cfg.key}_${idx}`.slice(0, 64),
          ],
        );
      }

      if (cfg.visitorOnly) return { visitorId, learnerId: null, leadId: null };

      const attRes = await appPool.query(
        `SELECT start_attempt($1, $2, 'exam', 'all') AS attempt_id`,
        [tokenHash, cfg.examVersion.version_id],
      );
      const attemptId = attRes.rows[0]?.attempt_id;
      assert.ok(attemptId, `start_attempt failed for ${cfg.key}`);
      createdAttemptIds.push(attemptId);

      if (cfg.secondAttempt) {
        const att2Res = await appPool.query(
          `SELECT start_attempt($1, $2, 'exam', 'all') AS attempt_id`,
          [tokenHash, cfg.examVersion.version_id],
        );
        const attempt2Id = att2Res.rows[0]?.attempt_id;
        createdAttemptIds.push(attempt2Id);
        if (cfg.dropoffSecondAttempt) {
          await migPool.query(
            `UPDATE exam_attempts SET started_at = clock_timestamp() - interval '36 hours' WHERE id = $1`,
            [attempt2Id],
          );
        } else {
          await appPool.query(`SELECT submit_attempt($1, $2)`, [attempt2Id, tokenHash]);
        }
      }

      if (!cfg.abandonFirst) {
        await appPool.query(`SELECT submit_attempt($1, $2)`, [attemptId, tokenHash]);
      } else {
        await migPool.query(
          `UPDATE exam_attempts SET started_at = clock_timestamp() - interval '36 hours' WHERE id = $1`,
          [attemptId],
        );
      }

      const phone = cfg.phone;
      const lrRes = await appPool.query(
        `SELECT create_learner($1, $2, $3, $4, $5, $6, $7) AS learner_id`,
        [
          tokenHash,
          cfg.fullName,
          phone,
          `${testPrefix}_${cfg.key}@example.invalid`,
          cfg.ageGroup ?? 'university',
          makeFakePhoneEnvelope(phone),
          `${testPrefix}_ph_${cfg.key}`.slice(0, 64),
        ],
      );
      const learnerId = lrRes.rows[0]?.learner_id;
      assert.ok(learnerId);
      createdLearnerIds.push(learnerId);

      await appPool.query(`SELECT attach_learner_to_attempt($1, $2, $3)`, [
        tokenHash,
        attemptId,
        learnerId,
      ]);
      if (createdAttemptIds.length > 0) {
        for (const aid of createdAttemptIds.slice(cfg.secondAttempt ? -2 : -1)) {
          await appPool.query(`SELECT attach_learner_to_attempt($1, $2, $3)`, [
            tokenHash,
            aid,
            learnerId,
          ]);
        }
      }

      // Chấm điểm qua shd_migrator để có kết quả Lesen/Hören chính xác cho PQL engine
      if (cfg.scores) {
        const resInsert = await migPool.query(
          `INSERT INTO results (
             attempt_id, total_score, max_possible_score, percentage,
             passing_percentage_snapshot, cefr_estimate_code, benchmark_status_code, graded_at
           ) VALUES ($1, $2, 100, $2, 60, $3, $4, clock_timestamp())
           RETURNING id`,
          [
            attemptId,
            cfg.scores.total,
            cfg.scores.total >= 60 ? 'B1' : 'A2',
            cfg.scores.total >= 60 ? 'pass' : 'not_pass',
          ],
        );
        const resultId = resInsert.rows[0]?.id;
        if (resultId && lesenSec1 && hoerenSec1) {
          await migPool.query(
            `INSERT INTO result_section_scores (result_id, section_id, score, max_score, cefr_code)
             VALUES ($1, $2, $3, 100, $4), ($1, $5, $6, 100, $7)`,
            [
              resultId,
              lesenSec1.section_id,
              cfg.scores.lesen,
              cfg.scores.lesen >= 60 ? 'B1' : 'A2',
              hoerenSec1.section_id,
              cfg.scores.hoeren,
              cfg.scores.hoeren >= 60 ? 'B1' : 'A2',
            ],
          );
        }
        await migPool.query(`UPDATE exam_attempts SET status = 'graded' WHERE id = $1`, [attemptId]);
      }

      const leadRes = await appPool.query(
        `SELECT upsert_learner_lead($1, $2, $3, $4, $5, $6, $7) AS lead_id`,
        [
          tokenHash,
          attemptId,
          learnerId,
          cfg.learningTarget,
          cfg.birthYear ?? 2003,
          2026,
          cfg.hasRelativesInGermany ?? false,
        ],
      );
      const leadId = leadRes.rows[0]?.lead_id;
      assert.ok(leadId);

      await appPool.query(
        `SELECT record_lead_attribution($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)`,
        [
          tokenHash,
          leadId,
          cfg.dataOrigin,
          cfg.firstUtmSource ?? null,
          cfg.firstUtmMedium ?? null,
          cfg.firstUtmCampaign ?? null,
          cfg.firstUtmContent ?? null,
          cfg.firstLandingPage ?? '/',
          cfg.lastUtmSource ?? cfg.firstUtmSource ?? null,
          cfg.lastUtmMedium ?? cfg.firstUtmMedium ?? null,
          cfg.lastUtmCampaign ?? cfg.firstUtmCampaign ?? null,
          cfg.triggerSlug ?? cfg.examVersion.slug,
          cfg.channelGroup,
          cfg.deviceType ?? 'desktop',
        ],
      );

      if (cfg.examTimeline) {
        await migPool.query(`UPDATE leads SET exam_timeline = $2 WHERE id = $1`, [
          leadId,
          cfg.examTimeline,
        ]);
      }

      if (cfg.verifyConsent !== false) {
        const phoneHash = `${testPrefix}_ph_${cfg.key}`.slice(0, 64);
        // Xác thực SĐT & cấp consent cho luồng E2E dưới shd_app
        const otpIssue = await appPool.query(
          `SELECT issue_otp($1, $2, $3, 'sms', $4) AS otp`,
          [tokenHash, attemptId, phone, phoneHash],
        );
        const challenge = otpIssue.rows[0]?.otp;
        await appPool.query(`SELECT verify_otp($1, $2, $3)`, [
          tokenHash,
          challenge.challenge_id,
          challenge.otp_code,
        ]);
        await appPool.query(`SELECT mark_phone_verified($1, $2, $3, $4)`, [
          tokenHash,
          learnerId,
          challenge.challenge_id,
          attemptId,
        ]);
        await appPool.query(`SELECT record_consent($1, $2, $3, 'granted', 'checkbox', NULL)`, [
          tokenHash,
          learnerId,
          eduConsentId,
        ]);
        await appPool.query(`SELECT record_consent($1, $2, $3, 'granted', 'checkbox', NULL)`, [
          tokenHash,
          learnerId,
          careerConsentId,
        ]);
      }

      return { visitorId, learnerId, leadId };
    }

    console.log('2. Nạp traffic Organic + 2 chiến dịch Paid UTM + 4 data_origin + 4 nhóm PQL qua shd_app...');
    // Tập kiểm định chính: `data_origin = 'test'`
    // (a) Organic GEO -> Diktat / Exam -> B1 >= 65% (Hot PQL Du học nghề)
    await seedFullUserJourney({
      key: 't_org_b1',
      dataOrigin: 'test',
      channelGroup: 'organic_geo',
      deviceType: 'mobile',
      firstUtmSource: 'chatgpt',
      firstUtmMedium: 'geo',
      firstLandingPage: '/diktat/diktat-b1-demo',
      triggerSlug: 'diktat-b1-demo',
      module: 'diktat',
      lessonType: 'diktat',
      pages: ['/', '/diktat/diktat-b1-demo', `/exams/${exam1.slug}`],
      examVersion: exam1,
      secondAttempt: true,
      fullName: 'Nguyen Organic B1',
      phone: '0911000101',
      learningTarget: 'Du hoc nghe Ausbildung B1',
      birthYear: 2004,
      ageGroup: 'university',
      scores: { total: 76, lesen: 78, hoeren: 74 },
    });

    // (b) Organic SEO visitor (2 pages, chưa convert Lead để test tỷ lệ Activation & Conversion)
    await seedFullUserJourney({
      key: 't_org_vis',
      dataOrigin: 'test',
      visitorOnly: true,
      channelGroup: 'organic_seo',
      deviceType: 'desktop',
      firstUtmSource: 'google',
      firstUtmMedium: 'organic',
      firstLandingPage: '/',
      pages: ['/', `/exams/${exam1.slug}`],
      examVersion: exam1,
    });

    // (c) Paid Campaign 1: `camp_fb_ausbildung_t12` -> Hot PQL B1 >= 65%
    await seedFullUserJourney({
      key: 't_paid_fb1',
      dataOrigin: 'test',
      channelGroup: 'paid_ads',
      deviceType: 'mobile',
      firstUtmSource: 'facebook',
      firstUtmMedium: 'cpc',
      firstUtmCampaign: 'camp_fb_ausbildung_t12',
      firstUtmContent: 'video_b1_01',
      firstLandingPage: `/exams/${exam1.slug}`,
      triggerSlug: exam1.slug,
      pages: [`/exams/${exam1.slug}`, '/results/demo'],
      examVersion: exam1,
      secondAttempt: true,
      fullName: 'Tran Paid FB B1',
      phone: '0911000102',
      learningTarget: 'Ausbildung dieu duong B1',
      birthYear: 2003,
      ageGroup: 'university',
      scores: { total: 74, lesen: 76, hoeren: 72 },
    });

    // (d) Paid Campaign 2: `camp_gg_b1_sprint` -> Lệch kỹ năng (Lesen 85% / Hören 40%)
    await seedFullUserJourney({
      key: 't_paid_gg1',
      dataOrigin: 'test',
      channelGroup: 'paid_ads',
      deviceType: 'desktop',
      firstUtmSource: 'google',
      firstUtmMedium: 'cpc',
      firstUtmCampaign: 'camp_gg_b1_sprint',
      firstLandingPage: `/exams/${exam2.slug}`,
      triggerSlug: exam2.slug,
      pages: [`/exams/${exam2.slug}`],
      examVersion: exam2,
      fullName: 'Le Paid Gap',
      phone: '0911000103',
      learningTarget: 'Chung chi B1',
      birthYear: 1998,
      ageGroup: 'worker',
      scores: { total: 62, lesen: 85, hoeren: 40 },
    });

    // (e) Dual-Touch Campaign 1 -> Campaign 2 -> Học cấp tốc sát thi
    await seedFullUserJourney({
      key: 't_paid_urgent',
      dataOrigin: 'test',
      channelGroup: 'paid_ads',
      deviceType: 'tablet',
      firstUtmSource: 'facebook',
      firstUtmMedium: 'cpc',
      firstUtmCampaign: 'camp_fb_ausbildung_t12',
      lastUtmSource: 'google',
      lastUtmMedium: 'cpc',
      lastUtmCampaign: 'camp_gg_b1_sprint',
      triggerSlug: exam2.slug,
      pages: ['/', `/exams/${exam2.slug}`],
      examVersion: exam2,
      secondAttempt: true,
      fullName: 'Pham Urgent Sprint',
      phone: '0911000104',
      learningTarget: 'Lop cap toc thi ngay',
      examTimeline: '1m',
      birthYear: 2001,
      ageGroup: 'university',
      scores: { total: 56, lesen: 58, hoeren: 54 },
    });

    // (f) Rời bỏ / Nản -> Lộ trình có giáo viên (18+ trong campaign 1, dropoff + low score)
    await seedFullUserJourney({
      key: 't_paid_drop',
      dataOrigin: 'test',
      channelGroup: 'paid_ads',
      deviceType: 'mobile',
      firstUtmSource: 'facebook',
      firstUtmMedium: 'cpc',
      firstUtmCampaign: 'camp_fb_ausbildung_t12',
      triggerSlug: exam1.slug,
      pages: [`/exams/${exam1.slug}`],
      examVersion: exam1,
      secondAttempt: true,
      dropoffSecondAttempt: true,
      fullName: 'Hoang Dropoff',
      phone: '0911000105',
      learningTarget: 'Chung chi B1',
      birthYear: 1999,
      ageGroup: 'worker',
      scores: { total: 36, lesen: 38, hoeren: 34 },
    });

    // Cô lập 3 nhóm data_origin còn lại: `production`, `demo`, `legacy_unclassified`
    for (const decoy of [
      { key: 'decoy_prod', origin: 'production', phone: '0911000201', camp: 'prod_only_camp' },
      { key: 'decoy_demo', origin: 'demo', phone: '0911000202', camp: 'demo_only_camp' },
      { key: 'decoy_leg', origin: 'legacy_unclassified', phone: '0911000203', camp: 'legacy_only_camp' },
    ]) {
      await seedFullUserJourney({
        key: decoy.key,
        dataOrigin: decoy.origin,
        channelGroup: 'paid_ads',
        deviceType: 'desktop',
        firstUtmSource: 'google',
        firstUtmMedium: 'cpc',
        firstUtmCampaign: decoy.camp,
        firstLandingPage: `/exams/${exam1.slug}`,
        triggerSlug: exam1.slug,
        pages: ['/'],
        examVersion: exam1,
        fullName: `Decoy ${decoy.origin}`,
        phone: decoy.phone,
        learningTarget: 'Ausbildung',
        birthYear: 2002,
        ageGroup: 'university',
        scores: { total: 78, lesen: 80, hoeren: 76 },
      });
    }

    console.log('3. Kiểm định INV-34 dưới shd_staff_api LOGIN (chặn ghi trực tiếp 42501, cho phép RPC Sổ chi phí)...');
    let directWriteBlockedCode = null;
    try {
      await staffPool.query(
        `INSERT INTO marketing_cost_ledger (
           period_month, period_start, period_end, data_origin, cost_category, channel_group, title, amount_vnd, created_by, updated_by
         ) VALUES ('2026-12', '2026-12-01', '2026-12-31', 'test', 'media_ads', 'paid_ads', 'Direct Cheat', 1000, 'x', 'x')`,
      );
    } catch (err) {
      directWriteBlockedCode = err.code;
    }
    assert.equal(directWriteBlockedCode, '42501', 'INV-34 PHẢI chặn shd_staff_api ghi trực tiếp vào marketing_cost_ledger!');

    // Nạp Sổ chi phí cho `'test'` (16M Ads + 4M Content + 10M Ops = 30M) + cô lập `'production'` & `'demo'`
    const ledgerSeeds = [
      { periodMonth: '2026-12', origin: 'test', cat: 'media_ads', ch: 'paid_ads', camp: 'camp_fb_ausbildung_t12', src: 'facebook', title: 'FB Ads Ausbildung T12', amount: 10_000_000 },
      { periodMonth: '2026-12', origin: 'test', cat: 'media_ads', ch: 'paid_ads', camp: 'camp_gg_b1_sprint', src: 'google', title: 'Google Search B1 Sprint', amount: 6_000_000 },
      { periodMonth: '2026-12', origin: 'test', cat: 'content_seo', ch: 'organic_seo', camp: null, src: null, title: 'Chi phí nội dung Diktat & SEO/GEO', amount: 4_000_000 },
      { periodMonth: '2026-12', origin: 'test', cat: 'infra_ops', ch: 'all_channels', camp: null, src: null, title: 'Hạ tầng Postgres / R2 / Vercel', amount: 2_000_000 },
      { periodMonth: '2026-12', origin: 'test', cat: 'staff_ops', ch: 'all_channels', camp: null, src: null, title: 'Nhân sự vận hành & tư vấn', amount: 8_000_000 },
      // Decoy costs ở production & demo không được trộn vào test!
      { periodMonth: '2026-12', origin: 'production', cat: 'media_ads', ch: 'paid_ads', camp: 'prod_only_camp', src: 'google', title: 'Prod Decoy Cost', amount: 99_000_000 },
      { periodMonth: '2026-12', origin: 'demo', cat: 'media_ads', ch: 'paid_ads', camp: 'demo_only_camp', src: 'facebook', title: 'Demo Decoy Cost', amount: 55_000_000 },
    ];
    for (const c of ledgerSeeds) {
      const ins = await staffPool.query(
        `SELECT * FROM upsert_marketing_cost_entry($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
        [null, c.periodMonth, c.origin, c.cat, c.ch, c.camp, c.src, c.title, c.amount, 'E2E LI-BIZ-01B', 'admin@shd.edu.vn'],
      );
      createdCostIds.push(ins.rows[0].id);
    }

    // Đối soát số liệu SQL ground truth dưới `shd_staff_api` (cô lập `data_origin = 'test'`)
    const sqlVisitorsRes = await staffPool.query(
      `SELECT
         COUNT(*) FILTER (WHERE channel_group <> 'paid_ads')::int AS organic_v,
         COUNT(*) FILTER (WHERE channel_group = 'paid_ads')::int AS paid_v
       FROM v_staff_visitor_analytics
       WHERE data_origin = 'test' AND first_landing_page IS NOT NULL`,
    );
    const sqlLeadsRes = await staffPool.query(
      `SELECT
         COUNT(*) FILTER (WHERE channel_group <> 'paid_ads')::int AS organic_l,
         COUNT(*) FILTER (WHERE channel_group = 'paid_ads')::int AS paid_l
       FROM leads
       WHERE data_origin = 'test'`,
    );
    assert.ok(sqlLeadsRes.rows[0].organic_l >= 1 && sqlLeadsRes.rows[0].paid_l >= 4);

    // Tạo staff sessions thực trong DB cho admin, auditor, teacher để gọi Next Admin Server
    const staffUsersRes = await migPool.query(
      `SELECT id, email, full_name, role, token_version FROM staff_users WHERE email IN ('admin@shd.edu.vn', 'auditor@shd.edu.vn', 'teacher@shd.edu.vn')`,
    );
    const cookiesByRole = {};
    for (const su of staffUsersRes.rows) {
      const sessRes = await migPool.query(
        `INSERT INTO staff_sessions (staff_user_id, token_version, expires_at)
         VALUES ($1, $2, clock_timestamp() + interval '1 hour')
         RETURNING id`,
        [su.id, su.token_version],
      );
      const sessId = sessRes.rows[0].id;
      createdSessionIds.push(sessId);
      cookiesByRole[su.role] = signAdminSessionCookie(
        {
          staffId: su.id,
          sessionId: sessId,
          tokenVersion: su.token_version,
          authMode: 'staff',
          email: su.email,
          name: su.full_name,
          role: su.role,
        },
        sessionSecret,
      );
    }

    console.log('4. Khởi động @shd/admin (next start) nối trực tiếp Docker shd_test bằng role shd_staff_api...');
    const nextCli = path.join(rootDir, 'apps', 'admin', 'node_modules', 'next', 'dist', 'bin', 'next');
    assert.ok(fs.existsSync(nextCli), `Không tìm thấy next binary tại ${nextCli}`);
    adminProc = spawn(process.execPath, [nextCli, 'start', '-H', '127.0.0.1', '-p', String(adminPort)], {
      cwd: path.join(rootDir, 'apps', 'admin'),
      env: {
        ...process.env,
        NODE_ENV: 'production',
        DATABASE_URL: staffUrl,
        ADMIN_SESSION_SECRET: sessionSecret,
        PII_ENCRYPTION_KEY: env.PII_ENCRYPTION_KEY || 'e2e-pii-key-32-chars-minimum-len!!',
        SHD_RUNTIME_STAGE: 'demo',
        SHD_DEMO_MODE: 'true',
        ALLOW_ADMIN_DEMO_LOGIN: 'false',
        NEXT_PUBLIC_STUDENT_WEB_URL: 'https://tuhoctiengduc.shdeducation.vn',
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let serverErrLog = '';
    adminProc.stdout.on('data', (d) => {
      if (d.toString().includes('Ready')) console.log('   Admin HTTP ready:', d.toString().trim());
    });
    adminProc.stderr.on('data', (d) => {
      serverErrLog += d.toString();
    });
    adminProc.on('exit', (code) => {
      if (code && code !== 0 && serverErrLog.trim()) {
        console.error('   Admin server exited early:', code, serverErrLog);
      }
    });

    await waitForHttpReady(`${adminBaseUrl}/api/healthz`);

    console.log('5. Kiểm định HTTP RBAC API Sổ chi phí & Audit Logs + Đối soát SQL -> API -> UI...');
    // 5a. Teacher -> 403 trên GET và POST marketing costs
    const tGet = await fetch(`${adminBaseUrl}/api/v1/marketing/costs`, {
      headers: { cookie: cookiesByRole.teacher },
    });
    assert.equal(tGet.status, 403, 'Teacher phải nhận 403 khi đọc API chi phí');
    const tPost = await fetch(`${adminBaseUrl}/api/v1/marketing/costs`, {
      method: 'POST',
      headers: { cookie: cookiesByRole.teacher, 'content-type': 'application/json' },
      body: JSON.stringify({ periodMonth: '2026-12', dataOrigin: 'test', costCategory: 'media_ads', title: 'Forbidden', amountVnd: 1000 }),
    });
    assert.equal(tPost.status, 403, 'Teacher phải nhận 403 khi tạo chi phí');

    // 5b. Auditor -> 200 GET, 403 khi tạo/sửa/xóa
    const auGet = await fetch(`${adminBaseUrl}/api/v1/marketing/costs?dataOrigin=test`, {
      headers: { cookie: cookiesByRole.auditor },
    });
    assert.equal(auGet.status, 200, 'Auditor được phép đọc Sổ chi phí');
    const auPost = await fetch(`${adminBaseUrl}/api/v1/marketing/costs`, {
      method: 'POST',
      headers: { cookie: cookiesByRole.auditor, 'content-type': 'application/json' },
      body: JSON.stringify({ periodMonth: '2026-12', dataOrigin: 'test', costCategory: 'media_ads', title: 'Audit Blocked', amountVnd: 500000 }),
    });
    assert.equal(auPost.status, 403, 'Auditor PHẢI bị chặn 403 khi ghi Sổ chi phí');

    const firstLedgerId = createdCostIds[0];
    const auPatch = await fetch(`${adminBaseUrl}/api/v1/marketing/costs/${firstLedgerId}`, {
      method: 'PATCH',
      headers: { cookie: cookiesByRole.auditor, 'content-type': 'application/json' },
      body: JSON.stringify({ periodMonth: '2026-12', dataOrigin: 'test', costCategory: 'media_ads', title: 'Audit Patch', amountVnd: 1000 }),
    });
    assert.equal(auPatch.status, 403, 'Auditor PHẢI bị chặn 403 khi sửa Sổ chi phí');

    // 5c. Admin CRUD + Audit Log
    const admCreateRes = await fetch(`${adminBaseUrl}/api/v1/marketing/costs`, {
      method: 'POST',
      headers: { cookie: cookiesByRole.admin, 'content-type': 'application/json' },
      body: JSON.stringify({
        periodMonth: '2026-12',
        dataOrigin: 'test',
        costCategory: 'other_fixed',
        channelGroup: 'all_channels',
        title: 'Khoan chi E2E CRUD Audit',
        amountVnd: 500_000,
      }),
    });
    assert.equal(admCreateRes.status, 201);
    const createdItem = (await admCreateRes.json()).item;
    createdCostIds.push(createdItem.id);

    const admPatchRes = await fetch(`${adminBaseUrl}/api/v1/marketing/costs/${createdItem.id}`, {
      method: 'PATCH',
      headers: { cookie: cookiesByRole.admin, 'content-type': 'application/json' },
      body: JSON.stringify({
        periodMonth: '2026-12',
        dataOrigin: 'test',
        costCategory: 'other_fixed',
        channelGroup: 'all_channels',
        title: 'Khoan chi E2E CRUD Updated',
        amountVnd: 1_000_000,
      }),
    });
    assert.equal(admPatchRes.status, 200);

    const admDelRes = await fetch(`${adminBaseUrl}/api/v1/marketing/costs/${createdItem.id}`, {
      method: 'DELETE',
      headers: { cookie: cookiesByRole.admin },
    });
    assert.equal(admDelRes.status, 200);

    const auditCheck = await staffPool.query(
      `SELECT id, action FROM admin_audit_logs WHERE target_id = $1 ORDER BY created_at ASC`,
      [createdItem.id],
    );
    for (const r of auditCheck.rows) createdAuditIds.push(r.id);
    assert.deepEqual(
      auditCheck.rows.map((r) => r.action),
      ['CREATE_MARKETING_COST', 'UPDATE_MARKETING_COST', 'DELETE_MARKETING_COST'],
      'Sổ chi phí PHẢI ghi đủ Audit Log tạo/sửa/xóa',
    );

    // 5d. Đối soát SQL -> API cho `dataOrigin=test` vs cô lập `dataOrigin=production`
    const dashTestRes = await fetch(`${adminBaseUrl}/api/v1/dashboard?range=all&dataOrigin=test`, {
      headers: { cookie: cookiesByRole.admin },
    });
    assert.equal(dashTestRes.status, 200);
    const dashTest = await dashTestRes.json();

    const dashProdRes = await fetch(`${adminBaseUrl}/api/v1/dashboard?range=all&dataOrigin=production`, {
      headers: { cookie: cookiesByRole.admin },
    });
    assert.equal(dashProdRes.status, 200);
    const dashProd = await dashProdRes.json();

    const attrTest = dashTest.growthAnalytics.attributionAndCost;
    const cplTest = attrTest.cplSummary;

    // Cô lập chi phí tuyệt đối giữa 4 nhóm data_origin
    assert.equal(cplTest.mediaAdsCostVnd, 16_000_000, 'Media Ads test phải bằng đúng 16M (không trộn prod 99M hay demo 55M)');
    assert.equal(cplTest.contentSeoCostVnd, 4_000_000);
    assert.equal(cplTest.totalOpsCostVnd, 10_000_000);
    assert.equal(cplTest.totalCostVnd, 30_000_000);
    assert.equal(dashProd.growthAnalytics.attributionAndCost.cplSummary.mediaAdsCostVnd, 99_000_000);

    // Tách đôi Organic vs Paid + đối soát 3 tầng CPL
    const sqlPaidLeads = sqlLeadsRes.rows[0].paid_l;
    const sqlOrgLeads = sqlLeadsRes.rows[0].organic_l;
    assert.equal(cplTest.paidLeadsCount, sqlPaidLeads);
    assert.equal(cplTest.organicLeadsCount, sqlOrgLeads);
    assert.equal(cplTest.totalLeadsAllCount, sqlPaidLeads + sqlOrgLeads);
    assert.equal(cplTest.mediaCplVnd, Math.round(16_000_000 / sqlPaidLeads));
    assert.equal(cplTest.blendedCplVnd, Math.round(20_000_000 / (sqlPaidLeads + sqlOrgLeads)));
    assert.equal(cplTest.fullyLoadedCplVnd, Math.round(30_000_000 / (sqlPaidLeads + sqlOrgLeads)));

    // Card #6 trên 01. Tổng quan khớp 100% với Growth 3 tầng CPL & Estimated Pipeline
    assert.equal(dashTest.executive.cplAndPipeline.fullyLoadedCplVnd, cplTest.fullyLoadedCplVnd);
    assert.equal(
      dashTest.executive.cplAndPipeline.estimatedPipelineVnd,
      dashTest.growthAnalytics.estimatedPipeline.totalEstimatedPipelineVnd,
    );
    assert.ok(dashTest.growthAnalytics.estimatedPipeline.totalEstimatedPipelineVnd > 0);
    assert.ok(attrTest.sessionDepth.avgPagesPerSession >= 1.5, 'pages_per_session phải tính từ multi-page sessions');

    // Campaign Scorecard đủ cả 2 chiến dịch Paid UTM
    const campFb = attrTest.campaignScorecard.find((c) => c.utmCampaign === 'camp_fb_ausbildung_t12');
    const campGg = attrTest.campaignScorecard.find((c) => c.utmCampaign === 'camp_gg_b1_sprint');
    assert.ok(campFb && campGg, 'Campaign Scorecard phải có đủ 2 chiến dịch Paid UTM');
    assert.equal(campFb.costVnd, 10_000_000);
    assert.equal(campGg.costVnd, 6_000_000);
    assert.ok(campFb.activationRatePct > 0 && campGg.cpqlVnd > 0);

    // PQL 4 nhóm & Richness 4 lớp + Content-to-Lead Leaderboard
    const pqlSegments = dashTest.learnerAnalytics.pqlSummary.segments;
    for (const reqSeg of [
      'b1_ready_ausbildung_18b',
      'skill_gap_intensive',
      'urgent_sprint_prep',
      'dropoff_teacher_guided',
    ]) {
      const seg = pqlSegments.find((s) => s.key === reqSeg);
      assert.ok(seg && seg.count >= 1, `PQL segment [${reqSeg}] phải nhận diện được từ fixture`);
    }
    assert.ok(dashTest.learnerAnalytics.profileRichness.avgRichnessPercent >= 50);
    const lbSlugs = dashTest.contentAnalytics.formatAndLead.contentToLeadLeaderboard.map((r) => r.slug);
    assert.ok(lbSlugs.includes('diktat-b1-demo') || lbSlugs.includes(exam1.slug), 'Content-to-Lead Leaderboard phải có trigger_content_slug');

    // Drill-down API /leads & /students theo PQL segment & campaign
    const leadsPqlRes = await fetch(`${adminBaseUrl}/api/v1/leads?pqlSegment=skill_gap_intensive`, {
      headers: { cookie: cookiesByRole.admin },
    });
    assert.equal(leadsPqlRes.status, 200);
    const leadsPqlData = await leadsPqlRes.json();
    assert.ok(leadsPqlData.items.some((x) => x.studentCode && x.pqlSegment === 'skill_gap_intensive'));

    const studentsPqlRes = await fetch(`${adminBaseUrl}/api/v1/students?pqlSegment=dropoff_teacher_guided`, {
      headers: { cookie: cookiesByRole.teacher },
    });
    assert.equal(studentsPqlRes.status, 200);
    const studentsPqlData = await studentsPqlRes.json();
    assert.ok(studentsPqlData.items.some((x) => x.pqlSegment === 'dropoff_teacher_guided' && x.phoneMasked === null));

    // Teacher API Zero-PII check
    const teacherDashRes = await fetch(`${adminBaseUrl}/api/v1/dashboard?range=all&dataOrigin=test`, {
      headers: { cookie: cookiesByRole.teacher },
    });
    assert.equal(teacherDashRes.status, 200);
    const teacherDash = await teacherDashRes.json();
    assert.equal(teacherDash.growthAnalytics, null);
    assert.equal(teacherDash.executive.cplAndPipeline, null);
    assert.equal(teacherDash.contentAnalytics.formatAndLead.includeLeadAttribution, false);

    // 5e. Kiểm tra SSR HTML thực tế của Admin UI (`01. Tổng quan`, `02. Tăng trưởng`, `03. Học viên`, `06. Học liệu`)
    for (const [tab, expectedSnippets] of [
      ['overview', ['Hiệu quả Chi phí &amp; Pipeline', 'Pipeline Ước tính nội bộ', 'Tài sản Dữ liệu &amp; PQL tự động']],
      ['growth', ['1. Media CPL (Ads / Paid Lead)', '2. Blended CPL (Ads + SEO)', '3. Fully-Loaded CPL (Toàn phần)', 'camp_fb_ausbildung_t12', 'camp_gg_b1_sprint', 'Ước tính nội bộ']],
      ['learners', ['Độ giàu Hồ sơ Dữ liệu 4 Lớp', 'Bộ Chấm điểm PQL Tự động', 'Lệch kỹ năng']],
      ['content', ['KPI động theo Định dạng', 'diktat-b1-demo']],
    ]) {
      const htmlRes = await fetch(`${adminBaseUrl}/?tab=${tab}&dataOrigin=test&range=all`, {
        headers: { cookie: cookiesByRole.admin },
      });
      assert.equal(htmlRes.status, 200, `Render UI tab=${tab} thất bại`);
      const html = await htmlRes.text();
      for (const snip of expectedSnippets) {
        assert.ok(html.includes(snip), `UI tab=${tab} thiếu chuỗi đối soát: ${snip}`);
      }
    }

    if (serverErrLog.trim()) {
      console.log('Admin server stderr notes:', serverErrLog.trim().slice(0, 300));
    }

    console.log('✅ E2E LI-BIZ-01B PASSED 100% (shd_app + shd_staff_api, 0 lỗi 42501, SQL === API === UI, 4 data_origin cô lập, RBAC Sổ chi phí 403 đạt chuẩn)!');
  } finally {
    if (adminProc) {
      adminProc.kill('SIGTERM');
    }
    // Dọn dẹp toàn bộ bản ghi fixture trên shd_test
    try {
      for (const aid of createdAuditIds) {
        await migPool.query('DELETE FROM admin_audit_logs WHERE id = $1', [aid]).catch(() => undefined);
      }
      for (const cid of createdCostIds) {
        await migPool.query('DELETE FROM marketing_cost_ledger WHERE id = $1', [cid]).catch(() => undefined);
      }
      for (const sid of createdSessionIds) {
        await migPool.query('DELETE FROM staff_sessions WHERE id = $1', [sid]).catch(() => undefined);
      }
      for (const lid of createdLearnerIds) {
        await migPool.query('DELETE FROM consents WHERE learner_id = $1', [lid]).catch(() => undefined);
        await migPool.query('DELETE FROM leads WHERE learner_id = $1', [lid]).catch(() => undefined);
        await migPool.query('DELETE FROM otp_challenges WHERE learner_id = $1', [lid]).catch(() => undefined);
        await migPool.query('DELETE FROM result_section_scores WHERE result_id IN (SELECT id FROM results WHERE attempt_id = ANY($1::uuid[]))', [createdAttemptIds]).catch(() => undefined);
        await migPool.query('DELETE FROM results WHERE attempt_id = ANY($1::uuid[])', [createdAttemptIds]).catch(() => undefined);
        await migPool.query('DELETE FROM exam_attempts WHERE learner_id = $1', [lid]).catch(() => undefined);
        await migPool.query('DELETE FROM learners WHERE id = $1', [lid]).catch(() => undefined);
      }
      for (const th of createdVisitorHashes) {
        const vRow = await migPool.query('SELECT id FROM visitors WHERE visitor_token_hash = $1', [th]).catch(() => ({ rows: [] }));
        const vid = vRow.rows[0]?.id;
        if (vid) {
          await migPool.query('DELETE FROM learning_events WHERE visitor_id = $1', [vid]).catch(() => undefined);
          await migPool.query('DELETE FROM exam_attempts WHERE visitor_id = $1', [vid]).catch(() => undefined);
          await migPool.query('DELETE FROM visitors WHERE id = $1', [vid]).catch(() => undefined);
        }
      }
    } catch {
      // Ignore best-effort cleanup errors
    }
    await migPool.end();
    await appPool.end();
    await staffPool.end();
  }
}

main().catch((err) => {
  console.error('❌ E2E LI-BIZ-01B FAILED:', err);
  process.exit(1);
});
