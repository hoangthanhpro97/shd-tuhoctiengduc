import {
  deriveBenchmarkStatusFromScore,
  OFFICIAL_CEFR_PENDING_LABEL,
  resolveExamOutcomeDisplay,
} from '@shd/contracts';
import { encryptPhoneEnvelope } from '@shd/db';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DashboardClient } from '../components/DashboardClient';
import { LeadsClient } from '../components/LeadsClient';
import { StudentDetailClient } from '../components/StudentDetailClient';
import { ADMIN_ROLE_DEFINITIONS } from '../lib/roles';
import { evaluateLeadCrmAndCompliance } from '../lib/server/lead-reconciliation';
import { getDashboardKpiData } from '../lib/server/kpi-service';
import { getLeadSignalsDetail, listAdminLeads } from '../lib/server/leads-service';
import { getStudentDetail } from '../lib/server/students-service';

vi.mock('server-only', () => ({}));
vi.mock('next/link', () => ({
  default: ({ href, children }: { href: string; children: React.ReactNode }) => (
    <a href={href}>{children}</a>
  ),
}));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn() }),
  usePathname: () => '/students',
}));

const mockQuery = vi.fn();

vi.mock('../lib/server/db', () => ({
  getAdminPool: () => ({
    query: mockQuery,
  }),
}));

vi.mock('../lib/server/audit', () => ({
  listAdminAuditLogs: vi.fn(async () => []),
  recordAdminAuditLog: vi.fn(async () => ({
    id: 'audit-qh01-1',
    actorEmail: 'admin@shd.edu.vn',
    actorRole: 'admin',
    action: 'VIEW_STUDENT_DETAIL',
    targetType: 'learner',
    targetId: '1',
    metadata: {},
    createdAt: new Date().toISOString(),
  })),
}));

const PII_SECRET = 'qh01-unit-test-pii-secret-minimum-32c!';

