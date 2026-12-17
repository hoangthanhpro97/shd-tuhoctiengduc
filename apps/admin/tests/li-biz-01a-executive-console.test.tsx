import { NextRequest } from 'next/server';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DashboardClient } from '../components/DashboardClient';
import { LeadsClient } from '../components/LeadsClient';
import { StudentsClient } from '../components/StudentsClient';
import {
  buildExecutiveConsoleCsv,
  buildTrendSeriesCsv,
  escapeCsvCell,
  serializeRowsToCsv,
  UTF8_BOM,
} from '../lib/csv-export';
import {
  ALL_DASHBOARD_TABS,
  getVisibleDashboardTabs,
  resolveVisibleDashboardTab,
} from '../lib/dashboard-analytics';
import { ADMIN_ROLE_DEFINITIONS, type AnyAdminRole } from '../lib/roles';
import { resetAdminEnvCacheForTests } from '../lib/server/env';
import { getDashboardKpiData } from '../lib/server/kpi-service';
import { ADMIN_SESSION_COOKIE, createAdminSessionToken } from '../lib/server/session-token';

vi.mock('server-only', () => ({}));
vi.mock('next/link', () => ({
  default: ({
    href,
    children,
    ...rest
  }: {
    href: string;
    children: React.ReactNode;
    className?: string;
    'aria-label'?: string;
    title?: string;
  }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn() }),
  usePathname: () => '/',
}));
vi.mock('../lib/server/auth', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../lib/server/auth')>();
  return {
    ...actual,
    requireAdminPageAccess: vi.fn(async () => ({
      user: {
        email: 'admin@shd.edu.vn',
        name: 'Quản trị SHD',
        role: 'admin' as const,
        staffId: 'staff-admin-1',
        sessionId: 'sess-admin-1',
        tokenVersion: 1,
        authMode: 'staff' as const,
      },
      forbidden: false,
    })),
  };
});
vi.mock('../lib/server/shell-context', () => ({
  getAdminShellConfig: () => ({
    runtimeStage: 'demo' as const,
    isDemoMode: true,
    studentWebUrl: 'https://tuhoctiengduc.shdeducation.vn',
  }),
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

function buildRoleRequest(url: string, role: AnyAdminRole, method = 'GET'): NextRequest {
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
    },
  });
}

