import { NextRequest } from 'next/server';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DashboardClient } from '../components/DashboardClient';
import { LearnerAnalyticsTab } from '../components/dashboard/LearnerAnalyticsTab';
import { LearningEngagementTab } from '../components/dashboard/LearningEngagementTab';
import {
  addDaysToVnDateKey,
  buildEngagementDailySeries,
  computeCohortRetentionMetrics,
  DATA_READINESS_BREAKDOWN,
  formatVnDateKey,
  getVisibleDashboardTabs,
  resolveEffectiveDataOrigin,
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
let simulateMissingAnalyticsViews = false;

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

describe('Phase 3: Learning Engagement Tab & Cohort Retention Analytics', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    capturedQueries.length = 0;
    simulateMissingAnalyticsViews = false;
    resetAdminEnvCacheForTests();
    Reflect.set(process.env, 'NODE_ENV', 'test');
    process.env.DATABASE_URL = 'postgresql://shd_staff_api:pass@localhost:5432/shd_test';
    process.env.ADMIN_SESSION_SECRET = 'phase03-engagement-unit-secret-32c!';
    process.env.PII_ENCRYPTION_KEY = 'phase03-engagement-pii-aes-256!!';
    process.env.SHD_RUNTIME_STAGE = 'demo';
    process.env.ALLOW_ADMIN_DEMO_LOGIN = 'false';

    const todayVn = formatVnDateKey(new Date());
    const d2DayVn = addDaysToVnDateKey(todayVn, -2);
    const d8DayVn = addDaysToVnDateKey(todayVn, -8);
    const d1FinishedTargetVn = addDaysToVnDateKey(todayVn, -1);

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

      if (
        simulateMissingAnalyticsViews &&
        (norm.includes('v_staff_learning_event_analytics') ||
          norm.includes('v_staff_audio_usage_summary'))
      ) {
        const missingErr = new Error('relation "v_staff_learning_event_analytics" does not exist');
        Reflect.set(missingErr, 'code', '42P01');
        throw missingErr;
      }

      if (norm.includes('FROM v_staff_visitor_analytics')) {
        if (norm.includes('AS total_visitors_all_time')) {
          return {
            rows: [
              {
                total_visitors_all_time: 10,
                visitors_in_period: 6,
                multi_day_visitors_in_period: 2,
                prev_visitors_in_period: 4,
              },
            ],
          };
        }
        return { rows: [{ day_vn: todayVn, visitors: 3 }] };
      }

      if (norm.includes('FROM v_staff_learners s_lr')) {
        if (norm.includes('AS active_learners_total')) {
          return {
            rows: [
              {
                active_learners_total: 8,
                anonymized_learners_total: 1,
                new_learners_in_period: 3,
                prev_new_learners_in_period: 2,
                otp_verified_active_total: 5,
                under18_active_total: 2,
                completed_profile_total: 6,
                incomplete_goal_or_level_total: 2,
              },
            ],
          };
        }
        if (norm.includes('AS new_learners')) {
          return { rows: [{ day_vn: todayVn, new_learners: 2 }] };
        }
        if (norm.includes('AS level_key')) {
          return { rows: [{ level_key: 'B1', cnt: 5 }] };
        }
        if (norm.includes('AS goal_key')) {
          return { rows: [{ goal_key: 'ausbildung', goal_label: 'Du học nghề Đức', cnt: 6 }] };
        }
        if (norm.includes('AS age_key')) {
          return { rows: [{ age_key: 'adult', cnt: 6 }] };
        }
        if (norm.includes('AS identified_with_attempts_count')) {
          return { rows: [{ identified_with_attempts_count: 5 }] };
        }
      }

      if (norm.includes('FROM v_staff_learning_event_analytics l_ev')) {
        if (norm.includes('AS total_events')) {
          return {
            rows: [
              {
                total_events: 16,
                learning_events_count: 14,
                dau_learning: 2,
                wau_learning: 3,
                mau_learning: 4,
                dau_platform: 3,
                wau_platform: 5,
                mau_platform: 6,
                activated_visitors_total: 3,
                weekly_visitor_active_days: 6,
              },
            ],
          };
        }
        if (norm.includes('AS actor_id')) {
          return {
            rows: [{ actor_id: 'lr-a', active_days_vn: [d8DayVn, d1FinishedTargetVn] }],
          };
        }
        if (norm.includes('AS active_days_vn')) {
          // Visitor A started D-8 and returned on D-1 (+7 => completed D7 cycle, excluding today)
          // Visitor B started D-2 and returned on D-1 (+1 => completed D1 cycle, excluding today), D30 has 0 eligible
          return {
            rows: [
              { visitor_id: 'vis-a', active_days_vn: [d8DayVn, d1FinishedTargetVn] },
              { visitor_id: 'vis-b', active_days_vn: [d2DayVn, d1FinishedTargetVn] },
            ],
          };
        }
      }

      if (norm.includes('FROM v_staff_audio_usage_summary e_aap')) {
        return { rows: [{ exam_audio_plays: 4 }] };
      }

      if (norm.includes('FROM exam_attempts e_ea')) {
        if (norm.includes('AS exam_started_cnt')) {
          return {
            rows: [
              {
                exam_started_cnt: 3,
                exam_completed_cnt: 2,
                exam_abandoned_cnt: 1,
                exam_unique_actors: 2,
                exam_avg_duration_min: '14.5',
              },
            ],
          };
        }
        if (norm.includes('AS hour_vn')) {
          return { rows: [{ hour_vn: 20, cnt: 2 }] };
        }
      }

      if (norm.includes('FROM v_staff_learning_event_analytics e_ev')) {
        if (norm.includes('FROM event_agg ea CROSS JOIN lesson_agg la')) {
          return {
            rows: [
              {
                total_events: 16,
                learning_sessions: 9,
                total_duration_sec: 1540,
                lessons_started: 6,
                lessons_completed: 4,
                diktat_completed: 2,
                audio_played: 3,
                explanation_viewed: 2,
                cta_clicked: 2,
              },
            ],
          };
        }
        if (norm.includes('AS learning_sessions') && norm.includes('se.created_at < $2')) {
          return {
            rows: [
              {
                learning_sessions: 5,
                total_duration_sec: 720,
                lessons_started: 3,
                audio_played: 1,
                diktat_completed: 1,
              },
            ],
          };
        }
        if (norm.includes('AS feature_key')) {
          return {
            rows: [
              { feature_key: 'diktat', total_events: 4, unique_actors: 2 },
              { feature_key: 'hoeren', total_events: 3, unique_actors: 2 },
              { feature_key: 'schreiben', total_events: 2, unique_actors: 1 },
            ],
          };
        }
        if (norm.includes('AS active_minutes')) {
          return {
            rows: [{ day_vn: todayVn, sessions: 5, active_minutes: 25 }],
          };
        }
        if (norm.includes('AS hour_vn')) {
          return { rows: [{ hour_vn: 20, cnt: 8 }] };
        }
        if (norm.includes('AS repeat_actors_cnt')) {
          return { rows: [{ repeat_actors_cnt: 2 }] };
        }
        if (norm.includes('e_ev.exam_slug AS slug')) {
          return {
            rows: [
              {
                slug: 'diktat-a1-begrussung',
                lesson_type: 'diktat',
                started_cnt: 3,
                completed_cnt: 2,
              },
              {
                slug: 'hoeren-a2-alltag',
                lesson_type: 'hoeren',
                started_cnt: 8,
                completed_cnt: 3,
              },
            ],
          };
        }
      }

      if (norm.includes('AS cohort_unique_starters_window')) {
        return {
          rows: [
            {
              cohort_unique_starters_window: 2,
              submitted_missing_results_in_range: 0,
              published_exams_filtered: 31,
            },
          ],
        };
      }

      if (norm.includes('FROM admin_demo_leads')) {
        return { rows: [{ cnt: 0 }] };
      }

      return { rows: [] };
    });
  });

  it('excludes unfinished today (GMT+7) from D1/D7/D30 Cohort Retention and enforces production data_origin lock', () => {
    const fixedNow = new Date('2026-12-10T05:00:00.000Z'); // VN date: 2026-12-10 (unfinished), last completed day = 2026-12-09
    const summary = computeCohortRetentionMetrics(
      [
        // Started 2026-12-02, returned on completed day 2026-12-09 (D7 completed!)
        { visitor_id: 'v1', active_days_vn: ['2026-12-02', '2026-12-09'] },
        // Started 2026-12-08, returned on completed day 2026-12-09 (D1 completed!)
        { visitor_id: 'v2', active_days_vn: ['2026-12-08', '2026-12-09'] },
        // Started 2026-12-09 -> D1 target is 2026-12-10 (unfinished today!) => MUST be excluded from D1 denominator
        { visitor_id: 'v3', active_days_vn: ['2026-12-09'] },
        // Started 2026-12-10 (today) => MUST be excluded
        { visitor_id: 'v4', active_days_vn: ['2026-12-10'] },
      ],
      fixedNow,
      { scope: 'visitor', scopeLabel: 'Visitor ẩn danh' },
    );

    expect(summary.excludedTodayVn).toBe('2026-12-10');
    expect(summary.observationEndDayVn).toBe('2026-12-09');
    expect(summary.d1).toMatchObject({
      eligibleCohortSize: 2, // v1 + v2 only; v3 (yesterday -> today unfinished) excluded!
      retainedCount: 1, // v2 retained on 2026-12-09
      ratePct: 50,
      status: 'ready',
    });
    expect(summary.d7).toMatchObject({
      eligibleCohortSize: 1, // v1 only
      retainedCount: 1,
      ratePct: 100,
      status: 'ready',
    });
    expect(summary.d30).toMatchObject({
      eligibleCohortSize: 0,
      retainedCount: 0,
      ratePct: null,
      status: 'insufficient_observation',
      displayLabel: 'Chưa đủ chu kỳ quan sát',
    });

    // Production stage strictly locks data_origin to 'production' regardless of query parameter
    expect(resolveEffectiveDataOrigin('demo', 'production')).toBe('production');
    expect(resolveEffectiveDataOrigin('test', 'production')).toBe('production');
    expect(resolveEffectiveDataOrigin('legacy_unclassified', 'production')).toBe('production');
    expect(resolveEffectiveDataOrigin(null, 'demo')).toBe('demo');
    expect(resolveEffectiveDataOrigin('legacy_unclassified', 'demo')).toBe('legacy_unclassified');
    expect(
      DATA_READINESS_BREAKDOWN.available +
        DATA_READINESS_BREAKDOWN.partial +
        DATA_READINESS_BREAKDOWN.needTracking +
        DATA_READINESS_BREAKDOWN.blocked,
    ).toBe(65);
    expect(DATA_READINESS_BREAKDOWN.available).toBe(40);

    const daily = buildEngagementDailySeries({
      range: '7d',
      currentRows: [{ day_vn: '2026-12-10', sessions: 5, active_minutes: 25 }],
      previousRows: [{ day_vn: '2026-12-03', sessions: 2, active_minutes: 10 }],
      now: fixedNow,
    });
    expect(daily).toHaveLength(7);
    expect(daily[6]).toMatchObject({
      dateKey: '2026-12-10',
      sessions: 5,
      activeMinutes: 25,
      previousSessions: 2,
      previousActiveMinutes: 10,
    });
  });

  it('enforces 5-role RBAC across API payload, tabs and never queries raw PII/forbidden base tables', async () => {
    const { GET } = await import('../app/api/v1/dashboard/route');

    const [adminRes, teacherRes, advisorRes, dpoRes, auditorRes] = await Promise.all([
      GET(buildRoleRequest('http://localhost:3001/api/v1/dashboard?range=30d', 'admin')),
      GET(buildRoleRequest('http://localhost:3001/api/v1/dashboard?range=30d', 'teacher')),
      GET(buildRoleRequest('http://localhost:3001/api/v1/dashboard?range=30d', 'advisor')),
      GET(buildRoleRequest('http://localhost:3001/api/v1/dashboard?range=30d', 'dpo')),
      GET(buildRoleRequest('http://localhost:3001/api/v1/dashboard?range=30d', 'auditor')),
    ]);

    expect(adminRes.status).toBe(200);
    expect(teacherRes.status).toBe(200);
    expect(advisorRes.status).toBe(200);
    expect(dpoRes.status).toBe(200);
    expect(auditorRes.status).toBe(200);

    const adminData = (await adminRes.json()) as DashboardKpiData;
    const teacherData = (await teacherRes.json()) as DashboardKpiData;
    const advisorData = (await advisorRes.json()) as DashboardKpiData;
    const dpoData = (await dpoRes.json()) as DashboardKpiData;
    const auditorData = (await auditorRes.json()) as DashboardKpiData;

    // Role gating for engagementAnalytics & learnerAnalytics
    expect(adminData.engagementAnalytics).not.toBeNull();
    expect(teacherData.engagementAnalytics).not.toBeNull();
    expect(auditorData.engagementAnalytics).not.toBeNull();
    expect(advisorData.engagementAnalytics).toBeNull();
    expect(dpoData.engagementAnalytics).toBeNull();

    expect(teacherData.learnerAnalytics).toBeNull();
    expect(teacherData.conversion).toBeNull();
    expect(adminData.learnerAnalytics?.platformActivity?.hasEvents).toBe(true);
    expect(adminData.learnerAnalytics?.platformActivity?.learningDau).toBe(2);
    expect(adminData.learnerAnalytics?.platformActivity?.learningWau).toBe(3);
    expect(adminData.learnerAnalytics?.platformActivity?.learningMau).toBe(4);
    expect(adminData.learnerAnalytics?.platformActivity?.platformDau).toBe(3);
    expect(adminData.learnerAnalytics?.platformActivity?.platformWau).toBe(5);
    expect(adminData.learnerAnalytics?.platformActivity?.platformMau).toBe(6);
    expect(adminData.learnerAnalytics?.platformActivity?.dau).toBe(2);
    expect(adminData.learnerAnalytics?.platformActivity?.wau).toBe(3);
    expect(adminData.learnerAnalytics?.platformActivity?.mau).toBe(4);
    expect(adminData.learnerAnalytics?.retention?.d30.displayLabel).toBe(
      'Chưa đủ chu kỳ quan sát',
    );
    expect(adminData.learnerAnalytics?.learnerRetention?.scope).toBe('identified_learner');

    // Engagement metrics parity
    expect(adminData.engagementAnalytics).toMatchObject({
      learningEventViewAvailable: true,
      audioViewAvailable: true,
      hasEvents: true,
      totalLearningSessions: 9,
      totalActiveDurationSec: 1540,
      lessonsStartedCount: 6,
      lessonsCompletedCount: 4,
      audioPlaysCount: 7, // 3 self-study + 4 exam audio plays
      selfStudyAudioPlaysCount: 3,
      examAudioPlaysCount: 4,
      diktatCompletedCount: 2,
    });
    expect(adminData.engagementAnalytics?.featureUsage).toHaveLength(7);
    expect(adminData.engagementAnalytics?.hourlyDistribution).toHaveLength(24);
    expect(adminData.engagementAnalytics?.peakStudyHourLabel).toContain('20h');
    expect(adminData.engagementAnalytics?.lessonDropOffs[0]).toMatchObject({
      slug: 'diktat-a1-begrussung',
      isSmallSample: true,
    });

    // Security check: ZERO direct queries against restricted tables
    const sqlTexts = capturedQueries.map((q) => q.sql.toLowerCase());
    expect(sqlTexts.some((s) => /\bfrom\s+(?:public\.)?learning_events\b/.test(s))).toBe(false);
    expect(sqlTexts.some((s) => /\bfrom\s+(?:public\.)?visitors\b/.test(s))).toBe(false);
    expect(sqlTexts.some((s) => /\bfrom\s+(?:public\.)?attempt_audio_plays\b/.test(s))).toBe(
      false,
    );
    expect(sqlTexts.some((s) => /\bfrom\s+(?:public\.)?learners\b/.test(s))).toBe(false);
    expect(sqlTexts.some((s) => /\bfrom\s+(?:public\.)?answer_keys\b/.test(s))).toBe(false);

    // Tab visibility rules
    expect(getVisibleDashboardTabs('advisor').map((t) => t.key)).not.toContain('engagement');
    expect(getVisibleDashboardTabs('dpo').map((t) => t.key)).not.toContain('engagement');
    expect(getVisibleDashboardTabs('teacher').map((t) => t.key)).toContain('engagement');

    // Render Engagement tab & upgraded Learner Retention tab cleanly
    const engagementHtml = renderToStaticMarkup(
      <LearningEngagementTab analytics={adminData.engagementAnalytics} range="30d" />,
    );
    expect(engagementHtml).toContain('Tổng phiên học tập');
    expect(engagementHtml).toContain('Online Test');
    expect(engagementHtml).toContain('Shadowing');
    expect(engagementHtml).toContain('Mẫu nhỏ (&lt;5)');
    expect(engagementHtml).toContain('Giờ cao điểm: 20h');
    expect(engagementHtml).toContain('fill="#DA2527"');
    expect(engagementHtml).not.toContain('v_staff_learning_event_analytics');

    const auditorHtml = renderToStaticMarkup(
      <DashboardClient
        data={auditorData}
        user={{ email: 'auditor@shd.edu.vn', name: 'Auditor', role: 'auditor' }}
        initialTab="engagement"
      />,
    );
    expect(auditorHtml).toContain('Chế độ chỉ đọc');
    expect(auditorHtml).not.toContain('href="/lessons"');

    const learnersHtml = renderToStaticMarkup(
      <LearnerAnalyticsTab analytics={adminData.learnerAnalytics} range="30d" isTeacher={false} />,
    );
    expect(learnersHtml).toContain('Event Tracking thật');
    expect(learnersHtml).toContain('DAU 2 · WAU 3 · MAU 4');
    expect(learnersHtml).toContain('Khách nền tảng: 3/5/6');
    expect(learnersHtml).toContain('Visitor ẩn danh');
    expect(learnersHtml).toContain('Học viên định danh');
    expect(learnersHtml).toContain('Chưa đủ chu kỳ quan sát');
  });

  it('degrades gracefully with 42P01 missing Phase 2 analytics views (returns N/A instead of HTTP 500)', async () => {
    simulateMissingAnalyticsViews = true;
    const { GET } = await import('../app/api/v1/dashboard/route');
    const res = await GET(
      buildRoleRequest('http://localhost:3001/api/v1/dashboard?range=30d', 'admin'),
    );
    expect(res.status).toBe(200);
    const data = (await res.json()) as DashboardKpiData;
    expect(data.engagementAnalytics?.learningEventViewAvailable).toBe(false);
    expect(data.engagementAnalytics?.audioViewAvailable).toBe(false);
    expect(data.learnerAnalytics?.platformActivity?.hasEvents).toBe(false);

    const html = renderToStaticMarkup(
      <LearningEngagementTab analytics={data.engagementAnalytics} range="30d" />,
    );
    expect(html).toContain('N/A');
  });

  it('degrades gracefully on SQLSTATE 42703 (pre-0046 DB) and strictly locks dataOrigin=production in production stage', async () => {
    const baseImpl = mockQuery.getMockImplementation()!;
    mockQuery.mockImplementation(async (sql: string, params: unknown[] = []) => {
      if (sql.includes('v_staff_learning_event_analytics')) {
        const missingColErr = new Error('column l_ev.data_origin does not exist');
        Reflect.set(missingColErr, 'code', '42703');
        throw missingColErr;
      }
      return baseImpl(sql, params);
    });

    const { GET } = await import('../app/api/v1/dashboard/route');
    const pre0046Res = await GET(
      buildRoleRequest('http://localhost:3001/api/v1/dashboard?range=30d', 'admin'),
    );
    expect(pre0046Res.status).toBe(200);
    const pre0046Data = (await pre0046Res.json()) as DashboardKpiData;
    expect(pre0046Data.engagementAnalytics?.learningEventViewAvailable).toBe(false);
    expect(pre0046Data.learnerAnalytics?.learningEventViewAvailable).toBe(false);

    // Production stage lock check
    mockQuery.mockImplementation(baseImpl);
    capturedQueries.length = 0;
    process.env.SHD_RUNTIME_STAGE = 'production';
    process.env.ADMIN_SESSION_SECRET = 'prod-strong-session-secret-min-32-characters!!';
    resetAdminEnvCacheForTests();

    const prodRes = await GET(
      buildRoleRequest('http://localhost:3001/api/v1/dashboard?range=30d&dataOrigin=demo', 'admin'),
    );
    expect(prodRes.status).toBe(200);
    const prodData = (await prodRes.json()) as DashboardKpiData;
    expect(prodData.filters.dataOrigin).toBe('production');
    const eventQueries = capturedQueries.filter((q) =>
      q.sql.includes('v_staff_learning_event_analytics'),
    );
    expect(eventQueries.length).toBeGreaterThan(0);
    for (const q of eventQueries) {
      expect(q.params).toContain('production');
      expect(q.params).not.toContain('demo');
    }
  });
});
