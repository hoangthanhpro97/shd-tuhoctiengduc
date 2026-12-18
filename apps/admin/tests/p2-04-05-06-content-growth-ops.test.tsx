import { NextRequest } from 'next/server';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DashboardClient } from '../components/DashboardClient';
import { ContentIntelligenceTab } from '../components/dashboard/ContentIntelligenceTab';
import { GrowthAnalyticsTab } from '../components/dashboard/GrowthAnalyticsTab';
import { SystemOperationsTab } from '../components/dashboard/SystemOperationsTab';
import {
  buildAuditDailyTrendSeries,
  buildGrowthDailyTrendSeries,
  getVisibleDashboardTabs,
} from '../lib/dashboard-analytics';
import type { AnyAdminRole } from '../lib/roles';
import { resetAdminEnvCacheForTests } from '../lib/server/env';
import type { DashboardKpiData } from '../lib/server/kpi-service';
import { ADMIN_SESSION_COOKIE, createAdminSessionToken } from '../lib/server/session-token';

vi.mock('server-only', () => ({}));
vi.mock('next/link', () => ({
  default: ({
    href,
    children,
    className,
  }: {
    href: string;
    children: React.ReactNode;
    className?: string;
  }) => (
    <a href={href} className={className}>
      {children}
    </a>
  ),
}));

const capturedQueries: Array<{ sql: string; params: unknown[] }> = [];
const mockQuery = vi.fn();

vi.mock('../lib/server/db', () => ({
  getAdminPool: () => ({
    query: (sql: string, params: unknown[] = []) => {
      capturedQueries.push({ sql, params });
      return mockQuery(sql, params);
    },
  }),
}));

function buildRoleRequest(url: string, role: AnyAdminRole): NextRequest {
  const secret = process.env.ADMIN_SESSION_SECRET!;
  const canonical =
    role === 'super_admin' ? 'admin' : role === 'consultant' ? 'advisor' : role;
  const user = {
    email: `${canonical}@shd.edu.vn`,
    name: `Staff ${canonical}`,
    role: canonical,
    staffId: `staff-${canonical}-1`,
    sessionId: `sess-${canonical}-1`,
    tokenVersion: 1,
    authMode: 'staff' as const,
  };
  const token = createAdminSessionToken(user, secret, 60_000);
  return new NextRequest(url, {
    method: 'GET',
    headers: {
      cookie: `${ADMIN_SESSION_COOKIE}=${token}`,
    },
  });
}

