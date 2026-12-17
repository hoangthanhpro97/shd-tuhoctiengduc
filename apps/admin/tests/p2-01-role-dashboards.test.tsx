import { NextRequest } from 'next/server';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DashboardClient } from '../components/DashboardClient';
import { getNameInitials, InitialsAvatar } from '../components/ui/InitialsAvatar';
import {
  buildScoreHistogramBuckets,
  classifyScoreHistogramBucket,
  DistributionBarChart,
  resolveScoreHistogramState,
  ScoreHistogramChart,
  Sparkline,
  TrendComparisonChart,
} from '../components/ui/charts';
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

const mockQuery = vi.fn();
vi.mock('../lib/server/db', () => ({
  getAdminPool: () => ({
    query: mockQuery,
  }),
}));

function buildRoleRequest(
  url: string,
  role: AnyAdminRole,
  method = 'GET',
  body?: unknown,
): NextRequest {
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
    method,
    headers: {
      cookie: `${ADMIN_SESSION_COOKIE}=${token}`,
      ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
}

describe('P2-01 Role-Based Dashboard Foundation, UI Fixes & Extended SVG Charts', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetAdminEnvCacheForTests();
    Reflect.set(process.env, 'NODE_ENV', 'test');
    process.env.DATABASE_URL = 'postgresql://shd_staff_api:pass@localhost:5432/testdb';
    process.env.ADMIN_SESSION_SECRET = 'p2-01-unit-test-secret-minimum-32chars!!';
    process.env.SHD_RUNTIME_STAGE = 'demo';
    process.env.ALLOW_ADMIN_DEMO_LOGIN = 'false';
    process.env.SHD_DEMO_MODE = 'true';
    process.env.NEXT_PUBLIC_STUDENT_WEB_URL = 'https://tuhoctiengduc.shdeducation.vn';

    mockQuery.mockImplementation(async (sql: string, params: unknown[] = []) => {
      if (sql.includes('FROM staff_users su')) {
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
      if (sql.includes('AS total_attempts')) {
        return {
          rows: [
            {
              total_attempts: 9,
              completed_attempts: 7,
              graded_count: 2,
              full_test_attempts: 9,
              full_test_completed: 7,
              full_test_graded: 2,
              full_test_avg_pct: '0.8',
              full_test_passed: 0,
              skill_only_attempts: 0,
              skill_only_completed: 0,
              skill_only_graded: 0,
              skill_only_avg_pct: null,
              skill_only_passed: 0,
            },
          ],
        };
      }
      if (sql.includes('AS cohort_unique_starters_window')) {
        return {
          rows: [
            {
              cohort_unique_starters_window: 4,
              submitted_missing_results_in_range: 5,
              published_exams_filtered: 31,
            },
          ],
        };
      }
      if (sql.includes('AS cohort_started_learners')) {
        return {
          rows: [
            {
              cohort_started_learners: 4,
              cohort_submitted_learners: 3,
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
      if (sql.includes('FROM admin_exam_drafts')) {
        return {
          rows: [
            {
              draft_cnt: 1,
              ai_checked_cnt: 1,
              approved_cnt: 0,
              rejected_cnt: 0,
              published_cnt: 0,
              stale_pending_cnt: 2,
            },
          ],
        };
      }
      if (sql.includes('AS published_lessons_cnt')) {
        return {
          rows: [
            {
              published_lessons_cnt: 32,
              verified_audio_assets_cnt: 117,
              asset_missing_metadata_count: 117,
              lessons_missing_audio_fk_cnt: 22,
            },
          ],
        };
      }
      if (sql.includes('FROM result_section_scores rss')) {
        return {
          rows: [
            { skill_code: 'Hoeren', skill_name: 'Hören', section_count: 4, avg_pct: '0.0' },
            { skill_code: 'Lesen', skill_name: 'Lesen', section_count: 10, avg_pct: '1.7' },
          ],
        };
      }
      if (sql.includes('AS b0_20')) {
        return {
          rows: [{ b0_20: 2, b21_40: 0, b41_60: 0, b61_80: 0, b81_100: 0 }],
        };
      }
      if (sql.includes('FROM learning_lessons')) {
        return {
          rows: [
            { lesson_type: 'diktat', cnt: 11 },
            { lesson_type: 'sprechen', cnt: 9 },
            { lesson_type: 'schreiben', cnt: 8 },
            { lesson_type: 'hoeren', cnt: 2 },
            { lesson_type: 'lesen', cnt: 2 },
          ],
        };
      }
      if (sql.includes('AS new_leads_in_range')) {
        return {
          rows: [
            {
              new_leads_in_range: 1,
              tier_hot: 0,
              tier_warm: 1,
              tier_nurture: 0,
              tier_unclassified: 0,
              grp_seed_under18: 0,
              grp_ausbildung_ready: 0,
              grp_university_18b: 0,
              grp_skilled_worker_18b: 0,
              grp_general_referral: 0,
              grp_unclassified: 1,
            },
          ],
        };
      }
      if (sql.includes('AS active_learners')) {
        return {
          rows: [{ active_learners: 1, anonymized_learners: 3, incomplete_learners: 1 }],
        };
      }
      if (sql.includes('FROM v_staff_learners lr')) {
        return {
          rows: [{ goal_key: 'unassigned', goal_label: 'Chưa cập nhật mục tiêu', cnt: 1 }],
        };
      }
      if (sql.includes('FROM data_requests')) {
        return {
          rows: [{ total_requests: 0, pending_requests: 0, marketing_opt_outs: 0 }],
        };
      }
      return { rows: [] };
    });
  });

  it('InitialsAvatar strips parenthesized role tags so "Nguyễn Quản Trị (Admin)" renders "NT" instead of "N("', () => {
    expect(getNameInitials('Nguyễn Quản Trị (Admin)')).toBe('NT');
    expect(getNameInitials('Phạm Văn Nam')).toBe('PN');
    expect(getNameInitials('Giảng viên SHD (Teacher)')).toBe('GS');

    const avatarHtml = renderToStaticMarkup(
      <InitialsAvatar name="Nguyễn Quản Trị (Admin)" size="sm" />,
    );
    expect(avatarHtml).toContain('>NT<');
    expect(avatarHtml).not.toContain('N(');
  });

  it('Shared SVG Charts support valueFormat ("integer" | "percent" | "decimal") and ScoreHistogramChart covers all states', () => {
    const percentTrendHtml = renderToStaticMarkup(
      <TrendComparisonChart
        ariaLabel="Tỷ lệ đạt theo ngày"
        metricLabel="Tỷ lệ đạt chuẩn"
        valueFormat="percent"
        points={[
          { key: 'd1', label: '01/12', fullLabel: '01/12/2026', value: 42.5 },
          { key: 'd2', label: '02/12', fullLabel: '02/12/2026', value: 68 },
        ]}
      />,
    );
    expect(percentTrendHtml).toContain('0%');
    expect(percentTrendHtml).toContain('80%');
    expect(percentTrendHtml).toContain('42,5%');

    const decimalTrendHtml = renderToStaticMarkup(
      <TrendComparisonChart
        ariaLabel="Số phần trung bình"
        metricLabel="Điểm trung bình"
        unitLabel="điểm"
        valueFormat="decimal"
        points={[
          { key: 'd1', label: '01/12', fullLabel: '01/12/2026', value: 1.5 },
          { key: 'd2', label: '02/12', fullLabel: '02/12/2026', value: 3.2 },
        ]}
      />,
    );
    expect(decimalTrendHtml).toContain('1,5 điểm');

    const percentBarsHtml = renderToStaticMarkup(
      <DistributionBarChart
        ariaLabel="Điểm trung bình theo kỹ năng"
        valueFormat="percent"
        items={[
          { key: 'hoeren', label: 'Hören', value: 0, meta: '4 phần thi' },
          { key: 'lesen', label: 'Lesen', value: 1.7, meta: '10 phần thi' },
        ]}
      />,
    );
    expect(percentBarsHtml).toContain('0%');
    expect(percentBarsHtml).toContain('1,7%');

    const sparkPercentHtml = renderToStaticMarkup(
      <Sparkline values={[20, 65.5]} label="Tỷ lệ" valueFormat="percent" />,
    );
    expect(sparkPercentHtml).toContain('65,5%');

    const smallSampleBuckets = [
      { key: '0-20', label: '0–20%', count: 2, isPassingRange: false },
      { key: '21-40', label: '>20–40%', count: 0, isPassingRange: false },
      { key: '41-60', label: '>40–60%', count: 0, isPassingRange: false },
      { key: '61-80', label: '>60–80%', count: 0, isPassingRange: true },
      { key: '81-100', label: '>80–100%', count: 0, isPassingRange: true },
    ];
    expect(resolveScoreHistogramState(smallSampleBuckets)).toBe('insufficient_data');
    const histSmallHtml = renderToStaticMarkup(
      <ScoreHistogramChart buckets={smallSampleBuckets} ariaLabel="Phân bố điểm" />,
    );
    expect(histSmallHtml).toContain('Cỡ mẫu nhỏ (2 lượt &lt; 5)');
    expect(histSmallHtml).toContain('0–20%');
    expect(histSmallHtml).toContain('&gt;20–40%');
    expect(histSmallHtml).toContain('&gt;80–100%');

    const readyBuckets = [
      ...smallSampleBuckets.slice(0, 3),
      { key: '61-80', label: '61–80%', count: 4, isPassingRange: true },
      { key: '81-100', label: '81–100%', count: 2, isPassingRange: true },
    ];
    expect(resolveScoreHistogramState(readyBuckets)).toBe('ready');
    const histReadyHtml = renderToStaticMarkup(
      <ScoreHistogramChart buckets={readyBuckets} ariaLabel="Phân bố điểm đủ mẫu" />,
    );
    expect(histReadyHtml).toContain('Tổng 8 lượt đã chấm');

    expect(
      renderToStaticMarkup(
        <ScoreHistogramChart buckets={[]} ariaLabel="Tải" loading={true} />,
      ),
    ).toContain('aria-busy="true"');
    expect(
      renderToStaticMarkup(
        <ScoreHistogramChart buckets={[]} ariaLabel="Lỗi" error="SQL Fault" />,
      ),
    ).toContain('SQL Fault');
    expect(
      renderToStaticMarkup(<ScoreHistogramChart buckets={[]} ariaLabel="Rỗng" />),
    ).toContain('Chưa có bài thi đã chấm điểm');
  });

  it('Enforces 5 distinct RBAC role centers and resolves all 6 Phase 1 UI defects across API & UI', async () => {
    const { GET } = await import('../app/api/v1/dashboard/route');
    const [adminRes, teacherRes, advisorRes, dpoRes, auditorRes] = await Promise.all([
      GET(buildRoleRequest('http://localhost:3001/api/v1/dashboard?range=all', 'admin')),
      GET(buildRoleRequest('http://localhost:3001/api/v1/dashboard?range=all', 'teacher')),
      GET(buildRoleRequest('http://localhost:3001/api/v1/dashboard?range=all', 'advisor')),
      GET(buildRoleRequest('http://localhost:3001/api/v1/dashboard?range=all', 'dpo')),
      GET(buildRoleRequest('http://localhost:3001/api/v1/dashboard?range=all', 'auditor')),
    ]);

    const adminData = (await adminRes.json()) as Awaited<ReturnType<typeof getDashboardKpiData>>;
    const teacherData = (await teacherRes.json()) as Awaited<ReturnType<typeof getDashboardKpiData>>;
    const advisorData = (await advisorRes.json()) as Awaited<ReturnType<typeof getDashboardKpiData>>;
    const dpoData = (await dpoRes.json()) as Awaited<ReturnType<typeof getDashboardKpiData>>;
    const auditorData = (await auditorRes.json()) as Awaited<ReturnType<typeof getDashboardKpiData>>;

    // Strict API RBAC payload scoping
    expect(teacherData.conversion).toBeNull();
    expect(teacherData.advisorWorkspace).toBeNull();
    expect(teacherData.dpoWorkspace).toBeNull();
    expect(teacherData.teacherWorkspace).not.toBeNull();

    expect(advisorData.teacherWorkspace).toBeNull();
    expect(advisorData.dpoWorkspace).toBeNull();
    expect(advisorData.advisorWorkspace).not.toBeNull();
    expect(advisorData.conversion).not.toBeNull();

    expect(dpoData.teacherWorkspace).toBeNull();
    expect(dpoData.dpoWorkspace).not.toBeNull();

    // Admin UI (`01. Tổng quan` Executive Growth Console + technical/CRM panels isolated to tabs)
    const adminHtml = renderToStaticMarkup(
      <DashboardClient
        data={adminData}
        user={{ email: 'admin@shd.edu.vn', name: 'Nguyễn Quản Trị (Admin)', role: 'admin' }}
      />,
    );
    expect(adminHtml).toContain('Trung tâm điều hành');
    expect(adminHtml).toContain('min-h-[2.25rem]');
    expect(adminHtml).toContain('shrink-0 whitespace-nowrap');
    expect(adminHtml).toContain('Hiệu quả Chi phí &amp; Pipeline');
    expect(adminHtml).toContain('Pipeline Ước tính nội bộ:');
    expect(adminHtml).not.toContain('>Not Configured<'); // One Center CRM localized cleanly
    expect(adminHtml).not.toContain('Mức độ sẵn sàng dữ liệu');
    expect(adminHtml).not.toContain('Trạng thái hệ thống');

    const adminOpsHtml = renderToStaticMarkup(
      <DashboardClient
        data={adminData}
        user={{ email: 'admin@shd.edu.vn', name: 'Nguyễn Quản Trị (Admin)', role: 'admin' }}
        initialTab="operations"
      />,
    );
    expect(adminOpsHtml).toContain('40 chỉ số đã có dữ liệu đầy đủ');
    expect(adminOpsHtml).toContain('Mức độ sẵn sàng dữ liệu');
    expect(adminOpsHtml).toContain('Chưa kết nối');

    const adminContentHtml = renderToStaticMarkup(
      <DashboardClient
        data={adminData}
        user={{ email: 'admin@shd.edu.vn', name: 'Nguyễn Quản Trị (Admin)', role: 'admin' }}
        initialTab="content"
      />,
    );
    expect(adminContentHtml).toContain('Tài nguyên Audio R2 đã xác minh');
    expect(adminContentHtml).toContain('Bản nháp chờ xử lý');

    // Teacher UI ("Trung tâm học thuật" — Zero-PII, hides Tier 4 infra panels)
    const teacherHtml = renderToStaticMarkup(
      <DashboardClient
        data={teacherData}
        user={{ email: 'teacher@shd.edu.vn', name: 'Giảng viên SHD', role: 'teacher' }}
      />,
    );
    expect(teacherHtml).toContain('Trung tâm học thuật');
    expect(teacherHtml).toContain('22/32 bài âm thanh thiếu tài nguyên');
    expect(teacherHtml).toContain('Đề chờ kiểm duyệt');
    expect(teacherHtml).toContain('Bài học xuất bản');
    expect(teacherHtml).toContain('Phân bố điểm thi (thang 100)');
    expect(teacherHtml).toContain('Kết quả trung bình theo kỹ năng');
    expect(teacherHtml).toContain('Hören');
    expect(teacherHtml).toContain('Lesen');
    expect(teacherHtml).toContain('1,7%');
    expect(teacherHtml).toContain('href="/exams"');
    expect(teacherHtml).toContain('href="/exams/reviews"');
    expect(teacherHtml).toContain('href="/lessons"');
    expect(teacherHtml).toContain('href="/media"');
    // Clarify 63 Donut = 31 exams + 32 lessons (never mistaken for 63 lessons)
    expect(teacherHtml).toContain('31 đề thi · 32 bài học');
    expect(teacherHtml).toContain('31 đề · 32 bài');
    expect(teacherHtml).not.toContain('Mức độ sẵn sàng dữ liệu');
    expect(teacherHtml).not.toContain('Trạng thái hệ thống');
    expect(teacherHtml).not.toContain('Phễu chuyển đổi người học');
    expect(teacherHtml).not.toContain('href="/leads"');

    // Advisor UI ("Trung tâm tư vấn" — prioritizes Lead Lifecycle, 5 groups, goals, hides infra & drafts)
    const advisorHtml = renderToStaticMarkup(
      <DashboardClient
        data={advisorData}
        user={{ email: 'advisor@shd.edu.vn', name: 'Tư vấn viên SHD', role: 'advisor' }}
      />,
    );
    expect(advisorHtml).toContain('Trung tâm tư vấn');
    expect(advisorHtml).toContain('Lead mới phát sinh');
    expect(advisorHtml).toContain('Hot Lead');
    expect(advisorHtml).toContain('Hồ sơ cần bổ sung');
    expect(advisorHtml).toContain('Phân tầng ưu tiên Lead');
    expect(advisorHtml).toContain('5 nhóm vòng đời khách hàng');
    expect(advisorHtml).toContain('Phân bố mục tiêu học tập');
    expect(advisorHtml).toContain('Hàng đợi tư vấn cần xử lý');
    expect(advisorHtml).not.toContain('Bài thi thiếu kết quả');
    expect(advisorHtml).not.toContain('Mức độ sẵn sàng dữ liệu');
    expect(advisorHtml).not.toContain('Trạng thái hệ thống');
    expect(advisorHtml).not.toContain('href="/exams/reviews"');

    // DPO UI ("Trung tâm giám sát tuân thủ" — 6 Consent metrics & hides Tier 4 infra)
    const dpoHtml = renderToStaticMarkup(
      <DashboardClient
        data={dpoData}
        user={{ email: 'dpo@shd.edu.vn', name: 'Cán bộ DPO', role: 'dpo' }}
      />,
    );
    expect(dpoHtml).toContain('Trung tâm giám sát tuân thủ');
    expect(dpoHtml).toContain('Consent tư vấn hợp lệ');
    expect(dpoHtml).toContain('Opt-out &amp; Yêu cầu dữ liệu');
    expect(dpoHtml).not.toContain('Mức độ sẵn sàng dữ liệu');
    expect(dpoHtml).not.toContain('Trạng thái hệ thống');

    // Auditor UI (Read-only executive overview; technical readiness & system health on 07. Vận hành)
    const auditorHtml = renderToStaticMarkup(
      <DashboardClient
        data={auditorData}
        user={{ email: 'auditor@shd.edu.vn', name: 'Kiểm toán viên', role: 'auditor' }}
      />,
    );
    expect(auditorHtml).toContain('Trung tâm điều hành · Giám sát');
    expect(auditorHtml).toContain('Chế độ kiểm toán chỉ đọc');
    expect(auditorHtml).not.toContain('Mức độ sẵn sàng dữ liệu');
    expect(auditorHtml).not.toContain('Trạng thái hệ thống');
    expect(auditorHtml).not.toContain('bg-[#DA2527] px-3.5');

    const auditorOpsHtml = renderToStaticMarkup(
      <DashboardClient
        data={auditorData}
        user={{ email: 'auditor@shd.edu.vn', name: 'Kiểm toán viên', role: 'auditor' }}
        initialTab="operations"
      />,
    );
    expect(auditorOpsHtml).toContain('Mức độ sẵn sàng dữ liệu');
    expect(auditorOpsHtml).toContain('PostgreSQL Database');
  });

  it('ScoreHistogramChart enforces continuous non-overlapping decimal intervals (0, 20, 20.5, 40.1, 60, 80, 80.5, 100)', () => {
    expect(classifyScoreHistogramBucket(0)).toBe('0-20');
    expect(classifyScoreHistogramBucket(20)).toBe('0-20');
    expect(classifyScoreHistogramBucket(20.01)).toBe('21-40');
    expect(classifyScoreHistogramBucket(20.5)).toBe('21-40');
    expect(classifyScoreHistogramBucket(40)).toBe('21-40');
    expect(classifyScoreHistogramBucket(40.1)).toBe('41-60');
    expect(classifyScoreHistogramBucket(60)).toBe('41-60');
    expect(classifyScoreHistogramBucket(60.01)).toBe('61-80');
    expect(classifyScoreHistogramBucket(80)).toBe('61-80');
    expect(classifyScoreHistogramBucket(80.5)).toBe('81-100');
    expect(classifyScoreHistogramBucket(100)).toBe('81-100');
    expect(classifyScoreHistogramBucket(Number.NaN)).toBeNull();

    const boundaryScores = [0, 20, 20.5, 40.1, 60, 80, 80.5, 100];
    const buckets = buildScoreHistogramBuckets(boundaryScores);
    expect(buckets.map((b) => [b.key, b.label, b.count])).toEqual([
      ['0-20', '0–20%', 2],
      ['21-40', '>20–40%', 1],
      ['41-60', '>40–60%', 2],
      ['61-80', '>60–80%', 1],
      ['81-100', '>80–100%', 2],
    ]);
    expect(buckets.reduce((sum, b) => sum + b.count, 0)).toBe(boundaryScores.length);
  });

  it('Enforces API RBAC: zero Lead/PII keys for teacher and 403 Forbidden for auditor on all POST/PUT/PATCH/DELETE Admin APIs', async () => {
    const { GET: getDashboard } = await import('../app/api/v1/dashboard/route');
    const teacherRes = await getDashboard(
      buildRoleRequest('http://localhost:3001/api/v1/dashboard?range=all', 'teacher'),
    );
    expect(teacherRes.status).toBe(200);
    const teacherJson = (await teacherRes.json()) as Record<string, unknown>;
    expect(teacherJson.conversion).toBeNull();
    expect(teacherJson.advisorWorkspace).toBeNull();
    expect(teacherJson.dpoWorkspace).toBeNull();
    const serializedTeacher = JSON.stringify(teacherJson);
    expect(serializedTeacher).not.toContain('phoneVerifiedCount');
    expect(serializedTeacher).not.toContain('eligibleForCrmCount');
    expect(serializedTeacher).not.toContain('careerMarketingConsentCount');
    expect(serializedTeacher).not.toContain('phoneMasked');

    const dummyUuid = '00000000-0000-4000-8000-000000000099';
    const [
      catalogRoute,
      draftsRoute,
      lessonsRoute,
      presignRoute,
      mediaDeleteRoute,
      studentGoalRoute,
      leadLifecycleRoute,
      giftCodesRoute,
      settingsRoute,
      staffRoute,
      staffPatchRoute,
    ] = await Promise.all([
      import('../app/api/v1/catalog/levels/route'),
      import('../app/api/v1/exams/drafts/route'),
      import('../app/api/v1/lessons/route'),
      import('../app/api/v1/media/presign-upload/route'),
      import('../app/api/v1/media/[id]/route'),
      import('../app/api/v1/students/[id]/goal/route'),
      import('../app/api/v1/leads/[id]/lifecycle/route'),
      import('../app/api/v1/gift-codes/route'),
      import('../app/api/v1/settings/route'),
      import('../app/api/v1/staff/route'),
      import('../app/api/v1/staff/[id]/route'),
    ]);

    const writeAttempts = await Promise.all([
      catalogRoute.POST(buildRoleRequest('http://localhost:3001/api/v1/catalog/levels', 'auditor', 'POST', { code: 'C2' })),
      draftsRoute.POST(buildRoleRequest('http://localhost:3001/api/v1/exams/drafts', 'auditor', 'POST', { title: 'Test' })),
      lessonsRoute.POST(buildRoleRequest('http://localhost:3001/api/v1/lessons', 'auditor', 'POST', { title: 'Lesson' })),
      presignRoute.POST(buildRoleRequest('http://localhost:3001/api/v1/media/presign-upload', 'auditor', 'POST', { filename: 'a.mp3' })),
      mediaDeleteRoute.DELETE(
        buildRoleRequest(`http://localhost:3001/api/v1/media/${dummyUuid}`, 'auditor', 'DELETE'),
        { params: Promise.resolve({ id: dummyUuid }) },
      ),
      studentGoalRoute.PATCH(
        buildRoleRequest(`http://localhost:3001/api/v1/students/${dummyUuid}/goal`, 'auditor', 'PATCH', { learningGoalCode: 'ausbildung' }),
        { params: Promise.resolve({ id: dummyUuid }) },
      ),
      leadLifecycleRoute.PATCH(
        buildRoleRequest(`http://localhost:3001/api/v1/leads/${dummyUuid}/lifecycle`, 'auditor', 'PATCH', { lifecycleTier: 'hot' }),
        { params: Promise.resolve({ id: dummyUuid }) },
      ),
      giftCodesRoute.POST(buildRoleRequest('http://localhost:3001/api/v1/gift-codes', 'auditor', 'POST', { code: 'TEST2026' })),
      settingsRoute.PUT(buildRoleRequest('http://localhost:3001/api/v1/settings', 'auditor', 'PUT', { key: 'top_announcement_bar', value: {} })),
      staffRoute.POST(buildRoleRequest('http://localhost:3001/api/v1/staff', 'auditor', 'POST', { email: 'new@shd.edu.vn' })),
      staffPatchRoute.PATCH(
        buildRoleRequest(`http://localhost:3001/api/v1/staff/${dummyUuid}`, 'auditor', 'PATCH', { isActive: false }),
        { params: Promise.resolve({ id: dummyUuid }) },
      ),
    ]);

    for (const res of writeAttempts) {
      expect(res.status).toBe(403);
    }
  });
});
