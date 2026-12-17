import { NextRequest } from 'next/server';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DashboardClient } from '../components/DashboardClient';
import { ADMIN_ROLE_DEFINITIONS, type AnyAdminRole } from '../lib/roles';
import { ADMIN_SESSION_COOKIE, createAdminSessionToken } from '../lib/server/session-token';
import { getDashboardKpiData } from '../lib/server/kpi-service';

vi.mock('server-only', () => ({}));
vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode; className?: string }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

const mockAdminQuery = vi.fn();

vi.mock('../lib/server/db', () => ({
  getAdminPool: () => ({
    query: mockAdminQuery,
  }),
}));

function buildRoleRequest(url: string, role: AnyAdminRole): NextRequest {
  const secret = process.env.ADMIN_SESSION_SECRET!;
  const baseUser =
    role === 'admin' || role === 'super_admin'
      ? { ...ADMIN_ROLE_DEFINITIONS.super_admin.defaultUser, role }
      : role === 'advisor' || role === 'consultant'
        ? { ...ADMIN_ROLE_DEFINITIONS.consultant.defaultUser, role }
        : {
            email: `${role}@shd.edu.vn`,
            name: `Role ${role}`,
            role,
          };
  const token = createAdminSessionToken(baseUser, secret, 60_000);
  return new NextRequest(url, {
    method: 'GET',
    headers: {
      cookie: `${ADMIN_SESSION_COOKIE}=${token}`,
    },
  });
}

