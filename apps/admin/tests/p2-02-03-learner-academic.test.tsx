import { NextRequest } from 'next/server';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DashboardClient } from '../components/DashboardClient';
import { AcademicAnalyticsTab } from '../components/dashboard/AcademicAnalyticsTab';
import { LearnerAnalyticsTab } from '../components/dashboard/LearnerAnalyticsTab';
import {
  buildAcademicScoreTrendPoints,
  buildLearnerDailyTrendSeries,
  getVisibleDashboardTabs,
  normalizeAcademicScopeFilter,
  normalizeAcademicSkillFilter,
  resolveVisibleDashboardTab,
} from '../lib/dashboard-analytics';
import { type AnyAdminRole } from '../lib/roles';
import { resetAdminEnvCacheForTests } from '../lib/server/env';
import { getDashboardKpiData } from '../lib/server/kpi-service';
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

describe('P2-02 (Learner Analytics) & P2-03 (Academic Analytics)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    capturedQueries.length = 0;
    resetAdminEnvCacheForTests();
    Reflect.set(process.env, 'NODE_ENV', 'test');
    process.env.DATABASE_URL = 'postgresql://shd_staff_api:pass@localhost:5432/testdb';
    process.env.ADMIN_SESSION_SECRET = 'p2-02-03-unit-test-secret-32chars!!';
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

      if (norm.includes('FROM v_staff_visitor_analytics') && norm.includes('total_visitors_all_time')) {
        return {
          rows: [
            {
              total_visitors_all_time: 14,
              visitors_in_period: 9,
              multi_day_visitors_in_period: 3,
              prev_visitors_in_period: 0,
            },
          ],
        };
      }

      if (norm.includes('FROM v_staff_visitor_analytics') && norm.includes('GROUP BY 1')) {
        const isPrev = norm.includes('first_seen_at >= $1 AND first_seen_at < $2');
        return {
          rows: isPrev
            ? []
            : [
                { day_vn: '2026-12-08', visitors: 4 },
                { day_vn: '2026-12-09', visitors: 5 },
              ],
        };
      }

      if (norm.includes('active_learners_total') && norm.includes('FROM v_staff_learners')) {
        return {
          rows: [
            {
              active_learners_total: 8,
              anonymized_learners_total: 3,
              new_learners_in_period: 5,
              prev_new_learners_in_period: 0,
              otp_verified_active_total: 6,
              under18_active_total: 2,
              completed_profile_total: 4,
              incomplete_goal_or_level_total: 4,
            },
          ],
        };
      }

      if (norm.includes('AS new_learners') && norm.includes('FROM v_staff_learners')) {
        const isPrev = norm.includes('lr.created_at >= $1 AND lr.created_at < $2');
        return {
          rows: isPrev
            ? []
            : [
                { day_vn: '2026-12-08', new_learners: 2 },
                { day_vn: '2026-12-09', new_learners: 3 },
              ],
        };
      }

      if (norm.includes('AS level_key') && norm.includes('FROM v_staff_learners')) {
        return {
          rows: [
            { level_key: 'B1', cnt: 4 },
            { level_key: 'B2', cnt: 1 },
            { level_key: 'unassigned', cnt: 3 },
          ],
        };
      }

      if (norm.includes('AS goal_key') && norm.includes('FROM v_staff_learners')) {
        return {
          rows: [
            { goal_key: 'ausbildung', goal_label: 'Du học nghề', cnt: 3 },
            { goal_key: 'certificate', goal_label: 'Thi chứng chỉ', cnt: 2 },
            { goal_key: 'unassigned', goal_label: 'Chưa cập nhật', cnt: 3 },
          ],
        };
      }

      if (norm.includes('AS age_key') && norm.includes('FROM v_staff_learners')) {
        return {
          rows: [
            { age_key: 'university', cnt: 4 },
            { age_key: 'student_under18', cnt: 2 },
            { age_key: 'worker', cnt: 2 },
          ],
        };
      }

      if (norm.includes('ever_attempted_actors') && norm.includes('dau_exam')) {
        return {
          rows: [
            {
              ever_attempted_actors: 10,
              repeat_attempted_actors: 4,
              identified_with_attempts_count: 6,
              dau_exam: 2,
              wau_exam: 7,
              mau_exam: 9,
            },
          ],
        };
      }

      if (norm.includes('AS cohort_unique_starters_window')) {
        return {
          rows: [
            {
              cohort_unique_starters_window: 7,
              submitted_missing_results_in_range: 5,
              published_exams_filtered: 31,
            },
          ],
        };
      }

      if (norm.includes('AS full_test_attempts') && norm.includes('missing_results_count')) {
        const skillParam = String(params[3] ?? 'all');
        const scopeParam = String(params[2] ?? 'all');
        if (skillParam === 'hoeren' || scopeParam === 'skill_only') {
          return {
            rows: [
              {
                total_attempts: 4,
                full_test_attempts: 0,
                skill_only_attempts: 4,
                completed_attempts: 3,
                missing_results_count: 1,
                graded_count: 2,
                passed_count: 1,
                full_test_graded: 0,
                full_test_avg_pct: null,
                skill_only_graded: 2,
                skill_only_avg_pct: '64.5',
              },
            ],
          };
        }
        return {
          rows: [
            {
              total_attempts: 14,
              full_test_attempts: 10,
              skill_only_attempts: 4,
              completed_attempts: 11,
              missing_results_count: 5,
              graded_count: 6,
              passed_count: 4,
              full_test_graded: 4,
              full_test_avg_pct: '71.2',
              skill_only_graded: 2,
              skill_only_avg_pct: '58.0',
            },
          ],
        };
      }

      if (norm.includes('AS b0_20') && norm.includes('FROM results r')) {
        return {
          rows: [{ b0_20: 1, b21_40: 1, b41_60: 1, b61_80: 2, b81_100: 1 }],
        };
      }

      if (norm.includes('AS pass_rate_pct') && norm.includes('FROM results r')) {
        return {
          rows: [
            { day_vn: '2026-12-08', graded_count: 2, avg_score_pct: '65.0', pass_rate_pct: '50.0' },
            { day_vn: '2026-12-09', graded_count: 4, avg_score_pct: '74.5', pass_rate_pct: '75.0' },
          ],
        };
      }

      if (norm.includes('FROM result_section_scores rss')) {
        const skillFilter = String(params[3] ?? 'all');
        const allSkills = [
          { skill_code: 'hoeren', skill_name: 'Hören', section_count: 4, avg_pct: '55.0' },
          { skill_code: 'lesen', skill_name: 'Lesen', section_count: 10, avg_pct: '72.4' },
        ];
        return {
          rows:
            skillFilter === 'all'
              ? allSkills
              : allSkills.filter((s) => s.skill_code === skillFilter),
        };
      }

      if (norm.includes('AS wrong_items_count') && norm.includes('FROM result_item_scores ris')) {
        return {
          rows: [
            {
              standard_code: 'goethe',
              level_code: 'B1',
              skill_code: 'lesen',
              section_order: 2,
              section_title: 'Lesen Teil 2',
              graded_items_count: 4,
              wrong_items_count: 3,
              wrong_rate_pct: '75.0',
            },
            {
              standard_code: 'osd',
              level_code: 'B1',
              skill_code: 'hoeren',
              section_order: 1,
              section_title: 'Hören Teil 1',
              graded_items_count: 12,
              wrong_items_count: 7,
              wrong_rate_pct: '58.3',
            },
          ],
        };
      }

      if (norm.includes('FROM result_item_scores ris') && norm.includes('LIMIT 25')) {
        return {
          rows: [
            {
              source_question_id: 'goethe-b1-lesen-q02',
              prompt_text: 'Câu đọc hiểu mẫu nhỏ',
              skill: 'lesen',
              section_title: 'Lesen Teil 2',
              exam_slug: 'goethe-b1-test-01',
              exam_title: 'Goethe B1 Modelltest 01',
              attempt_count: 3,
              wrong_count: 3,
            },
            {
              source_question_id: 'osd-b1-hoeren-q05',
              prompt_text: 'Câu nghe đủ cỡ mẫu',
              skill: 'hoeren',
              section_title: 'Hören Teil 1',
              exam_slug: 'osd-b1-test-01',
              exam_title: 'ÖSD B1 Modelltest 01',
              attempt_count: 8,
              wrong_count: 5,
            },
          ],
        };
      }

      if (norm.includes('FROM result_item_scores ris') && norm.includes('LIMIT 8')) {
        return {
          rows: [
            {
              source_question_id: 'goethe-b1-lesen-q02',
              prompt_text: 'Câu đọc hiểu mẫu nhỏ',
              skill: 'lesen',
              section_title: 'Lesen Teil 2',
              exam_slug: 'goethe-b1-test-01',
              exam_title: 'Goethe B1 Modelltest 01',
              attempt_count: 3,
              wrong_count: 3,
            },
            {
              source_question_id: 'osd-b1-hoeren-q05',
              prompt_text: 'Câu nghe đủ cỡ mẫu',
              skill: 'hoeren',
              section_title: 'Hören Teil 1',
              exam_slug: 'osd-b1-test-01',
              exam_title: 'ÖSD B1 Modelltest 01',
              attempt_count: 8,
              wrong_count: 5,
            },
          ],
        };
      }

      if (norm.includes('AS total_attempts')) {
        return {
          rows: [
            {
              total_attempts: 14,
              completed_attempts: 11,
              graded_count: 6,
              full_test_attempts: 10,
              full_test_completed: 8,
              full_test_graded: 4,
              full_test_avg_pct: '71.2',
              full_test_passed: 3,
              skill_only_attempts: 4,
              skill_only_completed: 3,
              skill_only_graded: 2,
              skill_only_avg_pct: '58.0',
              skill_only_passed: 1,
            },
          ],
        };
      }

      if (norm.includes('SELECT code, name FROM exam_standards')) {
        return {
          rows: [
            { code: 'goethe', name: 'Goethe' },
            { code: 'oesd', name: 'ÖSD' },
          ],
        };
      }

      if (norm.includes('FROM admin_demo_leads')) {
        return { rows: [{ cnt: 2 }] };
      }

      return { rows: [] };
    });
  });

  it('normalizes filters cleanly and builds honest learner & academic daily trend series without fabricating missing graded days', () => {
    expect(normalizeAcademicSkillFilter('Hören')).toBe('hoeren');
    expect(normalizeAcademicSkillFilter('invalid')).toBe('all');
    expect(normalizeAcademicScopeFilter('skill_only')).toBe('skill_only');
    expect(normalizeAcademicScopeFilter('unknown')).toBe('all');

    const learnerSeries = buildLearnerDailyTrendSeries({
      range: '7d',
      now: new Date('2026-12-09T10:00:00Z'),
      currentRows: [{ day_vn: '2026-12-09', visitors: 5, new_learners: 3 }],
      previousRows: [],
    });
    expect(learnerSeries).toHaveLength(7);
    expect(learnerSeries[6]?.visitors).toBe(5);
    expect(learnerSeries[6]?.newLearners).toBe(3);
    expect(learnerSeries[6]?.previousVisitors).toBeNull();

    const academicTrend = buildAcademicScoreTrendPoints([
      { day_vn: '2026-12-09', graded_count: 4, avg_score_pct: '74.5', pass_rate_pct: '75.0' },
      { day_vn: '2026-12-05', graded_count: 0, avg_score_pct: null, pass_rate_pct: null },
      { day_vn: '2026-12-07', graded_count: 2, avg_score_pct: '65.0', pass_rate_pct: '50.0' },
    ]);
    expect(academicTrend.map((p) => p.dateKey)).toEqual(['2026-12-07', '2026-12-09']);
    expect(academicTrend[0]?.avgScorePct).toBe(65);
    expect(academicTrend[1]?.passRatePct).toBe(75);
  });

  it('uses only shd_staff_api-safe views/tables (never raw learners, guardians, visitors, learning_events, answer_keys)', async () => {
    const data = await getDashboardKpiData({
      range: '30d',
      standard: 'all',
      skill: 'all',
      examScope: 'all',
      actorRole: 'admin',
    });

    expect(data.learnerAnalytics).not.toBeNull();
    expect(data.academicAnalytics).not.toBeNull();

    for (const q of capturedQueries) {
      expect(q.sql).not.toMatch(/\bFROM\s+(?:public\.)?(?:learners|guardians|visitors|learning_events|answer_keys)\b/i);
      expect(q.sql).not.toMatch(/\bJOIN\s+(?:public\.)?(?:learners|guardians|visitors|learning_events|answer_keys)\b/i);
      expect(q.sql).not.toMatch(/\bphone_masked\b|\bfull_name\b|\bemail\b/i);
    }

    expect(data.learnerAnalytics?.visitorsInPeriod).toBe(9);
    expect(data.learnerAnalytics?.visitorsComparison.displayLabel).toBe('Kỳ nền mới');
    expect(data.learnerAnalytics?.activeLearnersTotal).toBe(8);
    expect(data.learnerAnalytics?.anonymizedLearnersTotal).toBe(3);
    expect(data.learnerAnalytics?.otpVerificationRatePct).toBe(75);
    expect(data.learnerAnalytics?.pendingPhase3Metrics.map((m) => m.valueLabel)).toEqual([
      'N/A',
      'N/A',
      'N/A',
    ]);
  });

  it('degrades visitor metrics cleanly to N/A if v_staff_visitor_analytics returns 42P01 without falling back to raw visitors', async () => {
    const originalImpl = mockQuery.getMockImplementation()!;
    mockQuery.mockImplementation(async (sql: string, params: unknown[] = []) => {
      if (sql.includes('FROM v_staff_visitor_analytics')) {
        const err = new Error('relation "v_staff_visitor_analytics" does not exist') as Error & {
          code: string;
        };
        err.code = '42P01';
        throw err;
      }
      return originalImpl(sql, params);
    });

    const data = await getDashboardKpiData({ range: '30d', actorRole: 'admin' });
    expect(data.learnerAnalytics?.visitorViewAvailable).toBe(false);
    expect(data.learnerAnalytics?.visitorsInPeriod).toBeNull();
    expect(
      capturedQueries.every((q) => !/\bFROM\s+visitors\b/i.test(q.sql)),
    ).toBe(true);
  });

  it('renders LearnerAnalyticsTab (P2-02) with 5 KPIs, Phase 3 N/A disclosure, CEFR & Goal donuts, and safe Zero-PII teacher guard', async () => {
    const adminData = await getDashboardKpiData({ range: '30d', actorRole: 'admin' });

    const adminLearnerHtml = renderToStaticMarkup(
      <DashboardClient
        data={adminData}
        user={{ email: 'admin@shd.edu.vn', name: 'Quản trị SHD', role: 'admin' }}
        initialTab="learners"
      />,
    );

    expect(adminLearnerHtml).toContain('Khách truy cập duy nhất');
    expect(adminLearnerHtml).toContain('Tổng học viên định danh');
    expect(adminLearnerHtml).toContain('3 đã ẩn danh · OTP: 75% (6)');
    expect(adminLearnerHtml).toContain('Học viên mới trong kỳ');
    expect(adminLearnerHtml).toContain('Người bắt đầu thi (Phiên thi)');
    expect(adminLearnerHtml).toContain('Tỷ lệ quay lại D7');
    expect(adminLearnerHtml).toContain('Chờ Phase 3 · Event Tracking');
    expect(adminLearnerHtml).toContain('Cơ cấu theo trình độ mục tiêu CEFR');
    expect(adminLearnerHtml).toContain('Cơ cấu theo mục tiêu học tập');
    expect(adminLearnerHtml).toContain('href="/students?hasAttempts=with_attempts"');
    // Must not leak raw DB names
    expect(adminLearnerHtml).not.toContain('v_staff_learners');
    expect(adminLearnerHtml).not.toContain('v_staff_visitor_analytics');
    expect(adminLearnerHtml).not.toContain('learning_events');

    // Direct teacher Zero-PII check even if LearnerAnalyticsTab component were mounted directly
    const teacherSafeHtml = renderToStaticMarkup(
      <LearnerAnalyticsTab
        analytics={adminData.learnerAnalytics}
        range="30d"
        isTeacher={true}
      />,
    );
    expect(teacherSafeHtml).toContain('Zero-PII');
    expect(teacherSafeHtml).not.toContain('OTP:');
    expect(teacherSafeHtml).not.toContain('href="/students');
  });

  it('renders AcademicAnalyticsTab (P2-03) with skill/scope filters, % SVG charts, Schreiben/Sprechen N/A, Teil weaknesses, and >=5 sample toggle', async () => {
    const { GET } = await import('../app/api/v1/dashboard/route');
    const filteredRes = await GET(
      buildRoleRequest(
        'http://localhost:3001/api/v1/dashboard?range=30d&standard=all&skill=hoeren&examScope=skill_only',
        'admin',
      ),
    );
    expect(filteredRes.status).toBe(200);
    const filteredData = (await filteredRes.json()) as Awaited<ReturnType<typeof getDashboardKpiData>>;
    expect(filteredData.filters).toEqual({ range: '30d', standard: 'all', dataOrigin: 'demo' });
    expect(filteredData.academicAnalytics?.filters).toEqual({
      skill: 'hoeren',
      examScope: 'skill_only',
    });
    expect(filteredData.academicAnalytics?.totalAttempts).toBe(4);
    expect(filteredData.academicAnalytics?.skillOnlyAverageScorePct).toBe(64.5);

    const fullAcademicData = await getDashboardKpiData({
      range: '30d',
      standard: 'all',
      skill: 'all',
      examScope: 'all',
      actorRole: 'teacher',
    });

    const teacherAcademicHtml = renderToStaticMarkup(
      <DashboardClient
        data={fullAcademicData}
        user={{ email: 'teacher@shd.edu.vn', name: 'Giảng viên SHD', role: 'teacher' }}
        initialTab="academic"
      />,
    );

    expect(teacherAcademicHtml).toContain('Lọc theo kỹ năng học thuật');
    expect(teacherAcademicHtml).toContain('Lọc theo loại đề thi');
    expect(teacherAcademicHtml).toContain('Điểm TB Full Test');
    expect(teacherAcademicHtml).toContain('71.2%');
    expect(teacherAcademicHtml).toContain('72,4%');
    expect(teacherAcademicHtml).toContain('Kỹ năng đơn: 58% (n = 2)');
    expect(teacherAcademicHtml).toContain('Năng lực theo Kỹ năng');
    expect(teacherAcademicHtml).toContain('Hören (Nghe)');
    expect(teacherAcademicHtml).toContain('Lesen (Đọc)');
    expect(teacherAcademicHtml).toContain('Schreiben (Viết)');
    expect(teacherAcademicHtml).toContain('Sprechen (Nói)');
    expect(teacherAcademicHtml).toContain('Chưa chấm tự động');
    expect(teacherAcademicHtml).toContain('Phần thi (Teil) có tỷ lệ sai cao nhất');
    expect(teacherAcademicHtml).toContain('Lesen Teil 2');
    expect(teacherAcademicHtml).toContain('Hören Teil 1');
    expect(teacherAcademicHtml).toContain('Chỉ hiện câu đủ cỡ mẫu (≥ 5 lượt chấm)');
    expect(teacherAcademicHtml).toContain('goethe-b1-lesen-q02');
    expect(teacherAcademicHtml).toContain('osd-b1-hoeren-q05');
    expect(teacherAcademicHtml).not.toContain('answer_keys');
    expect(teacherAcademicHtml).not.toContain('correctOption');
    expect(teacherAcademicHtml).not.toContain('result_item_scores');
  });

  it('enforces 5-role RBAC across API & UI for P2-02 and P2-03', async () => {
    const { GET } = await import('../app/api/v1/dashboard/route');
    const [teacherRes, advisorRes, dpoRes, auditorRes] = await Promise.all([
      GET(buildRoleRequest('http://localhost:3001/api/v1/dashboard?range=30d', 'teacher')),
      GET(buildRoleRequest('http://localhost:3001/api/v1/dashboard?range=30d', 'advisor')),
      GET(buildRoleRequest('http://localhost:3001/api/v1/dashboard?range=30d', 'dpo')),
      GET(buildRoleRequest('http://localhost:3001/api/v1/dashboard?range=30d', 'auditor')),
    ]);

    const teacherJson = (await teacherRes.json()) as Awaited<ReturnType<typeof getDashboardKpiData>>;
    const advisorJson = (await advisorRes.json()) as Awaited<ReturnType<typeof getDashboardKpiData>>;
    const dpoJson = (await dpoRes.json()) as Awaited<ReturnType<typeof getDashboardKpiData>>;
    const auditorJson = (await auditorRes.json()) as Awaited<ReturnType<typeof getDashboardKpiData>>;

    // Teacher: sees Academic, strictly NO Learner PII / Lead / Consent payload
    expect(teacherJson.academicAnalytics).not.toBeNull();
    expect(teacherJson.learnerAnalytics).toBeNull();
    expect(teacherJson.conversion).toBeNull();
    expect(resolveVisibleDashboardTab('learners', 'teacher')).toBe('overview');
    const teacherSerialized = JSON.stringify(teacherJson);
    expect(teacherSerialized).not.toContain('otpVerifiedActiveTotal');
    expect(teacherSerialized).not.toContain('phoneVerifiedCount');
    expect(teacherSerialized).not.toContain('phoneMasked');

    // Advisor & DPO: see Learners, strictly hidden Academic tab & payload
    expect(advisorJson.learnerAnalytics).not.toBeNull();
    expect(advisorJson.academicAnalytics).toBeNull();
    expect(getVisibleDashboardTabs('advisor').map((t) => t.key)).not.toContain('academic');
    expect(resolveVisibleDashboardTab('academic', 'advisor')).toBe('overview');

    expect(dpoJson.learnerAnalytics).not.toBeNull();
    expect(dpoJson.academicAnalytics).toBeNull();
    expect(getVisibleDashboardTabs('dpo').map((t) => t.key)).not.toContain('academic');
    expect(resolveVisibleDashboardTab('academic', 'dpo')).toBe('overview');

    const advisorBlockedAcademicHtml = renderToStaticMarkup(
      <AcademicAnalyticsTab
        data={advisorJson}
        range="30d"
        skill="all"
        examScope="all"
        onFilterChange={() => undefined}
        onOpenMissingResults={() => undefined}
        canViewAcademicTab={false}
      />,
    );
    expect(advisorBlockedAcademicHtml).toContain('Không hiển thị phân tích học thuật chi tiết');

    // Auditor: sees both in strict read-only mode
    expect(auditorJson.learnerAnalytics).not.toBeNull();
    expect(auditorJson.academicAnalytics).not.toBeNull();
    const auditorLearnerHtml = renderToStaticMarkup(
      <DashboardClient
        data={auditorJson}
        user={{ email: 'auditor@shd.edu.vn', name: 'Kiểm toán viên', role: 'auditor' }}
        initialTab="learners"
      />,
    );
    expect(auditorLearnerHtml).toContain('Chế độ chỉ đọc');
    expect(auditorLearnerHtml).not.toContain('Mở danh bạ Học viên');
  });
});
