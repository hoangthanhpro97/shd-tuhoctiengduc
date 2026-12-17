import { NextRequest } from 'next/server';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ContentIntelligenceTab } from '../components/dashboard/ContentIntelligenceTab';
import { GrowthAnalyticsTab } from '../components/dashboard/GrowthAnalyticsTab';
import { LearnerAnalyticsTab } from '../components/dashboard/LearnerAnalyticsTab';
import { computeProfileRichness, evaluatePqlCandidate } from '../lib/pql-scoring';
import type { AnyAdminRole } from '../lib/roles';
import { resetAdminEnvCacheForTests } from '../lib/server/env';
import type { ContentIntelligenceData, GrowthAnalyticsData, LearnerAnalyticsData } from '../lib/server/kpi-service';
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

function makeAdminRequest(url: string, method: string, role: AnyAdminRole, body?: unknown): NextRequest {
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
      ...(body ? { 'content-type': 'application/json' } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
}

describe('LI-BIZ-01B — Explainable PQL, 3-Tier CPL Cost Ledger RBAC & UI Rendering', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetAdminEnvCacheForTests();
    process.env.DATABASE_URL = 'postgresql://shd_staff_api:pass@localhost:5432/testdb';
    process.env.ADMIN_SESSION_SECRET = 'li-biz-01b-test-secret-32chars!!';
    process.env.PII_ENCRYPTION_KEY = 'li-biz-01b-pii-aes-256-test-key!';
    process.env.SHD_RUNTIME_STAGE = 'test';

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
      if (norm.includes('FROM marketing_cost_ledger') && norm.includes('WHERE id = $1')) {
        return {
          rows: [
            {
              id: String(params[0]),
              period_month: '2026-12',
              period_start: '2026-12-01',
              period_end: '2026-12-31',
              data_origin: 'test',
              cost_category: 'media_ads',
              channel_group: 'paid_ads',
              utm_campaign: 'fb_ausbildung_b1',
              utm_source: 'facebook',
              title: 'FB Ads B1',
              amount_vnd: 12000000,
              notes: null,
              created_by: 'admin@shd.edu.vn',
              updated_by: 'admin@shd.edu.vn',
              created_at: new Date().toISOString(),
              updated_at: new Date().toISOString(),
            },
          ],
        };
      }
      if (norm.includes('FROM marketing_cost_ledger')) {
        return {
          rows: [
            {
              id: '11111111-1111-4111-8111-111111111111',
              period_month: '2026-12',
              period_start: '2026-12-01',
              period_end: '2026-12-31',
              data_origin: 'test',
              cost_category: 'media_ads',
              channel_group: 'paid_ads',
              utm_campaign: 'fb_ausbildung_b1',
              utm_source: 'facebook',
              title: 'FB Ads B1',
              amount_vnd: 12000000,
              notes: null,
              created_by: 'admin@shd.edu.vn',
              updated_by: 'admin@shd.edu.vn',
              created_at: new Date().toISOString(),
              updated_at: new Date().toISOString(),
            },
          ],
        };
      }
      if (norm.includes('upsert_marketing_cost_entry')) {
        return {
          rows: [
            {
              id: String(params[0] ?? '22222222-2222-4222-8222-222222222222'),
              period_month: params[1],
              period_start: '2026-12-01',
              period_end: '2026-12-31',
              data_origin: params[2],
              cost_category: params[3],
              channel_group: params[4],
              utm_campaign: params[5],
              utm_source: params[6],
              title: params[7],
              amount_vnd: params[8],
              notes: params[9],
              created_by: params[10],
              updated_by: params[10],
              created_at: new Date().toISOString(),
              updated_at: new Date().toISOString(),
            },
          ],
        };
      }
      if (norm.includes('delete_marketing_cost_entry')) {
        return { rows: [{ delete_marketing_cost_entry: true }] };
      }
      if (norm.includes('INSERT INTO admin_audit_logs')) {
        return {
          rows: [
            {
              id: 'audit-1',
              actor_email: params[0],
              actor_role: params[1],
              action: params[2],
              target_type: params[3],
              target_id: params[4],
              metadata: {},
              created_at: new Date().toISOString(),
            },
          ],
        };
      }
      return { rows: [] };
    });
  });

  it('scores 4-layer profile richness and classifies all 4 explainable PQL segments accurately', () => {
    const rich4 = computeProfileRichness({
      learnerId: 'lr-1',
      ageGroup: 'university',
      isUnder18: false,
      hasVerifiedPhone: true,
      lifecycleGroup: 'ausbildung_ready',
      learningGoalCode: 'ausbildung',
      completedAttemptsCount: 2,
      latestScorePercent: 72,
      totalAttemptsCount: 3,
    });
    expect(rich4.filledLayers).toBe(4);
    expect(rich4.richnessPercent).toBe(100);

    const b1Ready = evaluatePqlCandidate({
      learnerId: 'lr-b1',
      ageGroup: 'university',
      isUnder18: false,
      hasVerifiedPhone: true,
      lifecycleGroup: 'ausbildung_ready',
      learningGoalCode: 'ausbildung',
      latestLevelCode: 'B1',
      latestScorePercent: 74,
      lesenScorePercent: 76,
      hoerenScorePercent: 72,
      completedAttemptsCount: 1,
      totalAttemptsCount: 2,
      marketingOptIn: true,
    });
    expect(b1Ready.segment).toBe('b1_ready_ausbildung_18b');
    expect(b1Ready.isHotPql).toBe(true);
    expect(b1Ready.recommendedProgram).toContain('Du học nghề / §18b');

    const skillGap = evaluatePqlCandidate({
      learnerId: 'lr-gap',
      ageGroup: 'worker',
      isUnder18: false,
      hasVerifiedPhone: true,
      lifecycleGroup: 'skilled_worker_18b',
      learningGoalCode: 'certificate',
      latestLevelCode: 'A2',
      latestScorePercent: 58,
      lesenScorePercent: 80,
      hoerenScorePercent: 36,
      completedAttemptsCount: 1,
      totalAttemptsCount: 2,
    });
    expect(skillGap.segment).toBe('skill_gap_intensive');
    expect(skillGap.reasons.join(' ')).toContain('Lệch 44 điểm');

    const urgent = evaluatePqlCandidate({
      learnerId: 'lr-urgent',
      ageGroup: 'university',
      isUnder18: false,
      hasVerifiedPhone: true,
      learningGoalCode: 'intensive',
      examTimeline: '1m',
      latestLevelCode: 'A2',
      latestScorePercent: 55,
      completedAttemptsCount: 1,
      totalAttemptsCount: 2,
    });
    expect(urgent.segment).toBe('urgent_sprint_prep');

    const dropoff = evaluatePqlCandidate({
      learnerId: 'lr-drop',
      ageGroup: 'university',
      isUnder18: false,
      hasVerifiedPhone: true,
      learningGoalCode: 'certificate',
      latestLevelCode: 'A1',
      latestScorePercent: 38,
      dropoffAttemptsCount: 2,
      completedAttemptsCount: 1,
      totalAttemptsCount: 3,
      daysSinceLastActive: 10,
    });
    expect(dropoff.segment).toBe('dropoff_teacher_guided');

    // Minor <18 must never become Hot commercial PQL
    const minorB1 = evaluatePqlCandidate({
      learnerId: 'lr-minor',
      ageGroup: 'student_under18',
      isUnder18: true,
      lifecycleGroup: 'seed_under18',
      latestLevelCode: 'B1',
      latestScorePercent: 85,
      completedAttemptsCount: 1,
      totalAttemptsCount: 2,
    });
    expect(minorB1.isHotPql).toBe(false);
    expect(minorB1.estimatedValueVnd).toBe(0);
  });

  it('enforces INV-34 & strict RBAC on Cost Ledger APIs (admin CRUD + audit; auditor read-only 403; teacher blocked 403)', async () => {
    const { GET, POST } = await import('../app/api/v1/marketing/costs/route');
    const { PATCH, DELETE } = await import('../app/api/v1/marketing/costs/[id]/route');

    // Teacher blocked on ALL read & write routes (403)
    const teacherGet = await GET(makeAdminRequest('http://localhost:3001/api/v1/marketing/costs', 'GET', 'teacher'));
    expect(teacherGet.status).toBe(403);
    const teacherPost = await POST(
      makeAdminRequest('http://localhost:3001/api/v1/marketing/costs', 'POST', 'teacher', {
        periodMonth: '2026-12',
        costCategory: 'media_ads',
        title: 'Blocked',
        amountVnd: 100000,
      }),
    );
    expect(teacherPost.status).toBe(403);

    // Auditor allowed to GET (200), strictly blocked 403 on POST/PATCH/DELETE
    const auditorGet = await GET(makeAdminRequest('http://localhost:3001/api/v1/marketing/costs', 'GET', 'auditor'));
    expect(auditorGet.status).toBe(200);
    const auditorPost = await POST(
      makeAdminRequest('http://localhost:3001/api/v1/marketing/costs', 'POST', 'auditor', {
        periodMonth: '2026-12',
        costCategory: 'media_ads',
        title: 'Audit blocked',
        amountVnd: 500000,
      }),
    );
    expect(auditorPost.status).toBe(403);

    const id = '11111111-1111-4111-8111-111111111111';
    const auditorPatch = await PATCH(
      makeAdminRequest(`http://localhost:3001/api/v1/marketing/costs/${id}`, 'PATCH', 'auditor', {
        periodMonth: '2026-12',
        costCategory: 'media_ads',
        title: 'Blocked edit',
        amountVnd: 500000,
      }),
      { params: Promise.resolve({ id }) },
    );
    expect(auditorPatch.status).toBe(403);

    const auditorDelete = await DELETE(
      makeAdminRequest(`http://localhost:3001/api/v1/marketing/costs/${id}`, 'DELETE', 'auditor'),
      { params: Promise.resolve({ id }) },
    );
    expect(auditorDelete.status).toBe(403);

    // Admin CRUD succeeds via SECURITY DEFINER RPC + writes audit log
    const adminPost = await POST(
      makeAdminRequest('http://localhost:3001/api/v1/marketing/costs', 'POST', 'admin', {
        periodMonth: '2026-12',
        dataOrigin: 'test',
        costCategory: 'media_ads',
        channelGroup: 'paid_ads',
        utmCampaign: 'fb_ausbildung_b1',
        title: 'FB Ads B1',
        amountVnd: 12000000,
      }),
    );
    expect(adminPost.status).toBe(201);
    expect(mockQuery).toHaveBeenCalledWith(
      expect.stringContaining('upsert_marketing_cost_entry'),
      expect.any(Array),
    );
    expect(mockQuery).toHaveBeenCalledWith(
      expect.stringContaining('INSERT INTO admin_audit_logs'),
      expect.arrayContaining(['CREATE_MARKETING_COST']),
    );

    const adminDelete = await DELETE(
      makeAdminRequest(`http://localhost:3001/api/v1/marketing/costs/${id}`, 'DELETE', 'admin'),
      { params: Promise.resolve({ id }) },
    );
    expect(adminDelete.status).toBe(200);
    expect(mockQuery).toHaveBeenCalledWith(
      expect.stringContaining('INSERT INTO admin_audit_logs'),
      expect.arrayContaining(['DELETE_MARKETING_COST']),
    );
  });

  it('renders Growth Organic/Paid split, 3-Tier CPL, Campaign Scorecard, Learner PQL and Content Leaderboard UI cleanly', () => {
    const mockGrowth: GrowthAnalyticsData = {
      totalLeads: 10,
      newLeadsInPeriod: 10,
      newLeadsComparison: { current: 10, previous: null, status: 'new_baseline', deltaValue: null, deltaPct: null, displayLabel: 'Kỳ nền mới' },
      phoneVerifiedCount: 9,
      phoneVerifiedRatePct: 90,
      phoneVerifiedComparison: { current: 9, previous: null, status: 'new_baseline', deltaValue: null, deltaPct: null, displayLabel: 'Kỳ nền mới' },
      educationConsentCount: 10,
      careerMarketingConsentCount: 8,
      guardianVerifiedOrAdultCount: 10,
      eligibleForCrmCount: 8,
      eligibleLeadsComparison: { current: 8, previous: null, status: 'new_baseline', deltaValue: null, deltaPct: null, displayLabel: 'Kỳ nền mới' },
      under18PendingGuardianCount: 0,
      marketingOptOutCount: 0,
      careerConsentRevokedCount: 0,
      revocationOrOptOutCount: 0,
      revocationOrOptOutRatePct: 0,
      crmConfigured: false,
      crmConfirmedCount: null,
      crmSyncRatePct: null,
      crmStatusLabel: 'N/A',
      funnel: [],
      dailyTrend: [],
      hasPreviousTrendData: false,
      lifecycleGroups: [],
      leadTiers: [],
      examTimelines: [],
      leadSignals: [],
      totalLeadSignalsCount: 0,
      attributionAndCost: {
        organicPaidBreakdown: {
          organic: { key: 'organic', label: 'Tự nhiên', visitorsCount: 20, activatedVisitorsCount: 14, activationRatePct: 70, leadsCount: 4, eligibleLeadsCount: 3, hotPqlCount: 2, leadConversionRatePct: 20 },
          paid: { key: 'paid', label: 'Trả phí', visitorsCount: 40, activatedVisitorsCount: 24, activationRatePct: 60, leadsCount: 6, eligibleLeadsCount: 5, hotPqlCount: 3, leadConversionRatePct: 15 },
        },
        channelGroupBreakdown: [],
        deviceBreakdown: [],
        sessionDepth: { totalSessions: 25, avgPagesPerSession: 2.8, organicPagesPerSession: 3.1, paidPagesPerSession: 2.5 },
        dailyChannelTrend: [{ dayVn: '2026-12-17', label: '17/12', organicVisitors: 20, paidVisitors: 40, organicLeads: 4, paidLeads: 6 }],
        organicPaidFunnel: [],
        cplSummary: {
          totalCostVnd: 20000000,
          mediaAdsCostVnd: 12000000,
          contentSeoCostVnd: 3000000,
          infraOpsCostVnd: 2000000,
          staffOpsCostVnd: 3000000,
          otherFixedCostVnd: 0,
          totalOpsCostVnd: 5000000,
          paidLeadsCount: 6,
          paidEligibleLeadsCount: 5,
          organicLeadsCount: 4,
          totalLeadsAllCount: 10,
          mediaCplVnd: 2000000,
          mediaCpqlVnd: 2400000,
          blendedCplVnd: 1500000,
          fullyLoadedCplVnd: 2000000,
        },
        monthlyCplTrend: [
          { periodMonth: '2026-12', totalLeads: 10, paidLeads: 6, mediaCostVnd: 12000000, blendedCostVnd: 15000000, totalCostVnd: 20000000, mediaCplVnd: 2000000, blendedCplVnd: 1500000, fullyLoadedCplVnd: 2000000 },
        ],
        campaignScorecard: [
          { utmCampaign: 'fb_ausbildung_b1', channelGroup: 'paid_ads', utmSource: 'facebook', costVnd: 12000000, visitorsCount: 40, activatedVisitorsCount: 24, activationRatePct: 60, leadsCount: 6, firstTouchLeadsCount: 6, lastTouchLeadsCount: 6, eligibleLeadsCount: 5, cplVnd: 2000000, cpqlVnd: 2400000, hotPqlCount: 3, hotPqlRatePct: 50 },
        ],
        recentCostEntries: [],
      },
      estimatedPipeline: {
        disclaimerLabel: 'Ước tính nội bộ',
        totalEstimatedPipelineVnd: 32400000,
        totalHotPqlValueVnd: 28000000,
        buckets: [
          { key: 'ausbildung', label: 'Ausbildung (Du học nghề)', leadCount: 4, hotPqlCount: 2, unitTicketVnd: 48000000, conversionAssumptionPct: 18, estimatedPipelineVnd: 32400000 },
        ],
      },
      blockedR2Metrics: [],
    };

    const growthHtml = renderToStaticMarkup(
      <GrowthAnalyticsTab
        analytics={mockGrowth}
        range="30d"
        dataOrigin="test"
        isTeacher={false}
        canManageCostLedger={true}
      />,
    );
    expect(growthHtml).toContain('Tách đôi Tự nhiên (Organic/GEO) vs Trả phí (Paid/Ads)');
    expect(growthHtml).toContain('1. Media CPL (Ads / Paid Lead)');
    expect(growthHtml).toContain('2. Blended CPL (Ads + SEO)');
    expect(growthHtml).toContain('3. Fully-Loaded CPL (Toàn phần)');
    expect(growthHtml).toContain('Ước tính nội bộ');
    expect(growthHtml).toContain('fb_ausbildung_b1');
    expect(growthHtml).toContain('Nhập khoản chi');

    const mockContent: ContentIntelligenceData = {
      publishedExamsCount: 31,
      totalExamsCount: 31,
      targetExamsProposal: 47,
      publishedLessonsCount: 32,
      draftLessonsCount: 0,
      archivedLessonsCount: 0,
      totalLessonsCount: 32,
      publishedQuestionsCount: 1678,
      verifiedAudioAssetsCount: 117,
      totalAudioAssetsCount: 120,
      targetAudioProposal: 300,
      audioMissingSizeCount: 0,
      audioWithSizeCount: 120,
      verifiedAudioMb: 50,
      orphanAudioAssetsCount: 0,
      lessonsMissingAudioFkCount: 0,
      pendingDraftsCount: 0,
      awaitingReviewDraftsCount: 0,
      draftEditingCount: 0,
      stalePendingOver48hCount: 0,
      completedDraftsCount: 1,
      turnaroundHoursAvg: 10,
      audioUsageViewAvailable: true,
      examAudioPlayRecords: 1,
      examAudioTotalPlays: 2,
      statusBreakdown: [],
      coverageItems: [],
      topUsedExams: [],
      zeroUsageExams: [],
      highDropOffExams: [],
      staleDrafts: [],
      attentionItems: [],
      pendingPhase3Metrics: [],
      formatAndLead: {
        includeLeadAttribution: false,
        formatBreakdown: [
          { key: 'online_test', label: 'Thi Online', catalogCount: 31, interactionsCount: 15, completionsCount: 12, completionRatePct: 80, leadsCount: null, eligibleLeadsCount: null, leadConversionPct: null },
        ],
        contentToLeadLeaderboard: [
          { slug: 'goethe-b1-01', title: 'Goethe B1 Đề 01', format: 'online_test', formatLabel: 'Thi Online', levelCode: 'B1', interactionsCount: 15, completionsCount: 12, completionRatePct: 80, leadsCount: null, eligibleLeadsCount: null, hotPqlCount: null, leadConversionPct: null },
        ],
      },
    };
    const teacherContentHtml = renderToStaticMarkup(
      <ContentIntelligenceTab analytics={mockContent} />,
    );
    expect(teacherContentHtml).toContain('Thi Online');
    expect(teacherContentHtml).toContain('ẩn hoàn toàn dữ liệu Lead/PII');
    expect(teacherContentHtml).not.toContain('href="/leads');

    const mockLearners: LearnerAnalyticsData = {
      visitorViewAvailable: true,
      visitorsInPeriod: 60,
      totalVisitorsAllTime: 60,
      multiDayVisitorsInPeriod: 10,
      multiDayRatePct: 17,
      visitorsComparison: { current: 60, previous: null, status: 'new_baseline', deltaValue: null, deltaPct: null, displayLabel: 'Kỳ nền mới' },
      activeLearnersTotal: 10,
      anonymizedLearnersTotal: 0,
      newLearnersInPeriod: 10,
      newLearnersComparison: { current: 10, previous: null, status: 'new_baseline', deltaValue: null, deltaPct: null, displayLabel: 'Kỳ nền mới' },
      otpVerifiedActiveTotal: 9,
      otpVerificationRatePct: 90,
      uniqueExamStartersInPeriod: 10,
      uniqueExamStartersComparison: { current: 10, previous: null, status: 'new_baseline', deltaValue: null, deltaPct: null, displayLabel: 'Kỳ nền mới' },
      dauExamOnly: 2,
      wauExamOnly: 5,
      mauExamOnly: 10,
      stickinessExamOnlyPct: 20,
      repeatAttemptActorsCount: 4,
      everAttemptedActorsCount: 10,
      repeatAttemptRatePct: 40,
      identifiedWithAttemptsCount: 10,
      completedGoalProfileCount: 8,
      incompleteGoalOrLevelCount: 2,
      under18ActiveTotal: 1,
      dailyTrend: [],
      cefrLevelDistribution: [],
      learningGoalDistribution: [],
      ageGroupDistribution: [],
      pendingPhase3Metrics: [],
      profileRichness: {
        totalProfiles: 10,
        avgRichnessPercent: 85,
        full4LayerCount: 6,
        full4LayerRatePct: 60,
        layers: [
          { key: 'demographics', label: 'Nhân khẩu học', count: 10, pct: 100 },
        ],
      },
      pqlSummary: {
        totalEvaluated: 10,
        hotPqlCount: 3,
        warmPqlCount: 4,
        nurtureCount: 3,
        segments: [
          {
            key: 'b1_ready_ausbildung_18b',
            label: 'Đạt >=65% B1',
            recommendedProgram: 'Tư vấn Du học nghề / §18b',
            description: 'Sẵn sàng B1',
            count: 3,
            hotCount: 3,
            pct: 30,
            estimatedValueVnd: 25920000,
            drilldownStudentsHref: '/students?pqlSegment=b1_ready_ausbildung_18b',
            drilldownLeadsHref: '/leads?pqlSegment=b1_ready_ausbildung_18b',
          },
        ],
        topHotPqlSamples: [],
      },
    };
    const learnerHtml = renderToStaticMarkup(
      <LearnerAnalyticsTab analytics={mockLearners} range="30d" isTeacher={false} />,
    );
    expect(learnerHtml).toContain('Độ giàu Hồ sơ Dữ liệu 4 Lớp');
    expect(learnerHtml).toContain('Bộ Chấm điểm PQL Tự động');
    expect(learnerHtml).toContain('/leads?pqlSegment=b1_ready_ausbildung_18b');
  });
});