describe('@shd/admin WP05 SEC-07 Real-Only KPI & M01.01-M01.04 Dashboard', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    Reflect.set(process.env, 'NODE_ENV', 'test');
    process.env.DATABASE_URL = 'postgresql://user:pass@localhost:5432/testdb';
    process.env.ADMIN_SESSION_SECRET = 'unit-test-admin-secret-key-min-32-chars';
    process.env.SHD_RUNTIME_STAGE = 'test';
    process.env.ALLOW_ADMIN_DEMO_LOGIN = 'true';
    process.env.SHD_DEMO_MODE = 'true';
    process.env.NEXT_PUBLIC_STUDENT_WEB_URL = 'http://localhost:3000';
    delete process.env.R2_S3_ENDPOINT;
    delete process.env.R2_ACCESS_KEY_ID;
    delete process.env.R2_SECRET_ACCESS_KEY;

    mockAdminQuery.mockImplementation(async (sql: string, params: unknown[] = []) => {
      const normalized = sql.replace(/\s+/g, ' ').trim();
      if (normalized.includes('AS total_attempts')) {
        return {
          rows: [
            {
              total_attempts: 4,
              completed_attempts: 3,
              graded_count: 3,
              full_test_attempts: 3,
              full_test_completed: 2,
              full_test_graded: 2,
              full_test_avg_pct: '72.5',
              full_test_passed: 2,
              skill_only_attempts: 1,
              skill_only_completed: 1,
              skill_only_graded: 1,
              skill_only_avg_pct: '0.0',
              skill_only_passed: 0,
            },
          ],
        };
      }
      if (normalized.includes('AS bucket_label')) {
        const standardParam = String(params[1] ?? 'all');
        const allRows = [
          {
            standard_code: 'oesd',
            standard_name: 'ÖSD',
            level_code: 'B1',
            level_rank: 3,
            bucket_label: 'ÖSD B1',
            published_exams: 15,
            attempt_count: 2,
          },
          {
            standard_code: 'goethe',
            standard_name: 'Goethe',
            level_code: 'B1',
            level_rank: 3,
            bucket_label: 'Goethe B1',
            published_exams: 10,
            attempt_count: 1,
          },
          {
            standard_code: 'oesd',
            standard_name: 'ÖSD',
            level_code: 'B2',
            level_rank: 4,
            bucket_label: 'ÖSD B2',
            published_exams: 6,
            attempt_count: 1,
          },
        ];
        return {
          rows:
            standardParam === 'osd'
              ? allRows.filter((r) => r.standard_code === 'oesd')
              : standardParam === 'goethe'
                ? allRows.filter((r) => r.standard_code === 'goethe')
                : allRows,
        };
      }
      if (normalized.includes('FROM exam_standards WHERE is_active = true')) {
        return {
          rows: [
            { code: 'oesd', name: 'ÖSD' },
            { code: 'goethe', name: 'Goethe' },
          ],
        };
      }
      if (normalized.includes('FROM result_item_scores ris')) {
        return {
          rows: [
            {
              source_question_id: 'osd-b1-lesen-q03',
              prompt_text: 'Welche Überschrift passt am besten zum Text?',
              skill: 'lesen',
              section_title: 'Leseverstehen Teil 1',
              exam_slug: 'osd-b1-test-01',
              exam_title: 'ÖSD B1 Modelltest 01',
              attempt_count: 3,
              wrong_count: 2,
            },
          ],
        };
      }
      if (normalized.includes('AS cohort_started_learners')) {
        return {
          rows: [
            {
              cohort_started_learners: 4,
              cohort_submitted_learners: 3,
              cohort_lead_learners: 2,
              cohort_eligible_crm_learners: 1,
              cohort_confirmed_crm_learners: 0,
            },
          ],
        };
      }
      if (normalized.includes('AS phone_verified_count')) {
        return {
          rows: [
            {
              total_leads: 2,
              phone_verified_count: 2,
              education_consent_count: 2,
              career_marketing_consent_count: 1,
              guardian_verified_or_adult_count: 1,
              eligible_for_crm_count: 1,
              crm_confirmed_count: 0,
              hot_leads: 1,
              under18_pending_guardian: 1,
            },
          ],
        };
      }
      if (normalized.includes('FROM admin_exam_drafts')) {
        return {
          rows: [
            {
              draft_cnt: 2,
              ai_checked_cnt: 1,
              approved_cnt: 1,
              rejected_cnt: 0,
              published_cnt: 5,
              stale_pending_cnt: 1,
            },
          ],
        };
      }
      if (normalized.includes('FROM crm_outbox')) {
        return {
          rows: [
            {
              pending_cnt: 1,
              processing_cnt: 0,
              delivered_cnt: 0,
              failed_cnt: 2,
              dead_letter_cnt: 1,
            },
          ],
        };
      }
      if (normalized.includes('FROM admin_demo_leads')) {
        return { rows: [{ cnt: 18 }] };
      }
      return { rows: [] };
    });
  });

  it('SEC-07: computes real-only counts without +6, *4, 0.25, or mixing admin_demo_leads; returns N/A for unconnected metrics', async () => {
    const data = await getDashboardKpiData({ actorRole: 'admin' });

    // Exact match to DB (total_attempts = 4, NOT 4 + 18 + 6 = 28!)
    expect(data.academic.totalAttempts).toBe(4);
    expect(data.academic.completedAttempts).toBe(3);
    expect(data.academic.completionRatePct).toBe(75);
    expect(data.academic.averageScorePct).toBe(72.5);
    expect(data.academic.passRatePct).toBe(100);
    expect(data.academic.skillOnly.gradedCount).toBe(1);
    expect(data.academic.distribution.map((d) => d.label)).toEqual(['ÖSD B1', 'Goethe B1', 'ÖSD B2']);

    // Conversion matches DB (total_leads = 2, crmConfirmedCount = null when unconfigured)
    expect(data.conversion?.totalLeads).toBe(2);
    expect(data.conversion?.crmConfirmedCount).toBeNull();
    expect(data.conversion?.crmConversionRatePct).toBeNull();
    expect(data.conversion?.funnel[0]).toEqual({
      key: 'started',
      label: 'Người học bắt đầu thi (duy nhất)',
      count: 4,
      conversionPct: 100,
      stepConversionPct: 100,
      cohortConversionPct: 100,
      displayValue: '100%',
    });
    expect(data.conversion?.unconnectedMetrics.seoVisits).toMatchObject({ value: null, displayValue: 'N/A' });
    expect(data.conversion?.unconnectedMetrics.cac).toMatchObject({ value: null, displayValue: 'N/A' });
    expect(data.conversion?.unconnectedMetrics.roi).toMatchObject({ value: null, displayValue: 'N/A' });

    // Demo count is kept strictly isolated in demoContext
    expect(data.demoContext).toMatchObject({
      isDemoEnvironment: true,
      isolatedDemoLeadsCount: 18,
    });
  });

  it('SEC-07 (Production): never queries admin_demo_leads in SHD_RUNTIME_STAGE=production', async () => {
    process.env.SHD_RUNTIME_STAGE = 'production';
    process.env.ALLOW_ADMIN_DEMO_LOGIN = 'false';
    process.env.SHD_DEMO_MODE = 'false';

    const data = await getDashboardKpiData({ actorRole: 'admin' });
    expect(data.demoContext).toBeNull();
    expect(mockAdminQuery.mock.calls.some(([sql]) => String(sql).includes('admin_demo_leads'))).toBe(false);
    expect(data.alerts.some((a) => a.id === 'pii-key-missing')).toBe(true);
  });

  it('M01.01-M01.04: applies range & standard filters and enforces strict RBAC visibility on /api/v1/dashboard', async () => {
    const { GET } = await import('../app/api/v1/dashboard/route');

    // Unauthenticated -> 401
    const unauthRes = await GET(new NextRequest('http://localhost:3001/api/v1/dashboard'));
    expect(unauthRes.status).toBe(401);

    // Filtered ÖSD + 7d query as admin
    const adminRes = await GET(
      buildRoleRequest('http://localhost:3001/api/v1/dashboard?range=7d&standard=osd', 'admin'),
    );
    expect(adminRes.status).toBe(200);
    const adminJson = (await adminRes.json()) as Awaited<ReturnType<typeof getDashboardKpiData>>;
    expect(adminJson.filters).toEqual({ range: '7d', standard: 'osd', dataOrigin: 'test' });
    expect(adminJson.academic.distribution.map((d) => d.label)).toEqual(['ÖSD B1', 'ÖSD B2']);
    expect(adminJson.alerts.map((a) => a.id)).toContain('crm-outbox-errors');
    expect(adminJson.alerts.map((a) => a.id)).toContain('under18-guardian-pending');
    expect(adminJson.alerts.map((a) => a.id)).toContain('drafts-pending-review');

    // Check cutoff parameter and admin_exam_drafts.workflow_status SQL column
    const attemptQueryCall = mockAdminQuery.mock.calls.find(([sql]) =>
      String(sql).includes('AS total_attempts'),
    );
    expect(attemptQueryCall?.[1]?.[0]).toBeInstanceOf(Date);
    expect(attemptQueryCall?.[1]?.[1]).toBe('osd');

    const draftStatsCall = mockAdminQuery.mock.calls.find(([sql]) =>
      String(sql).includes('FROM admin_exam_drafts'),
    );
    const draftStatsSql = String(draftStatsCall?.[0] ?? '');
    expect(draftStatsSql).toContain("WHERE workflow_status = 'draft'");
    expect(draftStatsSql).toContain("workflow_status IN ('teacher_approved', 'approved')");
    expect(draftStatsSql).not.toMatch(/WHERE\s+status\b/i);

    // Teacher MUST NOT receive conversion KPI, crm_outbox, or Lead/CRM/PII alerts
    const teacherRes = await GET(buildRoleRequest('http://localhost:3001/api/v1/dashboard', 'teacher'));
    expect(teacherRes.status).toBe(200);
    const teacherJson = (await teacherRes.json()) as Awaited<ReturnType<typeof getDashboardKpiData>>;
    expect(teacherJson.conversion).toBeNull();
    expect(teacherJson.operations.crmOutbox).toBeNull();
    expect(teacherJson.alerts.some((a) => a.id === 'drafts-pending-review')).toBe(true);
    expect(teacherJson.alerts.some((a) => a.id === 'crm-outbox-errors')).toBe(false);
    expect(teacherJson.alerts.some((a) => a.id === 'under18-guardian-pending')).toBe(false);
    expect(teacherJson.alerts.some((a) => a.id === 'pii-key-missing')).toBe(false);

    // Advisor MUST see Lead alerts but NOT academic draft alerts
    const advisorRes = await GET(buildRoleRequest('http://localhost:3001/api/v1/dashboard', 'advisor'));
    expect(advisorRes.status).toBe(200);
    const advisorJson = (await advisorRes.json()) as Awaited<ReturnType<typeof getDashboardKpiData>>;
    expect(advisorJson.conversion).not.toBeNull();
    expect(advisorJson.operations.draftPipeline).toBeNull();
    expect(advisorJson.alerts.some((a) => a.id === 'crm-outbox-errors')).toBe(true);
    expect(advisorJson.alerts.some((a) => a.id === 'drafts-pending-review')).toBe(false);
  });

  it('renders Phase 1 Executive Overview and role-based tabs cleanly for admin, teacher, and advisor while respecting QH-04 UX rules', async () => {
    const adminData = await getDashboardKpiData({ actorRole: 'admin' });
    const adminHtml = renderToStaticMarkup(
      <DashboardClient data={adminData} user={ADMIN_ROLE_DEFINITIONS.super_admin.defaultUser} />,
    );
    expect(adminHtml).toContain('Trung tâm điều hành');
    expect(adminHtml).toContain('Learning Intelligence · Toàn nền tảng SHD Tự Học Tiếng Đức');
    // Tier 0, Tier 1 (6 Business KPI Cards), Tier 2, Tier 3 (Technical Readiness & System Status moved to 07. Vận hành)
    expect(adminHtml).toContain('Mục tiêu Proposal V4.1 (60 ngày)');
    expect(adminHtml).toContain('Xuất CSV');
    expect(adminHtml).toContain('Khách truy cập duy nhất');
    expect(adminHtml).toContain('Người học hoạt động (Learning Active)');
    expect(adminHtml).toContain('Lead định danh');
    expect(adminHtml).toContain('Lead đủ ĐK &amp; Hot Lead');
    expect(adminHtml).toContain('Tài sản Consent ròng');
    expect(adminHtml).toContain('Hiệu quả Chi phí &amp; Pipeline');
    expect(adminHtml).toContain('Chờ UTM &amp; Sổ chi phí · LI-BIZ-01B');
    // Tier 2 & 3
    expect(adminHtml).toContain('Xu hướng Tăng trưởng &amp; Học tập');
    expect(adminHtml).toContain('Ưu tiên Kinh doanh hôm nay');
    expect(adminHtml).toContain('Phễu chuyển đổi Unique Cohort');
    expect(adminHtml).toContain('Cơ cấu 5 nhóm Vòng đời');
    expect(adminHtml).toContain('Top nội dung/đề thi kéo tương tác &amp; Lead');
    expect(adminHtml).not.toContain('Mức độ sẵn sàng dữ liệu');
    expect(adminHtml).not.toContain('Trạng thái hệ thống');
    expect(adminHtml).not.toContain('M01.01');
    expect(adminHtml).not.toContain('M01.02');
    expect(adminHtml).not.toContain('M01.03');
    expect(adminHtml).toContain('tabular-nums');
    expect(adminHtml).toContain('N/A');
    expect(adminHtml).toContain('href="/leads"');
    expect(adminHtml).toContain('items-start');
    // Operations tab holds Tier 4 Readiness & System Status
    const adminOpsHtml = renderToStaticMarkup(
      <DashboardClient
        data={adminData}
        user={ADMIN_ROLE_DEFINITIONS.super_admin.defaultUser}
        initialTab="operations"
      />,
    );
    expect(adminOpsHtml).toContain('Mức độ sẵn sàng dữ liệu');
    expect(adminOpsHtml).toContain('4 dịch vụ hạ tầng');
    // Top wrong questions table moved out of Overview into Academic tab
    expect(adminHtml).not.toContain('osd-b1-lesen-q03');
    // Q16: Unified Demo status bar lives in AdminShell; DashboardClient has zero duplicate SEC-07 box or DB jargon
    expect(adminHtml).not.toContain('SEC-07 · Tách sạch Demo');
    expect(adminHtml).not.toContain('Real-Only Neon PostgreSQL');
    expect(adminHtml).not.toContain('Attempt Metrics');
    expect(adminHtml).not.toContain('result_item_scores');
    expect(adminHtml).not.toContain('admin_demo_leads');
    expect(adminHtml).not.toContain('super_admin');

    // Academic tab preserves Top câu hỏi hay sai nhất & Top 5 expand toggle
    const adminAcademicHtml = renderToStaticMarkup(
      <DashboardClient
        data={adminData}
        user={ADMIN_ROLE_DEFINITIONS.super_admin.defaultUser}
        initialTab="academic"
      />,
    );
    expect(adminAcademicHtml).toContain('osd-b1-lesen-q03');
    expect(adminAcademicHtml).toContain('whitespace-nowrap');
    expect(adminAcademicHtml).toContain('Mẫu nhỏ (&lt;5)');

    // Teacher: hides Growth tab, Lead KPI card, Lead funnel & Lead Action Center completely (zero PII)
    const teacherData = await getDashboardKpiData({ actorRole: 'teacher' });
    const teacherHtml = renderToStaticMarkup(
      <DashboardClient data={teacherData} user={ADMIN_ROLE_DEFINITIONS.teacher.defaultUser} />,
    );
    expect(teacherHtml).toContain('Đề chờ kiểm duyệt');
    expect(teacherHtml).toContain('Tình trạng kho học liệu');
    expect(teacherHtml).toContain('href="/exams/reviews"');
    expect(teacherHtml).toContain('href="/media"');
    expect(teacherHtml).not.toContain('Tăng trưởng');
    expect(teacherHtml).not.toContain('Lead đủ điều kiện');
    expect(teacherHtml).not.toContain('Phễu chuyển đổi người học');
    expect(teacherHtml).not.toContain('href="/leads"');

    // Advisor: sees Lead funnel, Growth tab & Lead CTA
    const advisorData = await getDashboardKpiData({ actorRole: 'advisor' });
    const advisorHtml = renderToStaticMarkup(
      <DashboardClient data={advisorData} user={ADMIN_ROLE_DEFINITIONS.consultant.defaultUser} />,
    );
    expect(advisorHtml).toContain('Lead đủ điều kiện');
    expect(advisorHtml).toContain('Phễu chuyển đổi người học');
    expect(advisorHtml).toContain('Tăng trưởng');
    expect(advisorHtml).toContain('href="/leads"');
    expect(advisorHtml).not.toContain('href="/exams/reviews"');

    // Top 5 wrong questions default limit + Xem thêm expand toggle when >5 items on Academic tab
    const sevenWrongQuestions = Array.from({ length: 7 }, (_, i) => ({
      sourceQuestionId: `osd-q-${String(i + 1).padStart(2, '0')}`,
      promptText: `Câu hỏi mẫu ${i + 1}`,
      skill: 'lesen',
      sectionTitle: 'Lesen Teil 1',
      examSlug: 'osd-b1-test-01',
      examTitle: 'ÖSD B1 Modelltest 01',
      attemptCount: 4,
      wrongCount: 2,
      wrongRatePct: 50,
      isSmallSample: true,
      smallSampleWarning: 'Cỡ mẫu nhỏ (< 5 lượt chấm) — chưa đủ kết luận học thuật',
    }));
    const expandedData = {
      ...adminData,
      academic: {
        ...adminData.academic,
        topWrongQuestions: sevenWrongQuestions,
        hasSmallSampleWrongQuestions: true,
      },
    };
    const top5Html = renderToStaticMarkup(
      <DashboardClient
        data={expandedData}
        user={ADMIN_ROLE_DEFINITIONS.super_admin.defaultUser}
        initialTab="academic"
      />,
    );
    expect(top5Html).toContain('osd-q-05');
    expect(top5Html).not.toContain('osd-q-06');
    expect(top5Html).toContain('Xem thêm (2 câu)');
  });
});