describe('P2-04 (Content), P2-05 (Growth) & P2-06 (System Operations)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    capturedQueries.length = 0;
    resetAdminEnvCacheForTests();
    Reflect.set(process.env, 'NODE_ENV', 'test');
    process.env.DATABASE_URL = 'postgresql://shd_staff_api:pass@localhost:5432/testdb';
    process.env.ADMIN_SESSION_SECRET = 'p2-04-05-06-unit-test-secret-32c!!';
    process.env.PII_ENCRYPTION_KEY = 'p2-04-05-06-pii-aes-256-test-key!';
    process.env.R2_S3_ENDPOINT = 'https://example-r2.invalid';
    process.env.R2_ACCESS_KEY_ID = 'demo-access-key';
    process.env.R2_SECRET_ACCESS_KEY = 'demo-secret-key';
    process.env.SHD_RUNTIME_STAGE = 'demo';
    process.env.ALLOW_ADMIN_DEMO_LOGIN = 'false';
    process.env.SHD_DEMO_MODE = 'true';
    process.env.NEXT_PUBLIC_STUDENT_WEB_URL = 'https://tuhoctiengduc.shdeducation.vn';

    mockQuery.mockImplementation(async (sql: string, params: unknown[] = []) => {
      const norm = sql.replace(/\s+/g, ' ').trim();

      if (norm.includes('FROM staff_users su')) {
        const staffId = String(params[0] ?? '');
        const roleMatch = /^staff-([a-z]+)-1$/.exec(staffId)?.[1] ?? 'admin';
        return {
          rows: [
            {
              id: staffId,
              email: `${roleMatch}@shd.edu.vn`,
              full_name: `Staff ${roleMatch}`,
              role: roleMatch,
              is_active: true,
              token_version: 1,
              session_id: String(params[1] ?? `sess-${roleMatch}-1`),
              revoked_at: null,
              expires_at: new Date(Date.now() + 60_000),
            },
          ],
        };
      }

      if (norm.includes('AS published_questions_count')) {
        return {
          rows: [{ total_exams: 31, published_exams: 31, published_questions_count: 1678 }],
        };
      }

      if (norm.includes('AS audio_lessons_missing_fk')) {
        return {
          rows: [
            {
              total_lessons: 34,
              published_lessons: 32,
              draft_lessons: 2,
              archived_lessons: 0,
              audio_lessons_missing_fk: 22,
            },
          ],
        };
      }

      if (norm.includes('AS completed_drafts_count') && norm.includes('avg_turnaround_hours')) {
        return {
          rows: [{ completed_drafts_count: 2, avg_turnaround_hours: '18.5' }],
        };
      }

      if (norm.includes('AS workflow_status') || (norm.includes('FROM admin_exam_drafts') && norm.includes('ORDER BY updated_at ASC'))) {
        return {
          rows: [
            {
              id: 'draft-stale-1',
              exam_code: 'GOETHE-B1-DRAFT-01',
              title: 'Goethe B1 Đề dự kiến 09',
              cefr_level: 'B1',
              provider_format: 'Goethe',
              workflow_status: 'ai_checked',
              updated_at: '2026-12-01T10:00:00.000Z',
            },
          ],
        };
      }

      if (norm.includes('AS draft_cnt') && norm.includes('FROM admin_exam_drafts')) {
        return {
          rows: [
            {
              draft_cnt: 2,
              ai_checked_cnt: 1,
              approved_cnt: 1,
              rejected_cnt: 0,
              published_cnt: 2,
              stale_pending_cnt: 1,
            },
          ],
        };
      }

      if (norm.includes('AS orphan_audio_assets_count')) {
        return {
          rows: [
            {
              total_audio_assets: 120,
              verified_audio_assets: 117,
              pending_audio_assets: 2,
              failed_or_missing_audio_assets: 1,
              audio_missing_size_count: 120,
              audio_with_size_count: 0,
              verified_audio_bytes: '0',
              orphan_audio_assets_count: 4,
            },
          ],
        };
      }

      if (norm.includes('GROUP BY es.code, es.name, lv.code, lv.display_order')) {
        return {
          rows: [
            { standard_code: 'goethe', standard_name: 'Goethe', level_code: 'B1', published_exams: 16 },
            { standard_code: 'osd', standard_name: 'ÖSD', level_code: 'B1', published_exams: 10 },
            { standard_code: 'osd', standard_name: 'ÖSD', level_code: 'B2', published_exams: 5 },
          ],
        };
      }

      if (norm.includes('AS missing_audio_fk_cnt') && norm.includes('FROM learning_lessons')) {
        return {
          rows: [
            { lesson_type: 'diktat', total_cnt: 12, published_cnt: 10, missing_audio_fk_cnt: 10 },
            { lesson_type: 'hoeren', total_cnt: 8, published_cnt: 8, missing_audio_fk_cnt: 8 },
            { lesson_type: 'lesen', total_cnt: 6, published_cnt: 6, missing_audio_fk_cnt: 0 },
            { lesson_type: 'schreiben', total_cnt: 4, published_cnt: 4, missing_audio_fk_cnt: 0 },
            { lesson_type: 'sprechen', total_cnt: 4, published_cnt: 4, missing_audio_fk_cnt: 4 },
          ],
        };
      }

      if (norm.includes('AS incomplete_attempts') && norm.includes('FROM exams e')) {
        return {
          rows: [
            {
              exam_id: 'exam-1',
              slug: 'goethe-b1-test-01',
              title: 'Goethe B1 Đề 01',
              standard_name: 'Goethe',
              level_code: 'B1',
              attempts_count: 6,
              completed_attempts: 3,
              incomplete_attempts: 3,
            },
            {
              exam_id: 'exam-2',
              slug: 'osd-b2-test-01',
              title: 'ÖSD B2 Đề 01',
              standard_name: 'ÖSD',
              level_code: 'B2',
              attempts_count: 3,
              completed_attempts: 1,
              incomplete_attempts: 2,
            },
            {
              exam_id: 'exam-3',
              slug: 'goethe-b1-test-09',
              title: 'Goethe B1 Đề 09',
              standard_name: 'Goethe',
              level_code: 'B1',
              attempts_count: 0,
              completed_attempts: 0,
              incomplete_attempts: 0,
            },
          ],
        };
      }

      if (norm.includes('FROM v_staff_audio_usage_summary c_aap')) {
        return { rows: [{ total_play_records: 8, total_play_count: 14 }] };
      }

      if (norm.includes('AS cohort_started_learners')) {
        return {
          rows: [
            {
              cohort_started_learners: 12,
              cohort_submitted_learners: 9,
              cohort_lead_learners: 7,
              cohort_eligible_crm_learners: 4,
              cohort_confirmed_crm_learners: 0,
            },
          ],
        };
      }

      if (norm.includes('AS phone_verified_count')) {
        return {
          rows: [
            {
              total_leads: 8,
              phone_verified_count: 6,
              education_consent_count: 8,
              career_marketing_consent_count: 5,
              guardian_verified_or_adult_count: 6,
              eligible_for_crm_count: 4,
              crm_confirmed_count: 0,
              hot_leads: 3,
              under18_pending_guardian: 2,
            },
          ],
        };
      }

      if (norm.includes('AS new_leads_in_range')) {
        return {
          rows: [
            {
              new_leads_in_range: 8,
              tier_hot: 3,
              tier_warm: 2,
              tier_nurture: 2,
              tier_unclassified: 1,
              grp_seed_under18: 2,
              grp_ausbildung_ready: 3,
              grp_university_18b: 1,
              grp_skilled_worker_18b: 1,
              grp_general_referral: 0,
              grp_unclassified: 1,
            },
          ],
        };
      }

      if (norm.includes('AS prev_new_leads')) {
        return { rows: [{ prev_new_leads: 4 }] };
      }

      if (norm.includes('AS prev_phone_verified')) {
        return { rows: [{ prev_phone_verified: 3 }] };
      }

      if (norm.includes('AS prev_eligible_leads')) {
        return { rows: [{ prev_eligible_leads: 2 }] };
      }

      if (norm.includes('FROM leads g_ld') && norm.includes('GROUP BY 1') && norm.includes('AS new_leads')) {
        const isPrev = norm.includes('>= $1 AND COALESCE(ea.started_at, g_ld.created_at) < $2');
        return {
          rows: isPrev
            ? [{ day_vn: '2026-12-03', new_leads: 4, eligible_leads: 2 }]
            : [
                { day_vn: '2026-12-08', new_leads: 3, eligible_leads: 2 },
                { day_vn: '2026-12-09', new_leads: 5, eligible_leads: 2 },
              ],
        };
      }

      if (norm.includes('AS revocation_or_optout_cnt')) {
        return {
          rows: [{ marketing_opt_out_cnt: 1, career_revoked_cnt: 1, revocation_or_optout_cnt: 2 }],
        };
      }

      if (norm.includes('AS exam_timeline')) {
        return {
          rows: [
            { exam_timeline: '1m', cnt: 3 },
            { exam_timeline: '1_3m', cnt: 4 },
            { exam_timeline: 'unknown', cnt: 1 },
          ],
        };
      }

      if (norm.includes('FROM lead_signals ls')) {
        return {
          rows: [
            {
              signal_type: 'registered_1on1_test',
              cnt: 2,
              latest_captured_at: '2026-12-09T11:00:00.000Z',
            },
            {
              signal_type: 'goal_ausbildung_18b',
              cnt: 3,
              latest_captured_at: '2026-12-09T10:00:00.000Z',
            },
          ],
        };
      }

      if (norm.includes('AS verified_bytes_total')) {
        return {
          rows: [
            {
              total_assets: 120,
              verified_assets: 117,
              pending_assets: 2,
              failed_assets: 1,
              missing_size_count: 117,
              with_size_count: 0,
              verified_bytes_total: '0',
            },
          ],
        };
      }

      if (norm.includes('FROM admin_audit_logs o_aal') && norm.includes('GROUP BY o_aal.action')) {
        return {
          rows: [
            { action: 'ADMIN_LOGIN', cnt: 6 },
            { action: 'VIEW_LEAD_PHONE', cnt: 4 },
            { action: 'REVEAL_PHONE_RATE_LIMITED', cnt: 1 },
            { action: 'CREATE_STAFF_USER', cnt: 1 },
          ],
        };
      }

      if (norm.includes('FROM admin_audit_logs o_aal') && norm.includes('GROUP BY 1')) {
        const isPrev = norm.includes('o_aal.created_at >= $1 AND o_aal.created_at < $2');
        return {
          rows: isPrev
            ? []
            : [{ day_vn: '2026-12-09', admin_events: 12, pii_and_limit_events: 6 }],
        };
      }

      if (norm.includes('FROM gift_codes')) {
        return {
          rows: [
            {
              total_codes: 3,
              active_codes: 2,
              total_used_count: 15,
              total_max_uses: 100,
            },
          ],
        };
      }

      if (norm.includes('FROM staff_users') && norm.includes('GROUP BY role')) {
        return {
          rows: [
            { role: 'admin', cnt: 1 },
            { role: 'teacher', cnt: 1 },
            { role: 'advisor', cnt: 1 },
            { role: 'dpo', cnt: 1 },
            { role: 'auditor', cnt: 1 },
          ],
        };
      }

      if (norm.includes('FROM staff_sessions')) {
        return { rows: [{ active_sessions_count: 3 }] };
      }

      if (norm.includes('FROM v_staff_crm_event_summary o_crm')) {
        return {
          rows: [{ total_inbound_events: 5, processed_events: 4, unprocessed_events: 1 }],
        };
      }

      if (norm.includes('FROM v_staff_audit_summary o_aud')) {
        return { rows: [{ total_core_events: 9, failed_or_denied_events: 2 }] };
      }

      if (norm.includes('FROM v_staff_entitlement_summary o_ent')) {
        return { rows: [{ total_entitlements: 11, unlocked_count: 6 }] };
      }

      if (norm.includes('FROM crm_outbox')) {
        return {
          rows: [
            {
              pending_cnt: 2,
              processing_cnt: 0,
              delivered_cnt: 0,
              failed_cnt: 1,
              dead_letter_cnt: 0,
            },
          ],
        };
      }

      if (norm.includes('FROM data_requests')) {
        return { rows: [{ total_requests: 2, pending_requests: 1, marketing_opt_outs: 1 }] };
      }

      if (norm.includes('AS cohort_unique_starters_window')) {
        return {
          rows: [
            {
              cohort_unique_starters_window: 12,
              submitted_missing_results_in_range: 5,
              published_exams_filtered: 31,
            },
          ],
        };
      }

      if (norm.includes('FROM admin_demo_leads')) {
        return { rows: [{ cnt: 6 }] };
      }

      return { rows: [] };
    });
  });

  it('builds pure daily trend series for Growth and Audit in Asia/Ho_Chi_Minh timezone', () => {
    const fixedNow = new Date('2026-12-10T04:00:00.000Z');
    const growthSeries = buildGrowthDailyTrendSeries({
      range: '7d',
      currentRows: [{ day_vn: '2026-12-09', new_leads: 5, eligible_leads: 3 }],
      previousRows: [],
      now: fixedNow,
    });
    expect(growthSeries).toHaveLength(7);
    expect(growthSeries[5]?.newLeads).toBe(5);
    expect(growthSeries[5]?.eligibleLeads).toBe(3);
    expect(growthSeries[5]?.previousNewLeads).toBeNull();

    const auditSeries = buildAuditDailyTrendSeries({
      range: '7d',
      currentRows: [{ day_vn: '2026-12-10', admin_events: 8, pii_and_limit_events: 2 }],
      previousRows: [{ day_vn: '2026-12-03', admin_events: 4, pii_and_limit_events: 1 }],
      now: fixedNow,
    });
    expect(auditSeries).toHaveLength(7);
    expect(auditSeries[6]?.adminEvents).toBe(8);
    expect(auditSeries[6]?.previousAdminEvents).toBe(4);
  });

  it('computes Content, Growth and System Operations analytics accurately and never queries forbidden tables', async () => {
    const { GET } = await import('../app/api/v1/dashboard/route');
    const res = await GET(
      buildRoleRequest('http://localhost:3001/api/v1/dashboard?range=30d', 'admin'),
    );
    expect(res.status).toBe(200);
    const payload = (await res.json()) as DashboardKpiData;

    // P2-04 Content assertions
    const content = payload.contentAnalytics!;
    expect(content).toBeTruthy();
    expect(content.publishedExamsCount).toBe(31);
    expect(content.publishedLessonsCount).toBe(32);
    expect(content.publishedQuestionsCount).toBe(1678);
    expect(content.verifiedAudioAssetsCount).toBe(117);
    expect(content.audioMissingSizeCount).toBe(120);
    expect(content.verifiedAudioMb).toBeNull();
    expect(content.orphanAudioAssetsCount).toBe(4);
    expect(content.turnaroundHoursAvg).toBe(18.5);
    expect(content.audioUsageViewAvailable).toBe(true);
    expect(content.examAudioTotalPlays).toBe(14);
    expect(content.highDropOffExams.map((e) => e.slug)).toEqual(['goethe-b1-test-01']);
    expect(content.zeroUsageExams.map((e) => e.slug)).toEqual(['goethe-b1-test-09']);
    expect(content.pendingPhase3Metrics.every((m) => m.valueLabel === 'N/A')).toBe(true);

    // P2-05 Growth assertions
    const growth = payload.growthAnalytics!;
    expect(growth).toBeTruthy();
    expect(growth.newLeadsInPeriod).toBe(8);
    expect(growth.phoneVerifiedCount).toBe(6);
    expect(growth.eligibleForCrmCount).toBe(4);
    expect(growth.under18PendingGuardianCount).toBe(2);
    expect(growth.crmConfigured).toBe(false);
    expect(growth.crmConfirmedCount).toBeNull();
    expect(growth.crmSyncRatePct).toBeNull();
    expect(growth.revocationOrOptOutCount).toBe(2);
    expect(growth.revocationOrOptOutRatePct).toBe(25);
    expect(growth.funnel).toHaveLength(5);
    expect(growth.funnel[4]?.displayValue).toBe('N/A');
    expect(growth.lifecycleGroups.find((g) => g.key === 'unclassified')?.count).toBe(1);
    expect(growth.totalLeadSignalsCount).toBe(5);
    expect(growth.blockedR2Metrics).toHaveLength(3);

    // P2-06 Operations assertions
    const ops = payload.operationsAnalytics!;
    expect(ops).toBeTruthy();
    expect(ops.services.r2Storage.metadataStatus).toBe('partial');
    expect(ops.services.r2Storage.verifiedStorageMb).toBeNull();
    expect(ops.services.oneCenterCrm.inboundViewAvailable).toBe(true);
    expect(ops.services.oneCenterCrm.inboundTotalEvents).toBe(5);
    expect(ops.securityAudit.coreAuditViewAvailable).toBe(true);
    expect(ops.securityAudit.totalAdminAuditEvents).toBe(12);
    expect(ops.securityAudit.phoneRevealCount).toBe(4);
    expect(ops.securityAudit.phoneRevealRateLimitedCount).toBe(1);
    expect(ops.securityAudit.failedOrDeniedLoginCount).toBe(2);
    expect(ops.entitlementsAndGiftCodes.entitlementViewAvailable).toBe(true);
    expect(ops.entitlementsAndGiftCodes.totalEntitlements).toBe(11);
    expect(ops.entitlementsAndGiftCodes.unlockedEntitlements).toBe(6);
    expect(ops.entitlementsAndGiftCodes.totalGiftCodeUsed).toBe(15);
    expect(ops.staffAndPrivacy.activeStaffCount).toBe(5);
    expect(ops.staffAndPrivacy.activeSessionsCount).toBe(3);
    expect(ops.unconfiguredMonitors).toHaveLength(3);

    // Verify ZERO forbidden table queries under shd_staff_api
    const forbiddenRegex =
      /\bFROM\s+(?:learners|guardians|visitors|learning_events|attempt_audio_plays|attempt_entitlements|audit_logs|crm_inbound_events|answer_keys)\b/i;
    for (const q of capturedQueries) {
      expect(q.sql).not.toMatch(forbiddenRegex);
    }

    // Verify rendered tabs & zero raw PII / table names
    const contentHtml = renderToStaticMarkup(<ContentIntelligenceTab analytics={content} />);
    expect(contentHtml).toContain('1.678');
    expect(contentHtml).toContain('117/300');
    expect(contentHtml).toContain('Chờ Phase 3');

    // Verify shadowing is counted in missing audio FK SQL and KPI subLabel stays honest after R2 sizes are synced
    expect(
      capturedQueries.some((q) => q.sql.includes("'shadowing'") && q.sql.includes('audio_lessons_missing_fk')),
    ).toBe(true);
    const syncedContentHtml = renderToStaticMarkup(
      <ContentIntelligenceTab
        analytics={{
          ...content,
          audioMissingSizeCount: 0,
          verifiedAudioMb: 412.5,
          lessonsMissingAudioFkCount: 9,
        }}
      />,
    );
    expect(syncedContentHtml).toContain('412.5 MB');
    expect(syncedContentHtml).toContain('9 bài thiếu liên kết FK');

    const growthHtml = renderToStaticMarkup(
      <GrowthAnalyticsTab analytics={growth} range="30d" isTeacher={false} />,
    );
    expect(growthHtml).toContain('Phễu chuyển đổi người học duy nhất');
    expect(growthHtml).toContain('Chờ tích hợp R2');
    expect(growthHtml).not.toContain('OC-DEMO-');

    const opsHtml = renderToStaticMarkup(<SystemOperationsTab analytics={ops} range="30d" />);
    expect(opsHtml).toContain('Snapshot sau Phase 3 · LI-QA-01');
    expect(opsHtml).toContain('Phạm vi Gift Code Demo R1');
    expect(opsHtml).toContain('Chưa cấu hình');
    expect(opsHtml).not.toContain('admin@shd.edu.vn');
  });

  it('degrades gracefully to N/A instead of HTTP 500 when 0044 security views return 42P01', async () => {
    const baseImpl = mockQuery.getMockImplementation()!;
    mockQuery.mockImplementation(async (sql: string, params: unknown[] = []) => {
      if (
        sql.includes('v_staff_audio_usage_summary') ||
        sql.includes('v_staff_entitlement_summary') ||
        sql.includes('v_staff_audit_summary') ||
        sql.includes('v_staff_crm_event_summary')
      ) {
        const err = new Error('relation does not exist') as Error & { code: string };
        err.code = '42P01';
        throw err;
      }
      return baseImpl(sql, params);
    });

    const { GET } = await import('../app/api/v1/dashboard/route');
    const res = await GET(
      buildRoleRequest('http://localhost:3001/api/v1/dashboard?range=all', 'admin'),
    );
    expect(res.status).toBe(200);
    const payload = (await res.json()) as DashboardKpiData;

    expect(payload.contentAnalytics?.audioUsageViewAvailable).toBe(false);
    expect(payload.contentAnalytics?.examAudioPlayRecords).toBeNull();
    expect(payload.operationsAnalytics?.services.oneCenterCrm.inboundViewAvailable).toBe(false);
    expect(payload.operationsAnalytics?.services.oneCenterCrm.inboundTotalEvents).toBeNull();
    expect(payload.operationsAnalytics?.securityAudit.coreAuditViewAvailable).toBe(false);
    expect(payload.operationsAnalytics?.securityAudit.failedOrDeniedLoginCount).toBeNull();
    expect(payload.operationsAnalytics?.entitlementsAndGiftCodes.entitlementViewAvailable).toBe(false);
    expect(payload.operationsAnalytics?.entitlementsAndGiftCodes.totalEntitlements).toBeNull();
  });

  it('enforces 5-role RBAC across API payload, tab visibility and auditor read-only UI', async () => {
    const { GET } = await import('../app/api/v1/dashboard/route');
    const [adminRes, teacherRes, advisorRes, dpoRes, auditorRes] = await Promise.all([
      GET(buildRoleRequest('http://localhost:3001/api/v1/dashboard?range=all', 'admin')),
      GET(buildRoleRequest('http://localhost:3001/api/v1/dashboard?range=all', 'teacher')),
      GET(buildRoleRequest('http://localhost:3001/api/v1/dashboard?range=all', 'advisor')),
      GET(buildRoleRequest('http://localhost:3001/api/v1/dashboard?range=all', 'dpo')),
      GET(buildRoleRequest('http://localhost:3001/api/v1/dashboard?range=all', 'auditor')),
    ]);

    const adminData = (await adminRes.json()) as DashboardKpiData;
    const teacherData = (await teacherRes.json()) as DashboardKpiData;
    const advisorData = (await advisorRes.json()) as DashboardKpiData;
    const dpoData = (await dpoRes.json()) as DashboardKpiData;
    const auditorData = (await auditorRes.json()) as DashboardKpiData;

    // Admin & Auditor receive all 3 blocks
    expect(adminData.contentAnalytics).not.toBeNull();
    expect(adminData.growthAnalytics).not.toBeNull();
    expect(adminData.operationsAnalytics).not.toBeNull();
    expect(auditorData.contentAnalytics).not.toBeNull();
    expect(auditorData.growthAnalytics).not.toBeNull();
    expect(auditorData.operationsAnalytics).not.toBeNull();

    // Teacher: Content allowed; Growth, Conversion & Operations STRICTLY null (Zero PII)
    expect(teacherData.contentAnalytics).not.toBeNull();
    expect(teacherData.conversion).toBeNull();
    expect(teacherData.growthAnalytics).toBeNull();
    expect(teacherData.operationsAnalytics).toBeNull();

    // Advisor & DPO: Growth allowed; Content & Operations STRICTLY null
    expect(advisorData.growthAnalytics).not.toBeNull();
    expect(advisorData.contentAnalytics).toBeNull();
    expect(advisorData.operationsAnalytics).toBeNull();
    expect(dpoData.growthAnalytics).not.toBeNull();
    expect(dpoData.contentAnalytics).toBeNull();
    expect(dpoData.operationsAnalytics).toBeNull();

    // Tab navigation visibility per role
    expect(getVisibleDashboardTabs('teacher').map((t) => t.key)).toEqual([
      'overview',
      'engagement',
      'academic',
      'content',
    ]);
    expect(getVisibleDashboardTabs('advisor').map((t) => t.key)).toEqual([
      'overview',
      'growth',
      'learners',
    ]);
    expect(getVisibleDashboardTabs('dpo').map((t) => t.key)).toEqual([
      'overview',
      'growth',
      'learners',
    ]);
    expect(getVisibleDashboardTabs('auditor')).toHaveLength(7);

    // Auditor read-only mode suppresses mutating navigation CTAs across all 3 tabs
    const auditorContentHtml = renderToStaticMarkup(
      <DashboardClient
        data={auditorData}
        user={{ email: 'auditor@shd.edu.vn', name: 'Auditor', role: 'auditor' }}
        initialTab="content"
      />,
    );
    expect(auditorContentHtml).toContain('Chế độ kiểm toán chỉ đọc');
    expect(auditorContentHtml).not.toContain('href="/exams/reviews"');
    expect(auditorContentHtml).not.toContain('href="/media"');

    const auditorOpsHtml = renderToStaticMarkup(
      <DashboardClient
        data={auditorData}
        user={{ email: 'auditor@shd.edu.vn', name: 'Auditor', role: 'auditor' }}
        initialTab="operations"
      />,
    );
    expect(auditorOpsHtml).toContain('PostgreSQL Database');
    expect(auditorOpsHtml).not.toContain('href="/staff"');
    expect(auditorOpsHtml).not.toContain('href="/gift-codes"');

    const teacherGrowthFallback = renderToStaticMarkup(
      <GrowthAnalyticsTab analytics={teacherData.growthAnalytics} range="all" isTeacher={true} />,
    );
    expect(teacherGrowthFallback).toContain('Không có quyền truy cập');
  });
});
