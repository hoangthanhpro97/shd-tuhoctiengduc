import { NextRequest } from 'next/server';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DashboardClient } from '../components/DashboardClient';
import { MissingResultsDrawer } from '../components/dashboard/MissingResultsDrawer';
import {
  CohortFunnelChart,
  DistributionBarChart,
  DonutChart,
  resolveTrendChartState,
  Sparkline,
  TrendComparisonChart,
} from '../components/ui/charts';
import {
  buildDailyTrendSeries,
  computePeriodComparison,
  DATA_READINESS_BREAKDOWN,
  getVisibleDashboardTabs,
  resolveVisibleDashboardTab,
} from '../lib/dashboard-analytics';
import { type AnyAdminRole } from '../lib/roles';
import { resetAdminEnvCacheForTests } from '../lib/server/env';
import { getDashboardKpiData } from '../lib/server/kpi-service';
import { ADMIN_SESSION_COOKIE, createAdminSessionToken } from '../lib/server/session-token';

vi.mock('server-only', () => ({}));
vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode; className?: string }) => (
    <a href={href} {...rest}>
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

describe('SHD Learning Intelligence Phase 1 (Executive Overview, SVG Charts & Action Center)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetAdminEnvCacheForTests();
    Reflect.set(process.env, 'NODE_ENV', 'test');
    process.env.DATABASE_URL = 'postgresql://shd_staff_api:pass@localhost:5432/testdb';
    process.env.ADMIN_SESSION_SECRET = 'phase1-unit-test-secret-minimum-32chars!';
    process.env.SHD_RUNTIME_STAGE = 'test';
    process.env.ALLOW_ADMIN_DEMO_LOGIN = 'false';
    process.env.SHD_DEMO_MODE = 'false';
    process.env.NEXT_PUBLIC_STUDENT_WEB_URL = 'https://tuhoctiengduc.shdeducation.vn';
  });

  it('Period Comparison: prevents divide-by-zero ("Kỳ nền mới"), disables delta on "all", and handles count & pct units', () => {
    expect(
      computePeriodComparison({ current: 9, previous: null, range: 'all', unit: 'count' }),
    ).toMatchObject({
      status: 'not_applicable',
      deltaValue: null,
      deltaPct: null,
      displayLabel: 'Toàn thời gian',
    });

    // Previous = 0, current > 0 -> new_baseline (NEVER Infinity% / NaN)
    const baseline = computePeriodComparison({
      current: 9,
      previous: 0,
      range: '30d',
      unit: 'count',
    });
    expect(baseline).toEqual({
      current: 9,
      previous: 0,
      status: 'new_baseline',
      deltaValue: 9,
      deltaPct: null,
      displayLabel: 'Kỳ nền mới',
    });

    expect(
      computePeriodComparison({ current: 0, previous: 0, range: '7d', unit: 'count' }),
    ).toMatchObject({
      status: 'flat',
      deltaValue: 0,
      deltaPct: 0,
    });

    expect(
      computePeriodComparison({ current: 6, previous: 3, range: '7d', unit: 'count' }),
    ).toMatchObject({
      status: 'up',
      deltaValue: 3,
      deltaPct: 100,
      displayLabel: '+3 (+100%) vs kỳ trước',
    });

    expect(
      computePeriodComparison({ current: 75, previous: 80, range: '30d', unit: 'pct' }),
    ).toMatchObject({
      status: 'down',
      deltaValue: -5,
      deltaPct: null,
      displayLabel: '-5 điểm % vs kỳ trước',
    });

    expect(
      computePeriodComparison({ current: null, previous: 20, range: '7d', unit: 'pct' }),
    ).toMatchObject({
      status: 'not_applicable',
      displayLabel: 'N/A',
    });
  });

  it('Daily Trend Builder: enforces Asia/Ho_Chi_Minh days, single-point insufficient state, and hides empty previous baseline', () => {
    const fixedNow = new Date('2026-12-09T10:00:00.000Z'); // 17:00 GMT+7 on Dec 9

    const sevenDaySeries = buildDailyTrendSeries({
      range: '7d',
      now: fixedNow,
      currentRows: [
        { day_vn: '2026-12-03', attempts: 3, unique_starters: 2 },
        { day_vn: '2026-12-09', attempts: 1, unique_starters: 1 },
      ],
      previousRows: [{ day_vn: '2026-11-30', attempts: 2, unique_starters: 1 }],
    });
    expect(sevenDaySeries).toHaveLength(7);
    expect(sevenDaySeries[0]).toMatchObject({
      dateKey: '2026-12-03',
      label: '03/12',
      attempts: 3,
      previousAttempts: 0,
    });
    expect(sevenDaySeries[4]).toMatchObject({
      dateKey: '2026-12-07',
      attempts: 0,
      previousAttempts: 2, // 2026-12-07 minus 7d = 2026-11-30
    });
    expect(sevenDaySeries[6]?.dateKey).toBe('2026-12-09');

    // Range = 'all' with single active day triggers insufficient_data cleanly
    const singleDaySeries = buildDailyTrendSeries({
      range: 'all',
      now: fixedNow,
      currentRows: [{ day_vn: '2026-12-03', attempts: 3, unique_starters: 2 }],
    });
    expect(singleDaySeries).toHaveLength(1);
    expect(
      resolveTrendChartState(
        singleDaySeries.map((pt) => ({
          key: pt.dateKey,
          label: pt.label,
          fullLabel: pt.fullLabel,
          value: pt.attempts,
        })),
      ),
    ).toBe('insufficient_data');
  });

  it('Native SVG Charts: renders ready, empty, loading, error, insufficient_data and integer Y-axis ticks cleanly', () => {
    const trendReadyHtml = renderToStaticMarkup(
      <TrendComparisonChart
        ariaLabel="Xu hướng thử nghiệm"
        metricLabel="Lượt thi"
        showPreviousSeries={true}
        points={[
          { key: '2026-12-01', label: '01/12', fullLabel: '01/12/2026', value: 0, previousValue: 1 },
          { key: '2026-12-02', label: '02/12', fullLabel: '02/12/2026', value: 3, previousValue: 2 },
        ]}
      />,
    );
    expect(trendReadyHtml).toContain('role="img"');
    expect(trendReadyHtml).toContain('aria-label="Xu hướng thử nghiệm"');
    expect(trendReadyHtml).toContain('stroke-dasharray="4 4"');
    // Integer ticks 0..3 (never 0.5 / 1.5 / 2.5)
    expect(trendReadyHtml).toContain('>0<');
    expect(trendReadyHtml).toContain('>1<');
    expect(trendReadyHtml).toContain('>2<');
    expect(trendReadyHtml).toContain('>3<');
    expect(trendReadyHtml).not.toContain('>1.5<');
    expect(trendReadyHtml).not.toContain('>2.5<');

    const trendSingleHtml = renderToStaticMarkup(
      <TrendComparisonChart
        ariaLabel="Xu hướng 1 điểm"
        metricLabel="Lượt thi"
        points={[{ key: '2026-12-03', label: '03/12', fullLabel: '03/12/2026', value: 3 }]}
      />,
    );
    expect(trendSingleHtml).toContain('Cỡ mẫu: 1 ngày');
    expect(trendSingleHtml).not.toContain('<svg');

    const emptyTrendHtml = renderToStaticMarkup(
      <TrendComparisonChart ariaLabel="Rỗng" metricLabel="Lượt thi" points={[]} />,
    );
    expect(emptyTrendHtml).toContain('Chưa có dữ liệu xu hướng');

    const loadingHtml = renderToStaticMarkup(
      <TrendComparisonChart ariaLabel="Đang tải" metricLabel="Lượt thi" points={[]} loading={true} />,
    );
    expect(loadingHtml).toContain('aria-busy="true"');

    const errorHtml = renderToStaticMarkup(
      <TrendComparisonChart ariaLabel="Lỗi" metricLabel="Lượt thi" points={[]} error="Lỗi SQL" />,
    );
    expect(errorHtml).toContain('role="alert"');
    expect(errorHtml).toContain('Lỗi SQL');

    const donutHtml = renderToStaticMarkup(
      <DonutChart
        ariaLabel="Phân bổ chứng chỉ"
        centerLabel="Tổng lượt thi"
        centerValue={9}
        slices={[
          { key: 'g-b1', label: 'Goethe B1', value: 4, color: '#DA2527' },
          { key: 'o-b2', label: 'ÖSD B2', value: 5, color: '#111827' },
        ]}
      />,
    );
    expect(donutHtml).toContain('Goethe B1');
    expect(donutHtml).toContain('ÖSD B2');
    expect(donutHtml).toContain('44%');
    expect(donutHtml).toContain('56%');

    const sparkHtml = renderToStaticMarkup(<Sparkline values={[1, 3, 2]} label="Spark" />);
    expect(sparkHtml).toContain('aria-label="Spark"');
    const sparkEmptyHtml = renderToStaticMarkup(<Sparkline values={[]} label="Spark Empty" />);
    expect(sparkEmptyHtml).toContain('stroke-dasharray="2 2"');
    const sparkSingleHtml = renderToStaticMarkup(<Sparkline values={[4]} label="Spark Single" />);
    expect(sparkSingleHtml).toContain('<circle');

    const donutEmptyHtml = renderToStaticMarkup(
      <DonutChart ariaLabel="Donut Rỗng" centerLabel="Tổng" centerValue={0} slices={[]} />,
    );
    expect(donutEmptyHtml).toContain('Chưa có phân bố dữ liệu');
    const donutLoadingHtml = renderToStaticMarkup(
      <DonutChart ariaLabel="Donut Tải" centerLabel="Tổng" centerValue={0} slices={[]} loading={true} />,
    );
    expect(donutLoadingHtml).toContain('aria-busy="true"');
    const donutErrorHtml = renderToStaticMarkup(
      <DonutChart ariaLabel="Donut Lỗi" centerLabel="Tổng" centerValue={0} slices={[]} error="Lỗi Donut" />,
    );
    expect(donutErrorHtml).toContain('Lỗi Donut');

    const funnelHtml = renderToStaticMarkup(
      <CohortFunnelChart
        ariaLabel="Phễu"
        steps={[
          { key: 's1', label: 'Bắt đầu thi', count: 4, displayValue: '100%', cohortConversionPct: 100 },
          { key: 's2', label: 'Nộp bài', count: 3, displayValue: '75%', cohortConversionPct: 75 },
          { key: 's5', label: 'CRM thật', count: null, displayValue: 'N/A', cohortConversionPct: null },
        ]}
      />,
    );
    expect(funnelHtml).toContain('Bắt đầu thi');
    expect(funnelHtml).toContain('75%');
    expect(funnelHtml).toContain('N/A');
    const funnelEmptyHtml = renderToStaticMarkup(<CohortFunnelChart ariaLabel="Phễu Rỗng" steps={[]} />);
    expect(funnelEmptyHtml).toContain('Chưa phát sinh dữ liệu phễu');
    const funnelErrorHtml = renderToStaticMarkup(
      <CohortFunnelChart ariaLabel="Phễu Lỗi" steps={[]} error="Lỗi Funnel" />,
    );
    expect(funnelErrorHtml).toContain('Lỗi Funnel');

    const distHtml = renderToStaticMarkup(
      <DistributionBarChart
        ariaLabel="Học liệu"
        items={[{ key: 'exams', label: 'Đề thi', value: 31, maxTarget: 47, color: '#DA2527' }]}
      />,
    );
    expect(distHtml).toContain('31');
    expect(distHtml).toContain('47');
    const distEmptyHtml = renderToStaticMarkup(
      <DistributionBarChart ariaLabel="Học liệu Rỗng" items={[]} />,
    );
    expect(distEmptyHtml).toContain('Chưa có dữ liệu phân bố');
    const distErrorHtml = renderToStaticMarkup(
      <DistributionBarChart ariaLabel="Học liệu Lỗi" items={[]} error="Lỗi Bar" />,
    );
    expect(distErrorHtml).toContain('Lỗi Bar');
  });

  it('RBAC & Tab Filtering: enforces strict zero-PII isolation for teacher across API, tabs, and Action Center', async () => {
    expect(getVisibleDashboardTabs('teacher').map((t) => t.key)).not.toContain('growth');
    expect(resolveVisibleDashboardTab('growth', 'teacher')).toBe('overview');
    expect(getVisibleDashboardTabs('admin')).toHaveLength(7);
    expect(DATA_READINESS_BREAKDOWN.available + DATA_READINESS_BREAKDOWN.partial + DATA_READINESS_BREAKDOWN.needTracking + DATA_READINESS_BREAKDOWN.blocked).toBe(65);

    mockQuery.mockImplementation(async (sql: string, params: unknown[] = []) => {
      if (sql.includes('FROM staff_users su')) {
        const staffId = String(params[0] ?? '');
        const roleMatch = /^staff-([a-z]+)-1$/.exec(staffId)?.[1] ?? 'teacher';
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
      if (sql.includes('AS missing_attempt_id')) {
        return {
          rows: [
            {
              missing_attempt_id: 'b3563338-520c-4992-8ab1-0990be5edf66',
              exam_code: 'goethe-b1-test-02',
              exam_slug: 'goethe-b1-test-02',
              exam_title: 'Goethe B1 Modelltest 02',
              standard_code: 'goethe',
              level_code: 'B1',
              mode: 'exam',
              section_filter: 'all',
              submission_type: 'manual',
              started_at: '2026-12-03T13:40:01.361Z',
              submitted_at: '2026-12-03T13:40:01.399Z',
              saved_answers_count: 0,
              total_missing_count: 5,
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
      return { rows: [] };
    });

    const { GET } = await import('../app/api/v1/dashboard/route');
    const teacherRes = await GET(
      buildRoleRequest('http://localhost:3001/api/v1/dashboard?range=90d', 'teacher'),
    );
    expect(teacherRes.status).toBe(200);
    const teacherPayload = (await teacherRes.json()) as Awaited<ReturnType<typeof getDashboardKpiData>>;

    expect(teacherPayload.filters.range).toBe('90d');
    expect(teacherPayload.conversion).toBeNull();
    expect(teacherPayload.executive.eligibleLeadsComparison).toBeNull();
    expect(teacherPayload.executive.actionItems.map((a) => a.id)).not.toContain(
      'leads-eligible-counseling',
    );
    expect(teacherPayload.executive.actionItems.map((a) => a.id)).toContain(
      'submitted-missing-results',
    );
    expect(teacherPayload.executive.actionItems.map((a) => a.id)).toContain(
      'audio-missing-metadata',
    );
    expect(teacherPayload.executive.openSubmittedMissingResultCount).toBe(5);
    expect(teacherPayload.operations.oneCenterCrm.status).toBe('not_configured');
    expect(teacherPayload.operations.studentWeb.status).toBe('configured');

    // Read-only MissingResultsDrawer renders non-PII attempt diagnostic cleanly
    const drawerHtml = renderToStaticMarkup(
      <MissingResultsDrawer
        open={true}
        items={teacherPayload.executive.missingResultAttempts}
        totalCount={5}
        onClose={vi.fn()}
      />,
    );
    expect(drawerHtml).toContain('goethe-b1-test-02');
    expect(drawerHtml).toContain('Nộp tức thì (0 câu trả lời)');
    expect(drawerHtml).toContain('38 ms');
    expect(drawerHtml).not.toContain('@');

    // Full 5-role RBAC checks (admin, teacher, advisor, dpo, auditor) on API & Dashboard UI
    const [adminRes, advisorRes, dpoRes, auditorRes] = await Promise.all([
      GET(buildRoleRequest('http://localhost:3001/api/v1/dashboard?range=all', 'admin')),
      GET(buildRoleRequest('http://localhost:3001/api/v1/dashboard?range=all', 'advisor')),
      GET(buildRoleRequest('http://localhost:3001/api/v1/dashboard?range=all', 'dpo')),
      GET(buildRoleRequest('http://localhost:3001/api/v1/dashboard?range=all', 'auditor')),
    ]);
    expect(adminRes.status).toBe(200);
    expect(advisorRes.status).toBe(200);
    expect(dpoRes.status).toBe(200);
    expect(auditorRes.status).toBe(200);

    const adminPayload = (await adminRes.json()) as Awaited<ReturnType<typeof getDashboardKpiData>>;
    const advisorPayload = (await advisorRes.json()) as Awaited<ReturnType<typeof getDashboardKpiData>>;
    const dpoPayload = (await dpoRes.json()) as Awaited<ReturnType<typeof getDashboardKpiData>>;
    const auditorPayload = (await auditorRes.json()) as Awaited<ReturnType<typeof getDashboardKpiData>>;

    expect(adminPayload.executive.actionItems.map((i) => i.id)).toEqual([
      'hot-leads-unprocessed',
      'under18-guardian-pending',
      'ausbildung-18b-potential',
    ]);
    expect(advisorPayload.conversion).not.toBeNull();
    expect(advisorPayload.operations.draftPipeline).toBeNull();
    expect(advisorPayload.executive.actionItems.map((i) => i.id)).toEqual([
      'hot-leads-unprocessed',
      'under18-guardian-pending',
      'ausbildung-18b-potential',
    ]);
    expect(dpoPayload.conversion).not.toBeNull();
    expect(dpoPayload.operations.draftPipeline).not.toBeNull();
    expect(dpoPayload.executive.actionItems.map((i) => i.id)).toEqual([
      'hot-leads-unprocessed',
      'under18-guardian-pending',
      'ausbildung-18b-potential',
    ]);
    expect(auditorPayload.conversion).not.toBeNull();
    expect(auditorPayload.operations.draftPipeline).not.toBeNull();
    expect(auditorPayload.executive.actionItems).toHaveLength(3);

    // Tab visibility & business order by canonical role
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

    // Data Readiness audit provenance snapshot moved to 07. Vận hành (`operations`), hidden on `01. Tổng quan` & DPO
    const adminOverviewHtml = renderToStaticMarkup(
      <DashboardClient
        data={adminPayload}
        user={{ email: 'admin@shd.edu.vn', name: 'Admin', role: 'admin' }}
      />,
    );
    expect(adminOverviewHtml).not.toContain('Mức độ sẵn sàng dữ liệu');

    const adminOpsUiHtml = renderToStaticMarkup(
      <DashboardClient
        data={adminPayload}
        user={{ email: 'admin@shd.edu.vn', name: 'Admin', role: 'admin' }}
        initialTab="operations"
      />,
    );
    expect(adminOpsUiHtml).toContain('Snapshot sau Phase 3 · LI-QA-01');
    expect(adminOpsUiHtml).toContain('40 chỉ số đã có dữ liệu đầy đủ');

    const dpoUiHtml = renderToStaticMarkup(
      <DashboardClient
        data={dpoPayload}
        user={{ email: 'dpo@shd.edu.vn', name: 'DPO', role: 'dpo' }}
      />,
    );
    expect(dpoUiHtml).toContain('Trung tâm giám sát tuân thủ');
    expect(dpoUiHtml).toContain('Tình trạng 6 chỉ số Consent');
    expect(dpoUiHtml).not.toContain('Mức độ sẵn sàng dữ liệu');
    expect(dpoUiHtml).not.toContain('Trạng thái hệ thống');
  });
});