describe('LI-BIZ-01A: Business Tab Order, 4-Tier Executive Growth Console, Drill-down URLs & UTF-8 BOM CSV', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    capturedQueries.length = 0;
    resetAdminEnvCacheForTests();
    Reflect.set(process, 'NODE_ENV', 'test');
    process.env.DATABASE_URL = 'postgresql://shd_staff_api:pass@localhost:5432/shd_test';
    process.env.ADMIN_SESSION_SECRET = 'li-biz-01a-unit-test-secret-32chars!';
    process.env.PII_ENCRYPTION_KEY = 'li-biz-01a-pii-aes-256-test-key!';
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

      if (norm.includes('AS total_attempts')) {
        return {
          rows: [
            {
              total_attempts: 18,
              completed_attempts: 14,
              graded_count: 9,
              full_test_attempts: 12,
              full_test_completed: 9,
              full_test_graded: 6,
              full_test_avg_pct: '68.5',
              full_test_passed: 4,
              skill_only_attempts: 6,
              skill_only_completed: 5,
              skill_only_graded: 3,
              skill_only_avg_pct: '74.0',
              skill_only_passed: 2,
            },
          ],
        };
      }

      if (norm.includes('AS total_visitors_all_time') && norm.includes('FROM v_staff_visitor_analytics')) {
        return {
          rows: [
            {
              total_visitors_all_time: 420,
              visitors_in_period: 125,
              multi_day_visitors_in_period: 38,
              prev_visitors_in_period: 100,
            },
          ],
        };
      }

      if (norm.includes('FROM v_staff_visitor_analytics') && norm.includes('GROUP BY 1')) {
        const isPrev = norm.includes('first_seen_at >= $1 AND first_seen_at < $2');
        return {
          rows: isPrev
            ? [
                { day_vn: '2026-12-01', visitors: 20 },
                { day_vn: '2026-12-02', visitors: 25 },
              ]
            : [
                { day_vn: '2026-12-15', visitors: 30 },
                { day_vn: '2026-12-16', visitors: 42 },
              ],
        };
      }

      if (norm.includes('FROM v_staff_learning_event_analytics ex_ev') && norm.includes('AS learning_active_users')) {
        return {
          rows: [
            {
              learning_active_users: 48,
              new_learning_users: 31,
              prev_learning_active_users: 32,
            },
          ],
        };
      }

      if (norm.includes('FROM v_staff_learning_event_analytics ex_ev') && norm.includes('GROUP BY 1')) {
        const isPrev = norm.includes('ex_ev.created_at >= $3');
        return {
          rows: isPrev
            ? [
                { day_vn: '2026-12-01', learning_active_users: 10 },
                { day_vn: '2026-12-02', learning_active_users: 14 },
              ]
            : [
                { day_vn: '2026-12-15', learning_active_users: 21 },
                { day_vn: '2026-12-16', learning_active_users: 27 },
              ],
        };
      }

      if (norm.includes('AS granted_in_range') && norm.includes('FROM v_masked_consents ex_mc')) {
        return {
          rows: [
            {
              granted_in_range: 19,
              revoked_in_range: 3,
              prev_granted_in_range: 12,
              prev_revoked_in_range: 2,
            },
          ],
        };
      }

      if (norm.includes('AS consent_net') && norm.includes('FROM v_masked_consents ex_mc')) {
        const isPrev = norm.includes('ex_mc.recorded_at < $2');
        return {
          rows: isPrev
            ? [
                { day_vn: '2026-12-01', consent_net: 4 },
                { day_vn: '2026-12-02', consent_net: 6 },
              ]
            : [
                { day_vn: '2026-12-15', consent_net: 7 },
                { day_vn: '2026-12-16', consent_net: 9 },
              ],
        };
      }

      if (norm.includes('AS high_potential_cnt') && norm.includes('FROM v_staff_learners hp_lr')) {
        return { rows: [{ high_potential_cnt: 7 }] };
      }

      if (norm.includes('FROM exams top_ex')) {
        const hasLeads = norm.includes('AS leads_cnt') && !norm.includes('NULL::int AS leads_cnt');
        return {
          rows: [
            {
              slug: 'osd-b1-test-01',
              title: 'ÖSD B1 Modelltest 01',
              category_label: 'ÖSD B1',
              interactions_cnt: 14,
              leads_cnt: hasLeads ? 5 : null,
            },
          ],
        };
      }

      if (norm.includes('FROM v_staff_learning_event_analytics top_ev')) {
        return {
          rows: [
            {
              slug: 'diktat-a2-alltag',
              title: 'Diktat A2: Alltag',
              category_label: 'diktat',
              interactions_cnt: 22,
            },
          ],
        };
      }

      if (norm.includes('AS cohort_unique_starters_window')) {
        return {
          rows: [
            {
              cohort_unique_starters_window: 16,
              submitted_missing_results_in_range: 5,
              published_exams_filtered: 31,
            },
          ],
        };
      }

      if (norm.includes('AS cohort_started_learners')) {
        return {
          rows: [
            {
              cohort_started_learners: 16,
              cohort_submitted_learners: 12,
              cohort_lead_learners: 9,
              cohort_eligible_crm_learners: 6,
              cohort_confirmed_crm_learners: 0,
            },
          ],
        };
      }

      if (norm.includes('AS phone_verified_count')) {
        return {
          rows: [
            {
              total_leads: 9,
              phone_verified_count: 8,
              education_consent_count: 9,
              career_marketing_consent_count: 7,
              guardian_verified_or_adult_count: 7,
              eligible_for_crm_count: 6,
              crm_confirmed_count: 0,
              hot_leads: 4,
              hot_unprocessed_leads: 3,
              under18_pending_guardian: 2,
            },
          ],
        };
      }

      if (norm.includes('AS new_leads_in_range')) {
        return {
          rows: [
            {
              new_leads_in_range: 9,
              tier_hot: 4,
              tier_warm: 3,
              tier_nurture: 2,
              tier_unclassified: 0,
              grp_seed_under18: 2,
              grp_ausbildung_ready: 4,
              grp_university_18b: 2,
              grp_skilled_worker_18b: 1,
              grp_general_referral: 0,
              grp_unclassified: 0,
            },
          ],
        };
      }

      if (norm.includes('FROM admin_exam_drafts') && norm.includes('AS draft_cnt')) {
        return {
          rows: [
            {
              draft_cnt: 2,
              ai_checked_cnt: 1,
              approved_cnt: 1,
              rejected_cnt: 0,
              published_cnt: 0,
              stale_pending_cnt: 1,
            },
          ],
        };
      }

      if (norm.includes('AS published_lessons_cnt')) {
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

      if (norm.includes('AS published_questions_count')) {
        return {
          rows: [{ total_exams: 31, published_exams: 31, published_questions_count: 1678 }],
        };
      }

      if (norm.includes('AS audio_lessons_missing_fk')) {
        return {
          rows: [
            {
              total_lessons: 32,
              published_lessons: 32,
              draft_lessons: 0,
              archived_lessons: 0,
              audio_lessons_missing_fk: 22,
            },
          ],
        };
      }

      if (norm.includes('FROM assets a') && norm.includes('AS audio_missing_size_count')) {
        return {
          rows: [
            {
              total_audio_assets: 117,
              verified_audio_assets: 117,
              pending_audio_assets: 0,
              failed_or_missing_audio_assets: 0,
              audio_missing_size_count: 117,
              audio_with_size_count: 0,
              verified_audio_bytes: '0',
              orphan_audio_assets_count: 0,
            },
          ],
        };
      }

      if (norm.includes('FROM learning_goals WHERE is_active = true')) {
        return {
          rows: [
            { code: 'ausbildung', name: 'Du học nghề Đức' },
            { code: 'career_18b', name: 'Chương trình §18b' },
          ],
        };
      }

      if (norm.includes('FROM levels WHERE is_active = true')) {
        return {
          rows: [
            { code: 'B1', name: 'CEFR B1', rank_order: 3 },
            { code: 'B2', name: 'CEFR B2', rank_order: 4 },
          ],
        };
      }

      if (norm.includes('SELECT count(*)::int AS total') && norm.includes('FROM v_staff_learners lr')) {
        return { rows: [{ total: 1 }] };
      }

      if (norm.includes('SELECT count(*)::int AS total') && norm.includes('FROM leads ld')) {
        return { rows: [{ total: 0 }] };
      }

      return { rows: [] };
    });
  });

  it('Reorders 7 Dashboard Tabs along the business axis while locking 5-role RBAC scopes', () => {
    expect(ALL_DASHBOARD_TABS.map((t) => [t.key, t.label])).toEqual([
      ['overview', '01. Tổng quan'],
      ['growth', '02. Tăng trưởng'],
      ['learners', '03. Học viên'],
      ['engagement', '04. Hành vi học'],
      ['academic', '05. Học thuật'],
      ['content', '06. Học liệu'],
      ['operations', '07. Vận hành'],
    ]);

    expect(getVisibleDashboardTabs('admin').map((t) => t.key)).toEqual([
      'overview',
      'growth',
      'learners',
      'engagement',
      'academic',
      'content',
      'operations',
    ]);
    expect(getVisibleDashboardTabs('auditor').map((t) => t.key)).toHaveLength(7);

    // Teacher hides Growth, Learners & Operations 100%
    expect(getVisibleDashboardTabs('teacher').map((t) => t.key)).toEqual([
      'overview',
      'engagement',
      'academic',
      'content',
    ]);
    expect(resolveVisibleDashboardTab('growth', 'teacher')).toBe('overview');
    expect(resolveVisibleDashboardTab('learners', 'teacher')).toBe('overview');

    // Advisor & DPO see Overview -> Growth -> Learners in business order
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
  });

  it('Renders 4-tier Executive Growth Console cleanly on 01. Tổng quan and moves technical blocks to tabs 05/06/07', async () => {
    const adminData = await getDashboardKpiData({ range: '30d', actorRole: 'admin' });
    expect(adminData.executive.learningActiveUsers).toBe(48);
    expect(adminData.executive.newLearningUsers).toBe(31);
    expect(adminData.executive.returningLearningUsers).toBe(17);
    expect(adminData.executive.netConsentAsset).toBe(16); // 19 granted - 3 revoked
    expect(adminData.executive.hotUnprocessedLeads).toBe(3);
    expect(adminData.executive.highPotentialAusbildung18bCount).toBe(7);

    const overviewHtml = renderToStaticMarkup(
      <DashboardClient
        data={adminData}
        user={ADMIN_ROLE_DEFINITIONS.super_admin.defaultUser}
        initialTab="overview"
      />,
    );

    // Tier 0: Proposal V4.1 Benchmarks + Global CSV Export
    expect(overviewHtml).toContain('Mục tiêu Proposal V4.1 (60 ngày)');
    expect(overviewHtml).toContain('Visits / 2.000');
    expect(overviewHtml).toContain('Lead đủ ĐK / 160');
    expect(overviewHtml).toContain('Đề xuất bản');
    expect(overviewHtml).toContain('31/47');
    expect(overviewHtml).toContain('Cần đẩy mạnh');
    expect(overviewHtml).toContain('Xuất CSV');

    // Tier 1: 6 Business KPI Cards + Sparklines + drill-downs + honest LI-BIZ-01B placeholder
    expect(overviewHtml).toContain('Khách truy cập duy nhất');
    expect(overviewHtml).toContain('Người học hoạt động (Learning Active)');
    expect(overviewHtml).toContain('Mới: 31 · Quay lại: 17');
    expect(overviewHtml).toContain('Lead định danh');
    expect(overviewHtml).toContain('Lead đủ ĐK &amp; Hot Lead');
    expect(overviewHtml).toContain('Hot: 4 · Chờ xử lý: 6 · Chờ PH &lt;18: 2');
    expect(overviewHtml).toContain('Tài sản Consent ròng');
    expect(overviewHtml).toContain('+16');
    expect(overviewHtml).toContain('Cấp mới: +19 · Thu hồi: -3');
    expect(overviewHtml).toContain('Hiệu quả Chi phí &amp; Pipeline');
    expect(overviewHtml).toContain('Media CPL:');
    expect(overviewHtml).toContain('Pipeline Ước tính nội bộ:');

    // Tier 2: Trend switcher + Export CSV + Business Priorities ONLY (Zero IT/Metadata)
    expect(overviewHtml).toContain('Xuất CSV xu hướng');
    expect(overviewHtml).toContain('Ưu tiên Kinh doanh hôm nay');
    expect(overviewHtml).toContain('Hot Lead chưa xử lý');
    expect(overviewHtml).toContain('href="/leads?tier=hot"');
    expect(overviewHtml).toContain('Lead &lt;18 chờ phụ huynh');
    expect(overviewHtml).toContain('href="/leads?guardianStatus=pending"');
    expect(overviewHtml).toContain('Học viên đạt ≥65% tiềm năng Ausbildung/§18b');
    expect(overviewHtml).toContain('href="/students?minScore=65&amp;goalScope=ausbildung_18b"');

    // Zero IT/Metadata/Missing-results on 01. Tổng quan
    expect(overviewHtml).not.toContain('Mức độ sẵn sàng dữ liệu');
    expect(overviewHtml).not.toContain('Trạng thái hệ thống');
    expect(overviewHtml).not.toContain('Audio cần bổ sung metadata');
    expect(overviewHtml).not.toContain('Đề thi chờ xử lý');
    expect(overviewHtml).not.toContain('Bài thi thiếu kết quả');

    // Tier 3: Unique Cohort Funnel + 5 Lifecycle Groups + Top Content & Lead
    expect(overviewHtml).toContain('Phễu chuyển đổi Unique Cohort');
    expect(overviewHtml).toContain('Cơ cấu 5 nhóm Vòng đời');
    expect(overviewHtml).toContain('href="/leads?lifecycleGroup=ausbildung_ready"');
    expect(overviewHtml).toContain('Top nội dung/đề thi kéo tương tác &amp; Lead');
    expect(overviewHtml).toContain('Diktat A2: Alltag');
    expect(overviewHtml).toContain('ÖSD B1 Modelltest 01');
    expect(overviewHtml).toContain('5 Lead');

    // Technical & academic alerts belong strictly to specialist tabs (05 / 06 / 07)
    const academicHtml = renderToStaticMarkup(
      <DashboardClient
        data={adminData}
        user={ADMIN_ROLE_DEFINITIONS.super_admin.defaultUser}
        initialTab="academic"
      />,
    );
    expect(academicHtml).toContain('Lượt nộp thiếu kết quả');

    const contentHtml = renderToStaticMarkup(
      <DashboardClient
        data={adminData}
        user={ADMIN_ROLE_DEFINITIONS.super_admin.defaultUser}
        initialTab="content"
      />,
    );
    expect(contentHtml).toContain('117 tệp thiếu metadata byte');
    expect(contentHtml).toContain('Bản nháp chờ xử lý');

    const operationsHtml = renderToStaticMarkup(
      <DashboardClient
        data={adminData}
        user={ADMIN_ROLE_DEFINITIONS.super_admin.defaultUser}
        initialTab="operations"
      />,
    );
    expect(operationsHtml).toContain('Mức độ sẵn sàng dữ liệu (65 chỉ số)');
    expect(operationsHtml).toContain('PostgreSQL Database');
    expect(operationsHtml).toContain('Cloudflare R2 Storage');

    // Teacher workspace retains academic cards cleanly on teacher's overview (Zero-PII)
    const teacherData = await getDashboardKpiData({ range: '30d', actorRole: 'teacher' });
    const teacherHtml = renderToStaticMarkup(
      <DashboardClient
        data={teacherData}
        user={ADMIN_ROLE_DEFINITIONS.teacher.defaultUser}
        initialTab="overview"
      />,
    );
    expect(teacherHtml).toContain('Đề chờ kiểm duyệt');
    expect(teacherHtml).toContain('Học liệu cần rà soát');
    expect(teacherHtml).toContain('Bài thi đã nộp thiếu kết quả');
    expect(teacherHtml).not.toContain('Hot Lead chưa xử lý');
    expect(teacherHtml).not.toContain('href="/leads');
  });

  it('Preserves URL query filters on /leads and /students drill-down pages & APIs', async () => {
    const { default: AdminLeadsPage } = await import('../app/leads/page');
    const leadsElement = await AdminLeadsPage({
      searchParams: Promise.resolve({
        tier: 'hot',
        guardianStatus: 'pending',
        consentStatus: 'granted',
        lifecycleGroup: 'ausbildung_ready',
      }),
    });
    expect(leadsElement).toBeTruthy();

    const leadsQueryCall = capturedQueries.find(
      ({ sql }) => sql.includes('SELECT count(*)::int AS total') && sql.includes('FROM leads ld'),
    );
    const leadsSql = leadsQueryCall?.sql.replace(/\s+/g, ' ') ?? '';
    expect(leadsSql).toContain('COALESCE(ld.lifecycle_tier, ld.lead_temperature) =');
    expect(leadsSql).toContain("COALESCE(ld.lifecycle_group, 'unclassified') =");
    expect(leadsSql).toContain("COALESCE(g.verification_status, 'pending') = 'pending'");
    expect(leadsQueryCall?.params).toContain('hot');
    expect(leadsQueryCall?.params).toContain('ausbildung_ready');

    const leadsHtml = renderToStaticMarkup(
      <LeadsClient
        user={ADMIN_ROLE_DEFINITIONS.super_admin.defaultUser}
        initialFilters={{
          tier: 'hot',
          guardianStatus: 'pending',
          consentStatus: 'granted',
          lifecycleGroup: 'ausbildung_ready',
        }}
        initialData={{
          items: [],
          total: 0,
          totalCount: 0,
          page: 1,
          pageSize: 20,
          totalPages: 1,
          sourceMode: 'live',
          demoAvailable: false,
          auditLogs: [],
        }}
      />,
    );
    expect(leadsHtml).toContain('<option value="hot" selected="">');
    expect(leadsHtml).toContain('<option value="ausbildung_ready" selected="">');

    const { GET: getStudents } = await import('../app/api/v1/students/route');
    const studentRes = await getStudents(
      buildRoleRequest(
        'http://localhost:3001/api/v1/students?minScore=65&goalScope=ausbildung_18b',
        'admin',
      ),
    );
    expect(studentRes.status).toBe(200);

    const studentsQueryCall = capturedQueries.find(
      ({ sql }) =>
        sql.includes('SELECT count(*)::int AS total') && sql.includes('FROM v_staff_learners lr'),
    );
    const studentsSql = studentsQueryCall?.sql.replace(/\s+/g, ' ') ?? '';
    expect(studentsSql).toContain("IN ('ausbildung', 'career_18b')");
    expect(studentsSql).toContain('r_ms.percentage >= $');
    expect(studentsQueryCall?.params).toContain(65);

    const studentsHtml = renderToStaticMarkup(
      <StudentsClient
        userRole="admin"
        initialFilters={{ minScore: 65, goalScope: 'ausbildung_18b' }}
        initialData={{
          items: [],
          total: 0,
          page: 1,
          pageSize: 20,
          totalPages: 1,
          piiPolicy: 'admin_masked_default',
          goalOptions: [{ code: 'ausbildung', name: 'Du học nghề Đức' }],
          levelOptions: [{ code: 'B1', name: 'CEFR B1', rankOrder: 3 }],
        }}
      />,
    );
    expect(studentsHtml).toContain('<option value="ausbildung_18b_65" selected="">');
  });

  it('Exports CSV with UTF-8 BOM, Vietnamese support, formula neutralization, and strict Zero-PII for teacher / read-only auditor', async () => {
    expect(escapeCsvCell('=HYPERLINK("http://evil")')).toBe('"\'=HYPERLINK(""http://evil"")"');
    expect(escapeCsvCell('-12')).toBe('-12');
    expect(escapeCsvCell('Tiếng Đức, ÖSD')).toBe('"Tiếng Đức, ÖSD"');

    const teacherTableCsv = serializeRowsToCsv({
      actorRole: 'teacher',
      rows: [{ examTitle: 'Goethe B1', score: 78, phoneMasked: '090****123', leadTier: 'hot' }],
      columns: [
        { key: 'examTitle', header: 'Đề thi', value: (r) => r.examTitle },
        { key: 'score', header: 'Điểm', value: (r) => r.score },
        { key: 'phoneMasked', header: 'SĐT', piiSensitive: true, value: (r) => r.phoneMasked },
        { key: 'leadTier', header: 'Phân tầng Lead', value: (r) => r.leadTier },
      ],
    });
    expect(teacherTableCsv.startsWith(UTF8_BOM)).toBe(true);
    expect(teacherTableCsv).toContain('Đề thi,Điểm');
    expect(teacherTableCsv).not.toContain('SĐT');
    expect(teacherTableCsv).not.toContain('090****123');
    expect(teacherTableCsv).not.toContain('Lead');

    const adminData = await getDashboardKpiData({ range: '30d', actorRole: 'admin' });
    const adminCsv = buildExecutiveConsoleCsv(adminData, 'admin');
    expect(adminCsv.startsWith(UTF8_BOM)).toBe(true);
    expect(adminCsv).toContain('Visits / 2.000');
    expect(adminCsv).toContain('Tài sản Consent ròng');

    const auditorCsv = buildExecutiveConsoleCsv(adminData, 'auditor');
    expect(auditorCsv.startsWith(UTF8_BOM)).toBe(true);

    const teacherData = await getDashboardKpiData({ range: '30d', actorRole: 'teacher' });
    const teacherCsv = buildExecutiveConsoleCsv(teacherData, 'teacher');
    expect(teacherCsv.startsWith(UTF8_BOM)).toBe(true);
    expect(teacherCsv).not.toContain('identified_leads');
    expect(teacherCsv).not.toContain('net_consent_asset');
    expect(teacherCsv).not.toContain('Lead đủ ĐK');

    const trendCsv = buildTrendSeriesCsv({
      metricTitle: 'Người học hoạt động theo ngày',
      actorRole: 'auditor',
      points: [{ dateKey: '2026-12-16', fullLabel: '16/12/2026', value: 27, previousValue: 14 }],
    });
    expect(trendCsv.startsWith(UTF8_BOM)).toBe(true);
    expect(trendCsv).toContain('16/12/2026,Người học hoạt động theo ngày,27,14');
  });
});