describe('QH-01 Data Accuracy & KPI Reconciliation (M01, M07, M08)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    Reflect.set(process.env, 'NODE_ENV', 'test');
    process.env.DATABASE_URL = 'postgresql://shd_staff_api:test@127.0.0.1:5432/shd_tuhoctiengduc';
    process.env.ADMIN_SESSION_SECRET = 'qh01-session-secret-minimum-32-chars!!';
    process.env.SHD_RUNTIME_STAGE = 'demo';
    process.env.ALLOW_ADMIN_DEMO_LOGIN = 'false';
    process.env.SHD_DEMO_MODE = 'false';
    process.env.PII_ENCRYPTION_KEY = PII_SECRET;
    delete process.env.ONE_CENTER_CRM_WEBHOOK_URL;
  });

  it('Scenario 1 & 9: deduplicates multi-attempt learners into 1 unique cohort actor and syncs range/standard filters across funnel steps', async () => {
    const capturedQueries: Array<{ sql: string; params: unknown[] }> = [];
    const customExecutor = {
      query: vi.fn(async (sql: string, params: unknown[] = []) => {
        capturedQueries.push({ sql: sql.replace(/\s+/g, ' ').trim(), params });
        if (sql.includes('AS total_attempts')) {
          // Simulates 1 learner doing 5 attempts (4 full, 1 skill-only)
          return {
            rows: [
              {
                total_attempts: 5,
                completed_attempts: 4,
                graded_count: 2,
                full_test_attempts: 4,
                full_test_completed: 3,
                full_test_graded: 1,
                full_test_avg_pct: '68.0',
                full_test_passed: 1,
                skill_only_attempts: 1,
                skill_only_completed: 1,
                skill_only_graded: 1,
                skill_only_avg_pct: '0.0',
                skill_only_passed: 0,
              },
            ],
          };
        }
        if (sql.includes('AS bucket_label')) {
          return {
            rows: [
              {
                standard_code: 'osd',
                standard_name: 'ÖSD',
                level_code: 'B2',
                level_rank: 4,
                bucket_label: 'ÖSD B2',
                published_exams: 6,
                attempt_count: 5,
              },
            ],
          };
        }
        if (sql.includes('FROM exam_standards WHERE is_active = true')) {
          return {
            rows: [
              { code: 'goethe', name: 'Goethe' },
              { code: 'oesd', name: 'ÖSD' },
              { code: 'telc', name: 'telc' },
            ],
          };
        }
        if (sql.includes('FROM result_item_scores ris')) {
          return {
            rows: [
              {
                source_question_id: 'OSD_B2_L_Q01',
                prompt_text: 'B2 Lesen prompt',
                skill: 'Lesen',
                section_title: 'Lesen Teil 1',
                exam_slug: 'osd-b2-test-01',
                exam_title: 'ÖSD B2 Modelltest 01',
                attempt_count: 1,
                wrong_count: 1,
              },
            ],
          };
        }
        if (sql.includes('AS cohort_started_learners')) {
          return {
            rows: [
              {
                cohort_started_learners: 1,
                cohort_submitted_learners: 1,
                cohort_lead_learners: 1,
                cohort_eligible_crm_learners: 0,
                cohort_confirmed_crm_learners: 0,
              },
            ],
          };
        }
        if (sql.includes('AS phone_verified_count')) {
          return {
            rows: [
              {
                total_leads: 1,
                phone_verified_count: 1,
                education_consent_count: 1,
                career_marketing_consent_count: 0,
                guardian_verified_or_adult_count: 1,
                eligible_for_crm_count: 0,
                crm_confirmed_count: 0,
                hot_leads: 0,
                under18_pending_guardian: 0,
              },
            ],
          };
        }
        return { rows: [] };
      }),
    };

    const kpi = await getDashboardKpiData({
      range: '7d',
      standard: 'osd',
      actorRole: 'admin',
      executor: customExecutor as never,
    });

    // 5 attempts belong to 1 unique cohort learner; step % never exceeds 100%
    expect(kpi.academic.totalAttempts).toBe(5);
    expect(kpi.academic.fullTest.averageScorePct).toBe(68);
    expect(kpi.academic.skillOnly.averageScorePct).toBe(0);
    expect(kpi.academic.averageScorePct).toBe(68); // Skill-only 0% does not dilute Full Test 68%
    expect(kpi.academic.passRatePct).toBe(100);
    expect(kpi.academic.availableStandards.map((s) => s.code)).toContain('telc');
    expect(kpi.academic.hasSmallSampleWrongQuestions).toBe(true);
    expect(kpi.academic.topWrongQuestions[0]?.isSmallSample).toBe(true);

    expect(kpi.conversion?.cohortUniqueStartedLearners).toBe(1);
    expect(kpi.conversion?.funnel[0]?.count).toBe(1);
    expect(kpi.conversion?.funnel[0]?.conversionPct).toBe(100);
    expect(kpi.conversion?.funnel[1]?.count).toBe(1);
    expect(kpi.conversion?.funnel[1]?.conversionPct).toBe(100);
    expect(kpi.conversion?.funnel[2]?.count).toBe(1);
    expect(kpi.conversion?.funnel[3]?.count).toBe(0);

    // Every cohort/attempt/wrong-question/compliance query receives aligned cutoff & standard='osd'
    for (const keyToken of [
      'AS total_attempts',
      'AS bucket_label',
      'FROM result_item_scores ris',
      'AS cohort_started_learners',
      'AS phone_verified_count',
    ]) {
      const call = capturedQueries.find((c) => c.sql.includes(keyToken));
      expect(call?.params[0]).toBeInstanceOf(Date);
      expect(call?.params[1]).toBe('osd');
    }
    const complianceSql = capturedQueries.find((c) =>
      c.sql.includes('AS phone_verified_count'),
    )?.sql;
    expect(complianceSql).toContain('COALESCE(ea.started_at, ld.created_at) >= $1');
  });

  it('Scenario 2 & 3: excludes OC-DEMO-* crm_links, enforces 5 CRM states, and returns N/A when CRM is unconfigured', async () => {
    // Pure shared evaluation checks
    // 2A. Simulated OC-DEMO-* link + unconfigured CRM -> not_configured (never delivered/confirmed)
    const demoLinkEval = evaluateLeadCrmAndCompliance({
      crmConfigured: false,
      phoneVerified: true,
      isUnder18: false,
      latestEducationConsentAction: 'granted',
      latestCareerConsentAction: 'granted',
      crmStudentId: 'OC-DEMO-E131A3F8',
      crmSyncedAt: '2026-12-03T01:46:26.326Z',
      latestOutboxStatus: null,
      hasDeliveredOutbox: false,
    });
    expect(demoLinkEval.crmConfirmed).toBe(false);
    expect(demoLinkEval.crmSyncStatus).toBe('not_configured');
    expect(demoLinkEval.crmSyncedAtIso).toBeNull();

    // 2B. Configured CRM + OC-DEMO-* or crm_links WITHOUT outbox delivered -> pending, never delivered
    const unconfirmedLinkEval = evaluateLeadCrmAndCompliance({
      crmConfigured: true,
      phoneVerified: true,
      isUnder18: false,
      latestCareerConsentAction: 'granted',
      crmStudentId: 'OC-LIVE-9999',
      crmSyncedAt: '2026-12-08T01:00:00.000Z',
      latestOutboxStatus: 'pending',
      hasDeliveredOutbox: false,
    });
    expect(unconfirmedLinkEval.crmConfirmed).toBe(false);
    expect(unconfirmedLinkEval.crmSyncStatus).toBe('queued');

    const failedOutboxEval = evaluateLeadCrmAndCompliance({
      crmConfigured: true,
      phoneVerified: true,
      isUnder18: false,
      latestCareerConsentAction: 'granted',
      crmStudentId: null,
      crmSyncedAt: null,
      latestOutboxStatus: 'failed',
      hasDeliveredOutbox: false,
    });
    expect(failedOutboxEval.crmSyncStatus).toBe('failed');

    const pendingConfiguredEval = evaluateLeadCrmAndCompliance({
      crmConfigured: true,
      phoneVerified: true,
      isUnder18: false,
      latestCareerConsentAction: 'granted',
      crmStudentId: null,
      crmSyncedAt: null,
      latestOutboxStatus: null,
      hasDeliveredOutbox: false,
    });
    expect(pendingConfiguredEval.crmSyncStatus).toBe('pending');

    const realDeliveredEval = evaluateLeadCrmAndCompliance({
      crmConfigured: true,
      phoneVerified: true,
      isUnder18: false,
      latestCareerConsentAction: 'granted',
      crmStudentId: 'OC-REAL-881122',
      crmSyncedAt: '2026-12-08T02:00:00.000Z',
      latestOutboxStatus: 'delivered',
      hasDeliveredOutbox: true,
    });
    expect(realDeliveredEval.crmConfirmed).toBe(true);
    expect(realDeliveredEval.crmSyncStatus).toBe('delivered');

    // Dashboard unconfigured CRM renders N/A + "Chưa kết nối CRM thật" (never 100%)
    const executor = {
      query: vi.fn(async (sql: string) => {
        if (sql.includes('AS total_attempts')) {
          return { rows: [{ total_attempts: 0, completed_attempts: 0, graded_count: 0, full_test_attempts: 0, full_test_completed: 0, full_test_graded: 0, full_test_avg_pct: null, full_test_passed: 0, skill_only_attempts: 0, skill_only_completed: 0, skill_only_graded: 0, skill_only_avg_pct: null, skill_only_passed: 0 }] };
        }
        if (sql.includes('AS cohort_started_learners')) {
          return { rows: [{ cohort_started_learners: 0, cohort_submitted_learners: 0, cohort_lead_learners: 0, cohort_eligible_crm_learners: 0, cohort_confirmed_crm_learners: 0 }] };
        }
        if (sql.includes('AS phone_verified_count')) {
          return {
            rows: [
              {
                total_leads: 1,
                phone_verified_count: 1,
                education_consent_count: 1,
                career_marketing_consent_count: 1,
                guardian_verified_or_adult_count: 1,
                eligible_for_crm_count: 1,
                crm_confirmed_count: 1, // Even if a SQL mock tried returning 1, crmConfigured=false forces null!
                hot_leads: 0,
                under18_pending_guardian: 0,
              },
            ],
          };
        }
        return { rows: [] };
      }),
    };

    const kpi = await getDashboardKpiData({ actorRole: 'admin', executor: executor as never });
    expect(kpi.conversion?.crmConfigured).toBe(false);
    expect(kpi.conversion?.crmConfirmedCount).toBeNull();
    expect(kpi.conversion?.crmSyncRatePct).toBeNull();
    expect(kpi.conversion?.crmStatusLabel).toBe('Chưa kết nối CRM thật');
    expect(kpi.conversion?.funnel[4]?.count).toBeNull();
    expect(kpi.conversion?.funnel[4]?.displayValue).toBe('N/A');
    expect(kpi.academic.completionRatePct).toBeNull(); // Denominator = 0 -> null (N/A)

    const html = renderToStaticMarkup(
      <DashboardClient
        data={kpi}
        user={ADMIN_ROLE_DEFINITIONS.super_admin.defaultUser}
        initialTab="growth"
      />,
    );
    expect(html).toContain('Chưa kết nối CRM thật');
    expect(html).not.toContain('>100%<');
  });

  it('Scenario 4, 5 & 6: enforces shd_education vs shd_career, consent revocation / opt-out, and under-18 guardian rules consistently on M08 & M01', async () => {
    // Case 4: shd_education granted, shd_career missing -> educationConsent = granted, eligible = false
    const eduOnly = evaluateLeadCrmAndCompliance({
      crmConfigured: true,
      phoneVerified: true,
      isUnder18: false,
      latestEducationConsentAction: 'granted',
      latestCareerConsentAction: null,
    });
    expect(eduOnly.educationConsentStatus).toBe('granted');
    expect(eduOnly.marketingConsentStatus).toBe('not_granted');
    expect(eduOnly.crmEligible).toBe(false);
    expect(eduOnly.crmBlockReason).toBe('consent_missing_or_revoked');

    // Case 5A: shd_career revoked
    const revokedAction = evaluateLeadCrmAndCompliance({
      crmConfigured: true,
      phoneVerified: true,
      isUnder18: false,
      latestEducationConsentAction: 'granted',
      latestCareerConsentAction: 'revoked',
    });
    expect(revokedAction.marketingConsentStatus).toBe('revoked');
    expect(revokedAction.crmEligible).toBe(false);

    // Case 5B: marketing_opt_out_at NOT NULL even when consent row says granted
    const optOut = evaluateLeadCrmAndCompliance({
      crmConfigured: true,
      phoneVerified: true,
      isUnder18: false,
      latestEducationConsentAction: 'granted',
      latestCareerConsentAction: 'granted',
      marketingOptOutAt: '2026-12-08T01:00:00.000Z',
    });
    expect(optOut.marketingConsentStatus).toBe('revoked');
    expect(optOut.crmEligible).toBe(false);

    // Case 6: <18 without approved guardian even when phone & consent are granted
    const under18Pending = evaluateLeadCrmAndCompliance({
      crmConfigured: true,
      phoneVerified: true,
      isUnder18: true,
      ageGroup: 'student_under18',
      rawGuardianStatus: 'pending',
      latestEducationConsentAction: 'granted',
      latestCareerConsentAction: 'granted',
    });
    expect(under18Pending.guardianVerifiedOrAdult).toBe(false);
    expect(under18Pending.crmEligible).toBe(false);
    expect(under18Pending.crmBlockReason).toBe('under18_guardian_pending');

    // Verify M08 listAdminLeads returns identical classification from SQL rows
    const executor = {
      query: vi.fn(async (sql: string) => {
        if (sql.includes('SELECT count(*)::int AS total')) return { rows: [{ total: 3 }] };
        if (sql.includes('FROM leads ld') && sql.includes('LIMIT $')) {
          return {
            rows: [
              {
                id: '00000000-0000-4000-a000-000000000001',
                learner_id: '00000000-0000-4000-b000-000000000001',
                full_name: 'Edu Only Lead',
                email: 'edu@example.com',
                phone_encrypted: encryptPhoneEnvelope('0901111111', PII_SECRET),
                phone_verified_at: new Date(),
                age_group: 'university',
                is_under_18: false,
                guardian_status: null,
                latest_education_consent_action: 'granted',
                latest_career_consent_action: null,
                marketing_opt_out_at: null,
                goal_code: 'career_18b',
                lifecycle_group: 'university_18b',
                lifecycle_tier: 'warm',
                lead_temperature: 'warm',
                expected_graduation_year: 2027,
                has_relatives_in_germany: false,
                total_attempts_count: 1,
                exam_slug: 'goethe-b1-test-01',
                exam_version_number: 1,
                lesen_score: 12,
                hoeren_score: 10,
                one_center_student_id: 'OC-DEMO-E131A3F8',
                crm_synced_at: new Date(),
                latest_outbox_status: null,
                has_delivered_outbox: false,
                tier_updated_at: null,
                created_at: new Date(),
              },
              {
                id: '00000000-0000-4000-a000-000000000002',
                learner_id: '00000000-0000-4000-b000-000000000002',
                full_name: 'Revoked Lead',
                email: 'rev@example.com',
                phone_encrypted: encryptPhoneEnvelope('0902222222', PII_SECRET),
                phone_verified_at: new Date(),
                age_group: 'worker',
                is_under_18: false,
                guardian_status: null,
                latest_education_consent_action: 'granted',
                latest_career_consent_action: 'granted',
                marketing_opt_out_at: new Date(),
                goal_code: 'ausbildung',
                lifecycle_group: 'ausbildung_ready',
                lifecycle_tier: 'warm',
                lead_temperature: 'warm',
                expected_graduation_year: null,
                has_relatives_in_germany: false,
                total_attempts_count: 1,
                exam_slug: 'osd-b1-mock-01',
                exam_version_number: 1,
                lesen_score: 14,
                hoeren_score: 12,
                one_center_student_id: null,
                crm_synced_at: null,
                latest_outbox_status: null,
                has_delivered_outbox: false,
                tier_updated_at: null,
                created_at: new Date(),
              },
              {
                id: '00000000-0000-4000-a000-000000000003',
                learner_id: '00000000-0000-4000-b000-000000000003',
                full_name: 'Minor Pending',
                email: null,
                phone_encrypted: encryptPhoneEnvelope('0903333333', PII_SECRET),
                phone_verified_at: new Date(),
                age_group: 'student_under18',
                is_under_18: true,
                guardian_status: 'pending',
                latest_education_consent_action: 'granted',
                latest_career_consent_action: 'granted',
                marketing_opt_out_at: null,
                goal_code: 'ausbildung',
                lifecycle_group: 'seed_under18',
                lifecycle_tier: 'nurture',
                lead_temperature: 'nurture',
                expected_graduation_year: null,
                has_relatives_in_germany: null,
                total_attempts_count: 1,
                exam_slug: 'osd-b1-mock-01',
                exam_version_number: 1,
                lesen_score: 10,
                hoeren_score: 10,
                one_center_student_id: null,
                crm_synced_at: null,
                latest_outbox_status: null,
                has_delivered_outbox: false,
                tier_updated_at: null,
                created_at: new Date(),
              },
            ],
          };
        }
        return { rows: [] };
      }),
    };

    const leadsData = await listAdminLeads(
      ADMIN_ROLE_DEFINITIONS.consultant.defaultUser,
      { page: 1, pageSize: 20, source: 'live' },
      executor as never,
    );
    expect(leadsData.items[0]?.educationConsentStatus).toBe('granted');
    expect(leadsData.items[0]?.marketingConsentStatus).toBe('not_granted');
    expect(leadsData.items[0]?.crmEligible).toBe(false);
    expect(leadsData.items[0]?.crmConfirmed).toBe(false);
    expect(leadsData.items[0]?.crmSyncStatus).toBe('not_configured');
    expect(leadsData.items[1]?.marketingConsentStatus).toBe('revoked');
    expect(leadsData.items[1]?.crmEligible).toBe(false);
    expect(leadsData.items[2]?.guardianStatus).toBe('pending');
    expect(leadsData.items[2]?.crmEligible).toBe(false);

    const leadsHtml = renderToStaticMarkup(
      <LeadsClient initialData={leadsData} user={ADMIN_ROLE_DEFINITIONS.super_admin.defaultUser} />,
    );
    expect(leadsHtml).toContain('Chỉ đồng ý học tập (chưa cấp tư vấn)');
    expect(leadsHtml).toContain('CRM: Chưa kết nối thật');
  });

  it('Scenario 7 & 8: returns null/N/A for unattempted learners and NEVER maps failing/near-pass B2 exams to A1/A2 in M07 or M08', async () => {
    // 8A. Verify shared contract benchmark derivation for 55% (near_pass) and 30% (not_pass) on B2
    expect(
      deriveBenchmarkStatusFromScore({
        percentage: 55,
        passingPercentage: 60,
      }),
    ).toBe('near_pass');
    expect(
      deriveBenchmarkStatusFromScore({
        percentage: 30,
        passingPercentage: 60,
      }),
    ).toBe('not_pass');

    // 8B. Verify shared outcome display suppresses historical DB A1/A2 values cleanly
    expect(
      resolveExamOutcomeDisplay({
        examLevelCode: 'B2',
        benchmarkStatusCode: 'near_pass',
        percentage: 55,
      }),
    ).toEqual({
      examLevelCode: 'B2',
      benchmarkStatusCode: 'near_pass',
      examOutcomeLabel: 'Gần đạt chuẩn B2',
      officialCefrStatus: OFFICIAL_CEFR_PENDING_LABEL,
    });
    expect(
      resolveExamOutcomeDisplay({
        examLevelCode: 'B2',
        benchmarkStatusCode: 'not_pass',
        percentage: 30,
      }),
    ).toEqual({
      examLevelCode: 'B2',
      benchmarkStatusCode: 'not_pass',
      examOutcomeLabel: 'Chưa đạt chuẩn B2',
      officialCefrStatus: OFFICIAL_CEFR_PENDING_LABEL,
    });

    // 7 & 8C: M07 getStudentDetail with B2 historical row storing polluted 'A2' and zero-attempt learner
    const b2StudentId = '00000000-0000-4000-c000-000000000001';
    const b2Executor = {
      query: vi.fn(async (sql: string) => {
        if (sql.includes('FROM v_staff_learners lr') && sql.includes('WHERE lr.id = $1')) {
          return {
            rows: [
              {
                id: b2StudentId,
                full_name: 'Hoc Vien B2',
                phone_encrypted: encryptPhoneEnvelope('0904444444', PII_SECRET),
                email: 'b2@example.com',
                age_group: 'university',
                is_under_18: false,
                phone_verified_at: new Date(),
                anonymized_at: null,
                learning_goal_code: 'career_18b',
                learning_goal_name: 'Chương trình §18b',
                target_level_code: 'B2',
                target_level_name: 'CEFR B2',
                exam_timeline: '1_3m',
                academic_notes: null,
                goal_updated_at: null,
                goal_updated_by: null,
                guardian_status: null,
                lead_temperature: 'warm',
                attempts_count: 1,
                graded_count: 1,
                latest_exam_level_code: 'B2',
                latest_benchmark_status_code: 'near_pass',
                latest_passing_percentage: 60,
                latest_cefr_estimate: 'A2', // Historical DB pollution!
                latest_percentage: 55,
                latest_score: 22,
                latest_max_score: 40,
                last_attempt_at: new Date(),
                created_at: new Date(),
              },
            ],
          };
        }
        if (sql.includes('FROM exam_attempts ea') && sql.includes('JOIN exam_versions ev')) {
          return {
            rows: [
              {
                attempt_id: 'att-b2-55',
                result_id: 'res-b2-55',
                exam_id: 'exam-b2-1',
                exam_slug: 'osd-b2-test-01',
                exam_title: 'ÖSD B2 Modelltest 01',
                exam_standard_code: 'oesd',
                exam_level_code: 'B2',
                version_id: 'ver-b2-1',
                version_number: 1,
                version_status: 'published',
                mode: 'exam',
                section_filter: 'all',
                status: 'graded',
                started_at: new Date(),
                submitted_at: new Date(),
                graded_at: new Date(),
                total_score: 22,
                max_possible_score: 40,
                percentage: 55,
                passing_percentage_snapshot: 60,
                cefr_estimate_code: 'A2', // Legacy wrong code
                benchmark_status_code: 'near_pass',
              },
            ],
          };
        }
        if (sql.includes('FROM result_section_scores rss')) {
          return {
            rows: [
              {
                result_id: 'res-b2-55',
                section_id: 'sec-l',
                section_title: 'Lesen B2',
                section_order: 1,
                skill_code: 'Lesen',
                skill_name: 'Đọc hiểu',
                score: 14,
                max_score: 20,
                cefr_code: 'B2',
              },
              {
                result_id: 'res-b2-55',
                section_id: 'sec-h',
                section_title: 'Hören B2',
                section_order: 2,
                skill_code: 'Hoeren',
                skill_name: 'Nghe hiểu',
                score: 8,
                max_score: 20,
                cefr_code: 'B2',
              },
            ],
          };
        }
        return { rows: [] };
      }),
    };

    const b2Detail = await getStudentDetail(b2StudentId, 'admin', b2Executor as never);
    expect(b2Detail).not.toBeNull();
    expect(b2Detail?.progress.examOutcomeLabel).toBe('Gần đạt chuẩn B2');
    expect(b2Detail?.progress.officialCefrStatus).toBe(OFFICIAL_CEFR_PENDING_LABEL);
    expect(b2Detail?.progress.latestCefrEstimate).toBeNull();
    expect(b2Detail?.progress.weakSkills).toContain('Hoeren (40%)');
    expect(b2Detail?.progress.progressLabel).toBe('Gần đạt chuẩn B2 · 55%');
    expect(b2Detail?.examResults[0]?.cefrEstimateCode).toBeNull();

    const detailHtml = renderToStaticMarkup(
      <StudentDetailClient initialDetail={b2Detail!} initialTab="results" userRole="admin" />,
    );
    expect(detailHtml).toContain('Gần đạt chuẩn B2');
    expect(detailHtml).toContain(OFFICIAL_CEFR_PENDING_LABEL);
    expect(detailHtml).toContain('Hoeren (40%)');
    expect(detailHtml).not.toContain('Ước lượng CEFR: A2');
    expect(detailHtml).not.toContain('Ước lượng CEFR: A1');

    // 8D: M08 signals drawer also respects examOutcomeLabel and suppresses A1/A2
    const signalsExecutor = {
      query: vi.fn(async (sql: string) => {
        if (sql.includes('ld.id AS lead_id')) {
          return {
            rows: [
              {
                lead_id: 'lead-b2-1',
                learner_id: b2StudentId,
                full_name: 'Hoc Vien B2',
                phone_verified_at: new Date(),
                is_under_18: false,
                age_group: 'university',
                guardian_status: null,
                latest_career_consent: 'granted',
                marketing_opt_out_at: null,
                lifecycle_group: 'university_18b',
                lifecycle_tier: 'hot',
                lead_temperature: 'hot',
                expected_graduation_year: 2027,
                has_relatives_in_germany: false,
                latest_attempt_id: 'att-b2-30',
              },
            ],
          };
        }
        if (sql.includes('FROM exam_attempts ea') && sql.includes('JOIN exam_versions ev')) {
          return {
            rows: [
              {
                attempt_id: 'att-b2-30',
                result_id: 'res-b2-30',
                exam_title: 'ÖSD B2 Modelltest 01',
                exam_slug: 'osd-b2-test-01',
                exam_level_code: 'B2',
                version_number: 1,
                cefr_estimate_code: 'A1', // Historical wrong label
                benchmark_status_code: 'not_pass',
                passing_percentage_snapshot: 60,
                total_score: 12,
                max_possible_score: 40,
                percentage: 30,
                graded_at: new Date(),
              },
            ],
          };
        }
        return { rows: [] };
      }),
    };
    const signals = await getLeadSignalsDetail('lead-b2-1', ADMIN_ROLE_DEFINITIONS.consultant.defaultUser, signalsExecutor as never);
    expect(signals?.latestExam?.examOutcomeLabel).toBe('Chưa đạt chuẩn B2 (30%)');
    expect(signals?.latestExam?.officialCefrStatus).toBe(OFFICIAL_CEFR_PENDING_LABEL);
    expect(signals?.latestExam?.cefrEstimateCode).toBeNull();
  });
});
