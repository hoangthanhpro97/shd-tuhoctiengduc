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

    mockAdminQuery.mockImplementation(async (sql: string) => {
      const normalized = sql.replace(/\s+/g, ' ').trim();
      if (normalized.includes('AS total_attempts')) {
        return {
          rows: [
            {
              total_attempts: 4,
              completed_attempts: 3,
              graded_count: 3,
              avg_percentage: '72.5',
              passed_count: 2,
            },
          ],
        };
      }
      if (normalized.includes('AS cnt FROM exam_attempts')) {
        return {
          rows: [
            { bucket: 'ÖSD B1', cnt: 2 },
            { bucket: 'ÖSD B2', cnt: 1 },
            { bucket: 'Goethe B1', cnt: 1 },
          ],
        };
      }
      if (normalized.includes('AS exam_count FROM exams')) {
        return {
          rows: [
            { bucket: 'ÖSD B1', exam_count: 15 },
            { bucket: 'ÖSD B2', exam_count: 6 },
            { bucket: 'Goethe B1', exam_count: 10 },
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
      if (normalized.includes('AS total_leads')) {
        return {
          rows: [
            {
              total_leads: 2,
              verified_leads: 2,
              valid_consent_leads: 1,
              hot_leads: 1,
              under18_pending_guardian: 1,
              synced_crm_count: 0,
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
    expect(data.academic.passRatePct).toBe(67);
    expect(data.academic.distribution.map((d) => d.label)).toEqual(['ÖSD B1', 'Goethe B1', 'ÖSD B2']);

    // Conversion matches DB (total_leads = 2, synced_crm_count = 0, NEVER 18 demo leads)
    expect(data.conversion?.totalLeads).toBe(2);
    expect(data.conversion?.syncedCrmCount).toBe(0);
    expect(data.conversion?.crmConversionRatePct).toBeNull();
    expect(data.conversion?.funnel[0]).toEqual({
      label: 'Bắt đầu làm bài (DB thật)',
      count: 4,
      conversionPct: 100,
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
    expect(adminJson.filters).toEqual({ range: '7d', standard: 'osd' });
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

  it('renders all 4 Dashboard blocks cleanly for admin and hides Lead/CRM conversion for teacher', async () => {
    const adminData = await getDashboardKpiData({ actorRole: 'admin' });
    const adminHtml = renderToStaticMarkup(
      <DashboardClient data={adminData} user={ADMIN_ROLE_DEFINITIONS.super_admin.defaultUser} />,
    );
    expect(adminHtml).toContain('M01.01');
    expect(adminHtml).toContain('M01.02');
    expect(adminHtml).toContain('M01.03');
    expect(adminHtml).toContain('Cảnh báo cần xử lý');
    expect(adminHtml).toContain('N/A');
    expect(adminHtml).toContain('osd-b1-lesen-q03');
    expect(adminHtml).toContain('href="/exams"');
    expect(adminHtml).toContain('href="/leads"');

    const teacherData = await getDashboardKpiData({ actorRole: 'teacher' });
    const teacherHtml = renderToStaticMarkup(
      <DashboardClient data={teacherData} user={ADMIN_ROLE_DEFINITIONS.teacher.defaultUser} />,
    );
    expect(teacherHtml).toContain('Số liệu chuyển đổi Lead/CRM được ẩn theo phân quyền RBAC');
    expect(teacherHtml).not.toContain('href="/leads"');
  });
});
