import 'server-only';
import {
  buildAcademicScoreTrendPoints,
  buildAuditDailyTrendSeries,
  buildEngagementDailySeries,
  buildGrowthDailyTrendSeries,
  buildLearnerDailyTrendSeries,
  computeCohortRetentionMetrics,
  computePeriodComparison,
  DATA_READINESS_BREAKDOWN,
  SCORE_HISTOGRAM_BUCKET_SPECS,
  type AcademicScoreTrendPoint,
  type AuditDailyTrendPoint,
  type CohortRetentionSummary,
  type DashboardAcademicScopeFilter,
  type DashboardAcademicSkillFilter,
  type DashboardDataOriginFilter,
  type DashboardDateRange,
  type DashboardExamStandard,
  type EngagementTrendPoint,
  type GrowthTrendPoint,
  type LearnerTrendPoint,
  type PeriodComparisonDelta,
  type RawAcademicDailyRow,
  type RawAuditDailyRow,
  type RawEngagementDailyRow,
  type RawGrowthDailyRow,
  type RawLearnerDailyRow,
  type ScoreHistogramBucketValue,
} from '../dashboard-analytics';
import { normalizeAdminRole, type AnyAdminRole } from '../roles';
import type { AdminRuntimeStage } from './env';
import {
  buildCrmEligibleSql,
  buildLatestConsentSubquery,
  CRM_NOT_CONFIGURED_REASON,
  type AdminQueryExecutor,
} from './lead-reconciliation';
import {
  fetchGrowthAttributionCostAndScorecard,
  type GrowthAttributionAndCostBundle,
} from './growth-attribution-analytics';
import {
  fetchPqlAndRichnessAnalytics,
  type EstimatedPipelineSummary,
  type PqlAndRichnessAnalyticsBundle,
  type ProfileRichnessSummary,
} from './pql-analytics-service';
import {
  fetchContentFormatAndLeadAnalytics,
  type ContentFormatAndLeadBundle,
} from './content-lead-analytics';

export interface LearnerDistributionSlice {
  key: string;
  label: string;
  count: number;
  pct: number | null;
}

export interface LearnerAgeGroupItem {
  key: string;
  label: string;
  count: number;
}

export interface PendingPhase3Metric {
  key: string;
  label: string;
  valueLabel: 'N/A';
  note: string;
  formulaTooltip: string;
}

export interface LearnerAnalyticsData {
  visitorViewAvailable: boolean;
  visitorsInPeriod: number | null;
  totalVisitorsAllTime: number | null;
  multiDayVisitorsInPeriod: number | null;
  multiDayRatePct: number | null;
  visitorsComparison: PeriodComparisonDelta;
  activeLearnersTotal: number;
  anonymizedLearnersTotal: number;
  newLearnersInPeriod: number;
  newLearnersComparison: PeriodComparisonDelta;
  otpVerifiedActiveTotal: number | null;
  otpVerificationRatePct: number | null;
  uniqueExamStartersInPeriod: number;
  uniqueExamStartersComparison: PeriodComparisonDelta;
  dauExamOnly: number;
  wauExamOnly: number;
  mauExamOnly: number;
  stickinessExamOnlyPct: number | null;
  repeatAttemptActorsCount: number;
  everAttemptedActorsCount: number;
  repeatAttemptRatePct: number | null;
  identifiedWithAttemptsCount: number;
  completedGoalProfileCount: number;
  incompleteGoalOrLevelCount: number;
  under18ActiveTotal: number;
  dailyTrend: LearnerTrendPoint[];
  cefrLevelDistribution: LearnerDistributionSlice[];
  learningGoalDistribution: LearnerDistributionSlice[];
  ageGroupDistribution: LearnerAgeGroupItem[];
  learningEventViewAvailable?: boolean;
  dataOrigin?: DashboardDataOriginFilter;
  platformActivity?: {
    hasEvents: boolean;
    totalEvents: number;
    learningEventsCount?: number;
    learningDau: number | null;
    learningWau: number | null;
    learningMau: number | null;
    learningStickinessPct: number | null;
    platformDau: number | null;
    platformWau: number | null;
    platformMau: number | null;
    platformStickinessPct: number | null;
    dau: number | null;
    wau: number | null;
    mau: number | null;
    stickinessPct: number | null;
    activatedVisitorsCount: number | null;
    activationRatePct: number | null;
    weeklyFrequencyDaysPerUser: number | null;
  };
  retention?: CohortRetentionSummary | null;
  learnerRetention?: CohortRetentionSummary | null;
  profileRichness?: ProfileRichnessSummary;
  pqlSummary?: PqlAndRichnessAnalyticsBundle['pqlSummary'];
  pendingPhase3Metrics: PendingPhase3Metric[];
}

export interface EngagementFeatureUsageItem {
  key: 'online_test' | 'hoeren' | 'lesen' | 'diktat' | 'schreiben' | 'sprechen' | 'shadowing';
  label: string;
  totalEvents: number;
  uniqueActors: number;
  status: 'active' | 'no_events';
}

export interface EngagementHourlyBucket {
  hour: number;
  label: string;
  totalCount: number;
  examCount: number;
  eventCount: number;
}

export interface EngagementLessonDropOffItem {
  slug: string;
  lessonType: string;
  startedCount: number;
  completedCount: number;
  dropOffRatePct: number | null;
  isSmallSample: boolean;
}

export interface LearningEngagementData {
  learningEventViewAvailable: boolean;
  audioViewAvailable: boolean;
  dataOrigin?: DashboardDataOriginFilter;
  hasEvents: boolean;
  totalLearningSessions: number;
  sessionsComparison: PeriodComparisonDelta;
  totalActiveDurationSec: number;
  avgSessionDurationSec: number | null;
  durationComparison: PeriodComparisonDelta;
  lessonsStartedCount: number;
  lessonsCompletedCount: number;
  lessonCompletionRatePct: number | null;
  lessonDropOffRatePct: number | null;
  lessonsComparison: PeriodComparisonDelta;
  audioPlaysCount: number;
  selfStudyAudioPlaysCount: number;
  examAudioPlaysCount: number | null;
  audioComparison: PeriodComparisonDelta;
  diktatCompletedCount: number;
  diktatComparison: PeriodComparisonDelta;
  featureUsage: EngagementFeatureUsageItem[];
  dailyTrend: EngagementTrendPoint[];
  hasPreviousTrendData: boolean;
  hourlyDistribution: EngagementHourlyBucket[];
  peakStudyHourLabel: string | null;
  deepInteractions: {
    explanationViewedCount: number;
    ctaClickedCount: number;
    repeatActiveActorsCount: number;
    examStartedCount: number;
    examCompletedCount: number;
    examDropOffRatePct: number | null;
    examAvgDurationMin: number | null;
  };
  lessonDropOffs: EngagementLessonDropOffItem[];
}

export interface AcademicSkillDetailItem {
  skillCode: string;
  skillName: string;
  sectionCount: number;
  avgScorePct: number | null;
  isSmallSample: boolean;
  isAutoGraded: boolean;
  statusNote: string;
}

export interface AcademicTeilWeaknessItem {
  key: string;
  standardCode: string;
  levelCode: string;
  skillCode: string;
  sectionOrder: number;
  sectionTitle: string;
  gradedItemsCount: number;
  wrongItemsCount: number;
  wrongRatePct: number;
  isSmallSample: boolean;
}

export interface AcademicWrongQuestionRow {
  sourceQuestionId: string;
  promptText: string;
  skill: string;
  sectionTitle: string;
  examSlug: string;
  examTitle: string;
  attemptCount: number;
  wrongCount: number;
  wrongRatePct: number;
  isSmallSample: boolean;
  smallSampleWarning: string | null;
}

export interface AcademicAnalyticsData {
  filters: {
    skill: DashboardAcademicSkillFilter;
    examScope: DashboardAcademicScopeFilter;
  };
  totalAttempts: number;
  fullTestAttempts: number;
  skillOnlyAttempts: number;
  completedAttempts: number;
  completionRatePct: number | null;
  missingResultsCount: number;
  gradedCount: number;
  fullTestGradedCount: number;
  fullTestAverageScorePct: number | null;
  skillOnlyGradedCount: number;
  skillOnlyAverageScorePct: number | null;
  passRatePct: number | null;
  isSmallSamplePassRate: boolean;
  attemptsComparison: PeriodComparisonDelta;
  passRateComparison: PeriodComparisonDelta;
  fullTestScoreComparison: PeriodComparisonDelta;
  scoreHistogram: ScoreHistogramBucketValue[];
  scoreTrend: AcademicScoreTrendPoint[];
  skillPerformance: AcademicSkillDetailItem[];
  teilWeaknesses: AcademicTeilWeaknessItem[];
  filteredTopWrongQuestions: AcademicWrongQuestionRow[];
}

export interface ContentStatusSlice {
  key: 'published' | 'pending_review' | 'draft' | 'archived';
  label: string;
  examsCount: number;
  lessonsCount: number;
  totalCount: number;
  color: string;
}

export interface ContentCoverageItem {
  key: string;
  label: string;
  category: 'exam' | 'lesson';
  count: number;
  detailNote: string;
  color: string;
}

export interface ContentTopExamRow {
  examId: string;
  slug: string;
  title: string;
  standardName: string;
  levelCode: string;
  attemptsCount: number;
  completedAttempts: number;
  completionRatePct: number | null;
  incompleteRatePct: number | null;
  isSmallSample: boolean;
}

export interface ContentZeroUsageExamRow {
  examId: string;
  slug: string;
  title: string;
  standardName: string;
  levelCode: string;
}

export interface ContentStaleDraftRow {
  id: string;
  examCode: string;
  title: string;
  cefrLevel: string;
  providerFormat: string;
  workflowStatus: string;
  updatedAtIso: string;
}

export interface ContentAttentionItem {
  id: string;
  category: 'stale_draft' | 'zero_usage_exam' | 'missing_audio_fk' | 'asset_metadata' | 'orphan_audio';
  severity: 'warning' | 'info';
  title: string;
  detail: string;
  count: number;
  href: '/exams' | '/exams/reviews' | '/lessons' | '/media';
  actionLabel: string;
}

export interface ContentIntelligenceData {
  publishedExamsCount: number;
  totalExamsCount: number;
  targetExamsProposal: number;
  publishedLessonsCount: number;
  draftLessonsCount: number;
  archivedLessonsCount: number;
  totalLessonsCount: number;
  publishedQuestionsCount: number;
  verifiedAudioAssetsCount: number;
  totalAudioAssetsCount: number;
  targetAudioProposal: number;
  audioMissingSizeCount: number;
  audioWithSizeCount: number;
  verifiedAudioMb: number | null;
  orphanAudioAssetsCount: number;
  lessonsMissingAudioFkCount: number;
  pendingDraftsCount: number;
  awaitingReviewDraftsCount: number;
  draftEditingCount: number;
  stalePendingOver48hCount: number;
  completedDraftsCount: number;
  turnaroundHoursAvg: number | null;
  audioUsageViewAvailable: boolean;
  examAudioPlayRecords: number | null;
  examAudioTotalPlays: number | null;
  statusBreakdown: ContentStatusSlice[];
  coverageItems: ContentCoverageItem[];
  topUsedExams: ContentTopExamRow[];
  zeroUsageExams: ContentZeroUsageExamRow[];
  highDropOffExams: ContentTopExamRow[];
  staleDrafts: ContentStaleDraftRow[];
  attentionItems: ContentAttentionItem[];
  formatAndLead?: ContentFormatAndLeadBundle;
  pendingPhase3Metrics: PendingPhase3Metric[];
}

export interface GrowthFunnelStepInput {
  key: 'started' | 'submitted' | 'lead' | 'eligible_crm' | 'confirmed_crm';
  label: string;
  count: number | null;
  displayValue: string;
  cohortConversionPct: number | null;
  stepConversionPct: number | null;
  note?: string;
}

export interface GrowthLifecycleBreakdownItem {
  key:
    | 'seed_under18'
    | 'ausbildung_ready'
    | 'university_18b'
    | 'skilled_worker_18b'
    | 'general_referral'
    | 'unclassified';
  label: string;
  count: number;
  pct: number | null;
}

export interface GrowthTierBreakdownItem {
  key: 'hot' | 'warm' | 'nurture' | 'unclassified';
  label: string;
  count: number;
  pct: number | null;
}

export interface GrowthTimelineItem {
  key: string;
  label: string;
  count: number;
  pct: number | null;
}

export interface GrowthSignalItem {
  signalType: string;
  label: string;
  count: number;
  latestCapturedAtIso: string | null;
}

export interface GrowthBlockedMetric {
  key: string;
  label: string;
  valueLabel: 'N/A';
  statusLabel: string;
  detail: string;
}

export interface GrowthAnalyticsData {
  totalLeads: number;
  newLeadsInPeriod: number;
  newLeadsComparison: PeriodComparisonDelta;
  phoneVerifiedCount: number;
  phoneVerifiedRatePct: number | null;
  phoneVerifiedComparison: PeriodComparisonDelta;
  educationConsentCount: number;
  careerMarketingConsentCount: number;
  guardianVerifiedOrAdultCount: number;
  eligibleForCrmCount: number;
  eligibleLeadsComparison: PeriodComparisonDelta;
  under18PendingGuardianCount: number;
  marketingOptOutCount: number;
  careerConsentRevokedCount: number;
  revocationOrOptOutCount: number;
  revocationOrOptOutRatePct: number | null;
  crmConfigured: boolean;
  crmConfirmedCount: number | null;
  crmSyncRatePct: number | null;
  crmStatusLabel: string;
  funnel: GrowthFunnelStepInput[];
  dailyTrend: GrowthTrendPoint[];
  hasPreviousTrendData: boolean;
  lifecycleGroups: GrowthLifecycleBreakdownItem[];
  leadTiers: GrowthTierBreakdownItem[];
  examTimelines: GrowthTimelineItem[];
  leadSignals: GrowthSignalItem[];
  totalLeadSignalsCount: number;
  attributionAndCost?: GrowthAttributionAndCostBundle;
  estimatedPipeline?: EstimatedPipelineSummary | null;
  blockedR2Metrics: GrowthBlockedMetric[];
}

export interface OperationsAuditGroupItem {
  key: string;
  label: string;
  count: number;
}

export interface OperationsStaffRoleCount {
  role: string;
  label: string;
  count: number;
}

export interface OperationsBlockedMonitorItem {
  key: string;
  label: string;
  statusLabel: 'Chưa cấu hình';
  detail: string;
}

export interface SystemOperationsData {
  services: {
    database: { status: 'connected' | 'degraded'; latencyMs: number | null };
    r2Storage: {
      status: 'configured' | 'not_configured';
      totalAssetsCount: number;
      verifiedAssetsCount: number;
      pendingAssetsCount: number;
      failedAssetsCount: number;
      missingSizeCount: number;
      withSizeCount: number;
      verifiedStorageMb: number | null;
      metadataStatus: 'complete' | 'partial' | 'empty';
      piiKeyConfigured: boolean;
    };
    studentWeb: { status: 'configured' | 'unknown'; url: string | null; note: string };
    oneCenterCrm: {
      status: 'configured' | 'not_configured';
      note: string;
      outboxPending: number;
      outboxProcessing: number;
      outboxDelivered: number;
      outboxFailed: number;
      outboxDeadLetter: number;
      inboundViewAvailable: boolean;
      inboundTotalEvents: number | null;
      inboundProcessedEvents: number | null;
      inboundUnprocessedEvents: number | null;
    };
  };
  environment: {
    runtimeStage: AdminRuntimeStage;
    isDemoMode: boolean;
    piiKeyConfigured: boolean;
    isolatedDemoLeadsCount: number | null;
    asOfIso: string;
  };
  securityAudit: {
    coreAuditViewAvailable: boolean;
    totalAdminAuditEvents: number;
    totalCoreAuditEvents: number | null;
    phoneRevealCount: number;
    phoneRevealRateLimitedCount: number;
    staffRoleAndSessionEventsCount: number;
    failedOrDeniedLoginCount: number | null;
    actionGroups: OperationsAuditGroupItem[];
    dailyTrend: AuditDailyTrendPoint[];
    hasPreviousTrendData: boolean;
  };
  entitlementsAndGiftCodes: {
    entitlementViewAvailable: boolean;
    totalEntitlements: number | null;
    unlockedEntitlements: number | null;
    totalGiftCodes: number;
    activeGiftCodes: number;
    totalGiftCodeUsed: number;
    totalGiftCodeMaxUses: number;
    giftCodeUtilizationPct: number | null;
    scopeNote: string;
  };
  staffAndPrivacy: {
    activeStaffCount: number;
    activeSessionsCount: number;
    staffByRole: OperationsStaffRoleCount[];
    dataRequestsTotal: number;
    dataRequestsPending: number;
  };
  dataReadiness: typeof DATA_READINESS_BREAKDOWN;
  unconfiguredMonitors: OperationsBlockedMonitorItem[];
}

export const LEARNING_ACTIVITY_EVENT_NAMES = [
  'lesson_started',
  'lesson_completed',
  'diktat_completed',
  'audio_played',
  'explanation_viewed',
  'learning_session_ended',
  'exam_started',
  'exam_submitted',
] as const;

function toPctOrNull(numerator: number, denominator: number): number | null {
  if (denominator <= 0) return null;
  return Math.min(100, Math.round((numerator / denominator) * 100));
}

function isMissingRelationError(err: unknown): boolean {
  if (typeof err !== 'object' || err === null || !('code' in err)) return false;
  const code = (err as { code?: string }).code;
  // 42P01: view missing (pre-0044); 42703: view columns missing (pre-0046)
  return code === '42P01' || code === '42703';
}

const GOAL_LABEL_MAP: Record<string, string> = {
  ausbildung: 'Du học nghề',
  certificate: 'Thi chứng chỉ',
  career_18b: 'Việc làm tại Đức',
  intensive: 'Học cấp tốc',
  unassigned: 'Chưa cập nhật',
};

const AGE_GROUP_LABEL_MAP: Record<string, string> = {
  student_under18: 'Học sinh (<18 tuổi)',
  university: 'Sinh viên / ĐH',
  worker: 'Người đi làm',
  parent: 'Phụ huynh',
  unknown: 'Chưa khai báo',
};

const CORE_SKILL_META: ReadonlyArray<{
  code: string;
  name: string;
  isAutoGraded: boolean;
}> = [
  { code: 'hoeren', name: 'Hören (Nghe)', isAutoGraded: true },
  { code: 'lesen', name: 'Lesen (Đọc)', isAutoGraded: true },
  { code: 'schreiben', name: 'Schreiben (Viết)', isAutoGraded: false },
  { code: 'sprechen', name: 'Sprechen (Nói)', isAutoGraded: false },
];

export async function fetchLearnerAnalyticsData(input: {
  executor: AdminQueryExecutor;
  range: DashboardDateRange;
  dataOrigin: DashboardDataOriginFilter;
  cutoff: Date | null;
  prevCutoff: Date | null;
  now: Date;
  uniqueExamStartersInPeriod: number;
  uniqueExamStartersComparison: PeriodComparisonDelta;
  includeOtpRate: boolean;
}): Promise<LearnerAnalyticsData> {
  const {
    executor,
    range,
    dataOrigin,
    cutoff,
    prevCutoff,
    now,
    uniqueExamStartersInPeriod,
    uniqueExamStartersComparison,
    includeOtpRate,
  } = input;

  // Query Security Barrier View `v_staff_visitor_analytics` cleanly under shd_staff_api
  let visitorViewAvailable = true;
  let visitorSummaryRow: {
    total_visitors_all_time: number;
    visitors_in_period: number;
    multi_day_visitors_in_period: number;
    prev_visitors_in_period: number;
  } | null = null;
  let currentVisitorDaily: Array<{ day_vn: string; visitors: number }> = [];
  let prevVisitorDaily: Array<{ day_vn: string; visitors: number }> = [];

  try {
    const queryVisitorMetricsWithOrigin = async (useOriginFilter: boolean) => {
      return Promise.all([
        executor.query<{
          total_visitors_all_time: number;
          visitors_in_period: number;
          multi_day_visitors_in_period: number;
          prev_visitors_in_period: number;
        }>(
          `SELECT
             COUNT(*)::int AS total_visitors_all_time,
             COUNT(*) FILTER (WHERE $1::timestamptz IS NULL OR first_seen_at >= $1)::int AS visitors_in_period,
             COUNT(*) FILTER (
               WHERE ($1::timestamptz IS NULL OR first_seen_at >= $1)
                 AND last_active_day_vn > first_seen_day_vn
             )::int AS multi_day_visitors_in_period,
             COUNT(*) FILTER (
               WHERE $2::timestamptz IS NOT NULL
                 AND $1::timestamptz IS NOT NULL
                 AND first_seen_at >= $2
                 AND first_seen_at < $1
             )::int AS prev_visitors_in_period
           FROM v_staff_visitor_analytics
           ${useOriginFilter ? 'WHERE data_origin = $3' : ''}`,
          useOriginFilter ? [cutoff, prevCutoff, dataOrigin] : [cutoff, prevCutoff],
        ),
        executor.query<{ day_vn: string; visitors: number }>(
          `SELECT
             to_char(first_seen_day_vn, 'YYYY-MM-DD') AS day_vn,
             COUNT(*)::int AS visitors
           FROM v_staff_visitor_analytics
           WHERE ($1::timestamptz IS NULL OR first_seen_at >= $1)
             ${useOriginFilter ? 'AND data_origin = $2' : ''}
           GROUP BY 1
           ORDER BY 1 ASC`,
          useOriginFilter ? [cutoff, dataOrigin] : [cutoff],
        ),
        cutoff && prevCutoff
          ? executor.query<{ day_vn: string; visitors: number }>(
              `SELECT
                 to_char(first_seen_day_vn, 'YYYY-MM-DD') AS day_vn,
                 COUNT(*)::int AS visitors
               FROM v_staff_visitor_analytics
               WHERE first_seen_at >= $1
                 AND first_seen_at < $2
                 ${useOriginFilter ? 'AND data_origin = $3' : ''}
               GROUP BY 1
               ORDER BY 1 ASC`,
              useOriginFilter ? [prevCutoff, cutoff, dataOrigin] : [prevCutoff, cutoff],
            )
          : Promise.resolve({ rows: [] as Array<{ day_vn: string; visitors: number }> }),
      ]);
    };

    const [vSumRes, vCurDailyRes, vPrevDailyRes] = await queryVisitorMetricsWithOrigin(true).catch(
      async (err) => {
        if ((err as { code?: string })?.code === '42703') {
          return queryVisitorMetricsWithOrigin(false);
        }
        throw err;
      },
    );
    visitorSummaryRow = vSumRes.rows[0] ?? null;
    currentVisitorDaily = vCurDailyRes.rows;
    prevVisitorDaily = vPrevDailyRes.rows;
  } catch (err) {
    if (isMissingRelationError(err)) {
      visitorViewAvailable = false;
    } else {
      throw err;
    }
  }

  const pqlAndRichnessPromise = fetchPqlAndRichnessAnalytics({
    executor,
    dataOrigin,
    cutoff,
    includeLeadsAndPipeline: includeOtpRate,
  });

  // Zero-PII aggregate queries over v_staff_learners + exam_attempts
  const [
    learnerSummaryRes,
    currentLearnerDailyRes,
    prevLearnerDailyRes,
    levelDistRes,
    goalDistRes,
    ageGroupRes,
    examParticipationRes,
  ] = await Promise.all([
    executor.query<{
      active_learners_total: number;
      anonymized_learners_total: number;
      new_learners_in_period: number;
      prev_new_learners_in_period: number;
      otp_verified_active_total: number;
      under18_active_total: number;
      completed_profile_total: number;
      incomplete_goal_or_level_total: number;
    }>(
      `SELECT
         COUNT(*) FILTER (WHERE s_lr.anonymized_at IS NULL)::int AS active_learners_total,
         COUNT(*) FILTER (WHERE s_lr.anonymized_at IS NOT NULL)::int AS anonymized_learners_total,
         COUNT(*) FILTER (
           WHERE s_lr.anonymized_at IS NULL AND ($1::timestamptz IS NULL OR s_lr.created_at >= $1)
         )::int AS new_learners_in_period,
         COUNT(*) FILTER (
           WHERE s_lr.anonymized_at IS NULL
             AND $2::timestamptz IS NOT NULL
             AND $1::timestamptz IS NOT NULL
             AND s_lr.created_at >= $2
             AND s_lr.created_at < $1
         )::int AS prev_new_learners_in_period,
         COUNT(*) FILTER (
           WHERE s_lr.anonymized_at IS NULL AND s_lr.phone_verified_at IS NOT NULL
         )::int AS otp_verified_active_total,
         COUNT(*) FILTER (
           WHERE s_lr.anonymized_at IS NULL AND s_lr.is_under_18 = true
         )::int AS under18_active_total,
         COUNT(*) FILTER (
           WHERE s_lr.anonymized_at IS NULL
             AND s_lr.learning_goal_code IS NOT NULL
             AND s_lr.target_level_code IS NOT NULL
         )::int AS completed_profile_total,
         COUNT(*) FILTER (
           WHERE s_lr.anonymized_at IS NULL
             AND (s_lr.learning_goal_code IS NULL OR s_lr.target_level_code IS NULL)
         )::int AS incomplete_goal_or_level_total
       FROM v_staff_learners s_lr`,
      [cutoff, prevCutoff],
    ),
    executor.query<{ day_vn: string; new_learners: number }>(
      `SELECT
         to_char((s_lr.created_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date, 'YYYY-MM-DD') AS day_vn,
         COUNT(*)::int AS new_learners
       FROM v_staff_learners s_lr
       WHERE s_lr.anonymized_at IS NULL
         AND ($1::timestamptz IS NULL OR s_lr.created_at >= $1)
       GROUP BY 1
       ORDER BY 1 ASC`,
      [cutoff],
    ),
    cutoff && prevCutoff
      ? executor.query<{ day_vn: string; new_learners: number }>(
          `SELECT
             to_char((s_lr.created_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date, 'YYYY-MM-DD') AS day_vn,
             COUNT(*)::int AS new_learners
           FROM v_staff_learners s_lr
           WHERE s_lr.anonymized_at IS NULL
             AND s_lr.created_at >= $1
             AND s_lr.created_at < $2
           GROUP BY 1
           ORDER BY 1 ASC`,
          [prevCutoff, cutoff],
        )
      : Promise.resolve({ rows: [] as Array<{ day_vn: string; new_learners: number }> }),
    executor.query<{ level_key: string; cnt: number }>(
      `SELECT
         COALESCE(NULLIF(UPPER(btrim(s_lr.target_level_code)), ''), 'unassigned') AS level_key,
         COUNT(*)::int AS cnt
       FROM v_staff_learners s_lr
       WHERE s_lr.anonymized_at IS NULL
       GROUP BY 1
       ORDER BY cnt DESC, level_key ASC`,
    ),
    executor.query<{ goal_key: string; goal_label: string; cnt: number }>(
      `SELECT
         COALESCE(NULLIF(btrim(s_lr.learning_goal_code), ''), 'unassigned') AS goal_key,
         COALESCE(lg.name, 'Chưa cập nhật') AS goal_label,
         COUNT(*)::int AS cnt
       FROM v_staff_learners s_lr
       LEFT JOIN learning_goals lg ON lg.code = s_lr.learning_goal_code
       WHERE s_lr.anonymized_at IS NULL
       GROUP BY 1, 2
       ORDER BY cnt DESC, goal_label ASC`,
    ),
    executor.query<{ age_key: string; cnt: number }>(
      `SELECT
         COALESCE(NULLIF(btrim(s_lr.age_group), ''), 'unknown') AS age_key,
         COUNT(*)::int AS cnt
       FROM v_staff_learners s_lr
       WHERE s_lr.anonymized_at IS NULL
       GROUP BY 1
       ORDER BY cnt DESC, age_key ASC`,
    ),
    executor.query<{
      ever_attempted_actors: number;
      repeat_attempted_actors: number;
      identified_with_attempts_count: number;
      dau_exam: number;
      wau_exam: number;
      mau_exam: number;
    }>(
      `WITH visitor_to_learner AS (
         SELECT DISTINCT ON (ea_all.visitor_id)
           ea_all.visitor_id,
           ea_all.learner_id
         FROM exam_attempts ea_all
         WHERE ea_all.learner_id IS NOT NULL
         ORDER BY ea_all.visitor_id, ea_all.started_at DESC
       ),
       learner_attempt_counts AS (
         SELECT
           COALESCE(ea.learner_id::text, vtl.learner_id::text, 'visitor:' || ea.visitor_id::text) AS actor_key,
           COUNT(DISTINCT ea.id)::int AS attempt_cnt
         FROM exam_attempts ea
         LEFT JOIN visitor_to_learner vtl ON vtl.visitor_id = ea.visitor_id
         GROUP BY 1
       ),
       recent_exam_activity AS (
         SELECT
           COUNT(DISTINCT COALESCE(ea.learner_id::text, vtl.learner_id::text, 'visitor:' || ea.visitor_id::text)) FILTER (
             WHERE ea.started_at >= (date_trunc('day', NOW() AT TIME ZONE 'Asia/Ho_Chi_Minh') AT TIME ZONE 'Asia/Ho_Chi_Minh')
           )::int AS dau_exam,
           COUNT(DISTINCT COALESCE(ea.learner_id::text, vtl.learner_id::text, 'visitor:' || ea.visitor_id::text)) FILTER (
             WHERE ea.started_at >= (date_trunc('day', NOW() AT TIME ZONE 'Asia/Ho_Chi_Minh' - INTERVAL '6 days') AT TIME ZONE 'Asia/Ho_Chi_Minh')
           )::int AS wau_exam,
           COUNT(DISTINCT COALESCE(ea.learner_id::text, vtl.learner_id::text, 'visitor:' || ea.visitor_id::text)) FILTER (
             WHERE ea.started_at >= (date_trunc('day', NOW() AT TIME ZONE 'Asia/Ho_Chi_Minh' - INTERVAL '29 days') AT TIME ZONE 'Asia/Ho_Chi_Minh')
           )::int AS mau_exam
         FROM exam_attempts ea
         LEFT JOIN visitor_to_learner vtl ON vtl.visitor_id = ea.visitor_id
       )
       SELECT
         (SELECT COUNT(*)::int FROM learner_attempt_counts WHERE attempt_cnt >= 1) AS ever_attempted_actors,
         (SELECT COUNT(*)::int FROM learner_attempt_counts WHERE attempt_cnt >= 2) AS repeat_attempted_actors,
         (SELECT COUNT(DISTINCT s_lr.id)::int
          FROM v_staff_learners s_lr
          WHERE s_lr.anonymized_at IS NULL
            AND EXISTS (SELECT 1 FROM exam_attempts ea WHERE ea.learner_id = s_lr.id)) AS identified_with_attempts_count,
         rea.dau_exam,
         rea.wau_exam,
         rea.mau_exam
       FROM recent_exam_activity rea`,
    ),
  ]);

  const lSum = learnerSummaryRes.rows[0];
  const exPart = examParticipationRes.rows[0];

  const visitorsInPeriod = visitorViewAvailable ? (visitorSummaryRow?.visitors_in_period ?? 0) : null;
  const totalVisitorsAllTime = visitorViewAvailable ? (visitorSummaryRow?.total_visitors_all_time ?? 0) : null;
  const multiDayVisitorsInPeriod = visitorViewAvailable
    ? (visitorSummaryRow?.multi_day_visitors_in_period ?? 0)
    : null;
  const prevVisitorsInPeriod = visitorViewAvailable
    ? (visitorSummaryRow?.prev_visitors_in_period ?? 0)
    : null;

  const activeLearnersTotal = lSum?.active_learners_total ?? 0;
  const anonymizedLearnersTotal = lSum?.anonymized_learners_total ?? 0;
  const newLearnersInPeriod = lSum?.new_learners_in_period ?? 0;
  const prevNewLearnersInPeriod = lSum?.prev_new_learners_in_period ?? 0;

  const mergeDailyRows = (
    visitorsRows: ReadonlyArray<{ day_vn: string; visitors: number }>,
    learnersRows: ReadonlyArray<{ day_vn: string; new_learners: number }>,
  ): RawLearnerDailyRow[] => {
    const map = new Map<string, RawLearnerDailyRow>();
    for (const r of visitorsRows) {
      if (!r?.day_vn) continue;
      map.set(r.day_vn, { day_vn: r.day_vn, visitors: Number(r.visitors ?? 0), new_learners: 0 });
    }
    for (const r of learnersRows) {
      if (!r?.day_vn) continue;
      const existing = map.get(r.day_vn);
      if (existing) {
        existing.new_learners = Number(r.new_learners ?? 0);
      } else {
        map.set(r.day_vn, { day_vn: r.day_vn, visitors: 0, new_learners: Number(r.new_learners ?? 0) });
      }
    }
    return [...map.values()].sort((a, b) => a.day_vn.localeCompare(b.day_vn));
  };

  const dailyTrend = buildLearnerDailyTrendSeries({
    range,
    currentRows: mergeDailyRows(currentVisitorDaily, currentLearnerDailyRes.rows),
    previousRows: mergeDailyRows(prevVisitorDaily, prevLearnerDailyRes.rows),
    now,
  });

  const levelOrder = ['A1', 'A2', 'B1', 'B2'];
  const levelMap = new Map<string, number>();
  for (const row of levelDistRes.rows) {
    if (!row?.level_key) continue;
    levelMap.set(row.level_key, (levelMap.get(row.level_key) ?? 0) + Number(row.cnt ?? 0));
  }
  const orderedLevelKeys = [
    ...levelOrder.filter((k) => levelMap.has(k)),
    ...[...levelMap.keys()].filter((k) => !levelOrder.includes(k) && k !== 'unassigned').sort(),
  ];
  if (levelMap.has('unassigned')) orderedLevelKeys.push('unassigned');
  const cefrLevelDistribution: LearnerDistributionSlice[] = orderedLevelKeys.map((key) => {
    const count = levelMap.get(key) ?? 0;
    return {
      key,
      label: key === 'unassigned' ? 'Chưa cập nhật' : `Trình độ ${key}`,
      count,
      pct: toPctOrNull(count, activeLearnersTotal),
    };
  });

  const learningGoalDistribution: LearnerDistributionSlice[] = goalDistRes.rows
    .filter((row) => Boolean(row?.goal_key))
    .map((row) => ({
      key: row.goal_key,
      label: GOAL_LABEL_MAP[row.goal_key] ?? row.goal_label ?? 'Chưa cập nhật',
      count: Number(row.cnt ?? 0),
      pct: toPctOrNull(Number(row.cnt ?? 0), activeLearnersTotal),
    }));

  const ageGroupDistribution: LearnerAgeGroupItem[] = ageGroupRes.rows
    .filter((row) => Boolean(row?.age_key))
    .map((row) => ({
      key: row.age_key,
      label: AGE_GROUP_LABEL_MAP[row.age_key] ?? row.age_key,
      count: Number(row.cnt ?? 0),
    }));

  const dauExamOnly = exPart?.dau_exam ?? 0;
  const wauExamOnly = exPart?.wau_exam ?? 0;
  const mauExamOnly = exPart?.mau_exam ?? 0;
  const everAttemptedActorsCount = exPart?.ever_attempted_actors ?? 0;
  const repeatAttemptActorsCount = exPart?.repeat_attempted_actors ?? 0;

  // Query Phase 3 + LI-QA-01 Learning Active Users vs Platform Active Visitors & Retention via v_staff_learning_event_analytics (0046)
  let learningEventViewAvailable = true;
  let platformTotalEvents = 0;
  let learningEventsCount = 0;
  let learningDau: number | null = null;
  let learningWau: number | null = null;
  let learningMau: number | null = null;
  let platformDau: number | null = null;
  let platformWau: number | null = null;
  let platformMau: number | null = null;
  let activatedVisitorsCount: number | null = null;
  let weeklyVisitorActiveDays = 0;
  let retention: CohortRetentionSummary | null = null;
  let learnerRetention: CohortRetentionSummary | null = null;

  const learningEventList = [...LEARNING_ACTIVITY_EVENT_NAMES];

  try {
    const [platformSumRes, cohortDaysRes, learnerCohortDaysRes] = await Promise.all([
      executor.query<{
        total_events: number;
        learning_events_count: number;
        dau_learning: number;
        wau_learning: number;
        mau_learning: number;
        dau_platform: number;
        wau_platform: number;
        mau_platform: number;
        activated_visitors_total: number;
        weekly_visitor_active_days: number;
      }>(
        `SELECT
           COUNT(*)::int AS total_events,
           COUNT(*) FILTER (WHERE l_ev.event_name = ANY($2::text[]))::int AS learning_events_count,
           COUNT(DISTINCT l_ev.visitor_id) FILTER (
             WHERE l_ev.event_name = ANY($2::text[])
               AND l_ev.created_at >= (date_trunc('day', NOW() AT TIME ZONE 'Asia/Ho_Chi_Minh') AT TIME ZONE 'Asia/Ho_Chi_Minh')
           )::int AS dau_learning,
           COUNT(DISTINCT l_ev.visitor_id) FILTER (
             WHERE l_ev.event_name = ANY($2::text[])
               AND l_ev.created_at >= (date_trunc('day', NOW() AT TIME ZONE 'Asia/Ho_Chi_Minh' - INTERVAL '6 days') AT TIME ZONE 'Asia/Ho_Chi_Minh')
           )::int AS wau_learning,
           COUNT(DISTINCT l_ev.visitor_id) FILTER (
             WHERE l_ev.event_name = ANY($2::text[])
               AND l_ev.created_at >= (date_trunc('day', NOW() AT TIME ZONE 'Asia/Ho_Chi_Minh' - INTERVAL '29 days') AT TIME ZONE 'Asia/Ho_Chi_Minh')
           )::int AS mau_learning,
           COUNT(DISTINCT l_ev.visitor_id) FILTER (
             WHERE l_ev.created_at >= (date_trunc('day', NOW() AT TIME ZONE 'Asia/Ho_Chi_Minh') AT TIME ZONE 'Asia/Ho_Chi_Minh')
           )::int AS dau_platform,
           COUNT(DISTINCT l_ev.visitor_id) FILTER (
             WHERE l_ev.created_at >= (date_trunc('day', NOW() AT TIME ZONE 'Asia/Ho_Chi_Minh' - INTERVAL '6 days') AT TIME ZONE 'Asia/Ho_Chi_Minh')
           )::int AS wau_platform,
           COUNT(DISTINCT l_ev.visitor_id) FILTER (
             WHERE l_ev.created_at >= (date_trunc('day', NOW() AT TIME ZONE 'Asia/Ho_Chi_Minh' - INTERVAL '29 days') AT TIME ZONE 'Asia/Ho_Chi_Minh')
           )::int AS mau_platform,
           COUNT(DISTINCT l_ev.visitor_id) FILTER (
             WHERE l_ev.event_name = ANY($2::text[])
           )::int AS activated_visitors_total,
           COUNT(DISTINCT CONCAT(l_ev.visitor_id::text, '|', to_char((l_ev.created_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date, 'YYYY-MM-DD'))) FILTER (
             WHERE l_ev.event_name = ANY($2::text[])
               AND l_ev.created_at >= (date_trunc('day', NOW() AT TIME ZONE 'Asia/Ho_Chi_Minh' - INTERVAL '6 days') AT TIME ZONE 'Asia/Ho_Chi_Minh')
           )::int AS weekly_visitor_active_days
         FROM v_staff_learning_event_analytics l_ev
         WHERE l_ev.visitor_id IS NOT NULL
           AND l_ev.data_origin = $1`,
        [dataOrigin, learningEventList],
      ),
      executor.query<{ visitor_id: string; active_days_vn: string[] }>(
        `SELECT
           l_ev.visitor_id::text AS visitor_id,
           ARRAY_AGG(
             DISTINCT to_char((l_ev.created_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date, 'YYYY-MM-DD')
             ORDER BY to_char((l_ev.created_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date, 'YYYY-MM-DD')
           ) AS active_days_vn
         FROM v_staff_learning_event_analytics l_ev
         WHERE l_ev.visitor_id IS NOT NULL
           AND l_ev.data_origin = $1
           AND l_ev.event_name = ANY($2::text[])
         GROUP BY l_ev.visitor_id`,
        [dataOrigin, learningEventList],
      ),
      executor.query<{ actor_id: string; active_days_vn: string[] }>(
        `WITH visitor_to_learner AS (
           SELECT DISTINCT ON (ea_all.visitor_id)
             ea_all.visitor_id,
             ea_all.learner_id
           FROM exam_attempts ea_all
           WHERE ea_all.learner_id IS NOT NULL
           ORDER BY ea_all.visitor_id, ea_all.started_at DESC
         ),
         learner_events AS (
           SELECT
             COALESCE(ea.learner_id, vtl.learner_id) AS learner_id,
             to_char((l_ev.created_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date, 'YYYY-MM-DD') AS day_vn
           FROM v_staff_learning_event_analytics l_ev
           LEFT JOIN exam_attempts ea ON ea.id = l_ev.attempt_id
           LEFT JOIN visitor_to_learner vtl ON vtl.visitor_id = l_ev.visitor_id
           WHERE l_ev.data_origin = $1
             AND l_ev.event_name = ANY($2::text[])
             AND COALESCE(ea.learner_id, vtl.learner_id) IS NOT NULL
         )
         SELECT
           le.learner_id::text AS actor_id,
           ARRAY_AGG(DISTINCT le.day_vn ORDER BY le.day_vn) AS active_days_vn
         FROM learner_events le
         JOIN v_staff_learners lr ON lr.id = le.learner_id
         WHERE lr.anonymized_at IS NULL
         GROUP BY le.learner_id`,
        [dataOrigin, learningEventList],
      ),
    ]);

    const pRow = platformSumRes.rows[0];
    platformTotalEvents = Number(pRow?.total_events ?? 0);
    learningEventsCount = Number(pRow?.learning_events_count ?? 0);
    learningDau = Number(pRow?.dau_learning ?? 0);
    learningWau = Number(pRow?.wau_learning ?? 0);
    learningMau = Number(pRow?.mau_learning ?? 0);
    platformDau = Number(pRow?.dau_platform ?? 0);
    platformWau = Number(pRow?.wau_platform ?? 0);
    platformMau = Number(pRow?.mau_platform ?? 0);
    activatedVisitorsCount = Number(pRow?.activated_visitors_total ?? 0);
    weeklyVisitorActiveDays = Number(pRow?.weekly_visitor_active_days ?? 0);
    if (platformTotalEvents > 0) {
      retention = computeCohortRetentionMetrics(cohortDaysRes.rows, now, {
        scope: 'visitor',
        scopeLabel: 'Visitor ẩn danh (cookie trình duyệt)',
      });
      learnerRetention = computeCohortRetentionMetrics(learnerCohortDaysRes.rows, now, {
        scope: 'identified_learner',
        scopeLabel: 'Học viên định danh (hồ sơ đã tạo)',
      });
    }
  } catch (err) {
    if (!isMissingRelationError(err)) throw err;
    learningEventViewAvailable = false;
  }

  const hasPlatformEvents = learningEventViewAvailable && platformTotalEvents > 0;
  const learningStickinessPct =
    hasPlatformEvents && learningDau !== null && learningMau !== null
      ? toPctOrNull(learningDau, learningMau)
      : null;
  const platformStickinessPct =
    hasPlatformEvents && platformDau !== null && platformMau !== null
      ? toPctOrNull(platformDau, platformMau)
      : null;
  const platformActivationRatePct =
    hasPlatformEvents && activatedVisitorsCount !== null && totalVisitorsAllTime !== null && totalVisitorsAllTime > 0
      ? toPctOrNull(activatedVisitorsCount, totalVisitorsAllTime)
      : null;
  const weeklyFrequencyDaysPerUser =
    hasPlatformEvents && learningWau !== null && learningWau > 0
      ? Math.min(7, Math.round((weeklyVisitorActiveDays / learningWau) * 10) / 10)
      : null;

  return {
    visitorViewAvailable,
    visitorsInPeriod,
    totalVisitorsAllTime,
    multiDayVisitorsInPeriod,
    multiDayRatePct:
      visitorsInPeriod !== null && multiDayVisitorsInPeriod !== null
        ? toPctOrNull(multiDayVisitorsInPeriod, visitorsInPeriod)
        : null,
    visitorsComparison: computePeriodComparison({
      current: visitorsInPeriod,
      previous: cutoff && prevCutoff ? prevVisitorsInPeriod : null,
      range,
      unit: 'count',
    }),
    activeLearnersTotal,
    anonymizedLearnersTotal,
    newLearnersInPeriod,
    newLearnersComparison: computePeriodComparison({
      current: newLearnersInPeriod,
      previous: cutoff && prevCutoff ? prevNewLearnersInPeriod : null,
      range,
      unit: 'count',
    }),
    otpVerifiedActiveTotal: includeOtpRate ? (lSum?.otp_verified_active_total ?? 0) : null,
    otpVerificationRatePct: includeOtpRate
      ? toPctOrNull(lSum?.otp_verified_active_total ?? 0, activeLearnersTotal)
      : null,
    uniqueExamStartersInPeriod,
    uniqueExamStartersComparison,
    dauExamOnly,
    wauExamOnly,
    mauExamOnly,
    stickinessExamOnlyPct: toPctOrNull(dauExamOnly, mauExamOnly),
    repeatAttemptActorsCount,
    everAttemptedActorsCount,
    repeatAttemptRatePct: toPctOrNull(repeatAttemptActorsCount, everAttemptedActorsCount),
    identifiedWithAttemptsCount: exPart?.identified_with_attempts_count ?? 0,
    completedGoalProfileCount: lSum?.completed_profile_total ?? 0,
    incompleteGoalOrLevelCount: lSum?.incomplete_goal_or_level_total ?? 0,
    under18ActiveTotal: lSum?.under18_active_total ?? 0,
    dailyTrend,
    cefrLevelDistribution,
    learningGoalDistribution,
    ageGroupDistribution,
    learningEventViewAvailable,
    dataOrigin,
    platformActivity: {
      hasEvents: hasPlatformEvents,
      totalEvents: platformTotalEvents,
      learningEventsCount,
      learningDau: hasPlatformEvents ? learningDau : null,
      learningWau: hasPlatformEvents ? learningWau : null,
      learningMau: hasPlatformEvents ? learningMau : null,
      learningStickinessPct,
      platformDau: hasPlatformEvents ? platformDau : null,
      platformWau: hasPlatformEvents ? platformWau : null,
      platformMau: hasPlatformEvents ? platformMau : null,
      platformStickinessPct,
      dau: hasPlatformEvents ? learningDau : null,
      wau: hasPlatformEvents ? learningWau : null,
      mau: hasPlatformEvents ? learningMau : null,
      stickinessPct: learningStickinessPct,
      activatedVisitorsCount: hasPlatformEvents ? activatedVisitorsCount : null,
      activationRatePct: platformActivationRatePct,
      weeklyFrequencyDaysPerUser,
    },
    retention,
    learnerRetention,
    ...(await pqlAndRichnessPromise.then((bundle) => ({
      profileRichness: bundle.profileRichness,
      pqlSummary: bundle.pqlSummary,
    }))),
    pendingPhase3Metrics: hasPlatformEvents
      ? []
      : [
          {
            key: 'retention_cohort',
            label: 'Tỷ lệ quay lại Cohort (D1 / D7 / D30)',
            valueLabel: 'N/A',
            note: learningEventViewAvailable ? 'Chờ Phase 3 · Event Tracking' : 'Chờ áp dụng security view 0044',
            formulaTooltip:
              'Công thức chuẩn Cohort: % visitor khởi đầu ở ngày D0 quay lại phát sinh sự kiện học tập vào đúng ngày D0+1, D0+7 hoặc D0+30.',
          },
          {
            key: 'weekly_frequency',
            label: 'Tần suất học mỗi tuần (Ngày học / WAU)',
            valueLabel: 'N/A',
            note: learningEventViewAvailable ? 'Chờ Phase 3 · Event Tracking' : 'Chờ áp dụng security view 0044',
            formulaTooltip:
              'Số ngày học trung bình trong tuần trên mỗi học viên hoạt động 7 ngày (bao gồm luyện Nghe, Đọc, Diktat, Shadowing, Viết, Nói).',
          },
          {
            key: 'platform_activation',
            label: 'Tỷ lệ kích hoạt toàn nền tảng (7 chế độ học)',
            valueLabel: 'N/A',
            note: learningEventViewAvailable ? 'Chờ Phase 3 · Event Tracking' : 'Chờ áp dụng security view 0044',
            formulaTooltip:
              `Hiện mới đo trong phạm vi phòng thi (${uniqueExamStartersInPeriod} người bắt đầu thi); 6 chế độ tự học ngoài phòng thi chờ Event Tracking.`,
          },
        ],
  };
}

export async function fetchAcademicAnalyticsData(input: {
  executor: AdminQueryExecutor;
  range: DashboardDateRange;
  standard: DashboardExamStandard;
  skill: DashboardAcademicSkillFilter;
  examScope: DashboardAcademicScopeFilter;
  cutoff: Date | null;
  prevCutoff: Date | null;
  buildStandardFilterSql: (paramIndex: number, standardAlias?: string, examAlias?: string) => string;
}): Promise<AcademicAnalyticsData> {
  const {
    executor,
    range,
    standard,
    skill,
    examScope,
    cutoff,
    prevCutoff,
    buildStandardFilterSql,
  } = input;

  const standardFilterSql2 = buildStandardFilterSql(2, 'es', 'e');
  const scopeFilterSql3 = `(
    $3::text = 'all'
    OR ($3::text = 'full_test' AND COALESCE(ea.section_filter, 'all') = 'all')
    OR ($3::text = 'skill_only' AND COALESCE(ea.section_filter, 'all') <> 'all')
  )`;
  const attemptSkillFilterSql4 = `(
    $4::text = 'all'
    OR lower(COALESCE(ea.section_filter, 'all')) = $4::text
    OR (
      COALESCE(ea.section_filter, 'all') = 'all'
      AND EXISTS (
        SELECT 1
        FROM sections sec_f
        JOIN skills sk_f ON sk_f.id = sec_f.skill_id
        WHERE sec_f.version_id = ea.version_id
          AND lower(sk_f.code) = $4::text
      )
    )
  )`;

  const [
    summaryRes,
    prevSummaryRes,
    histogramRes,
    scoreTrendRes,
    skillRes,
    teilWeaknessRes,
    filteredWrongRes,
  ] = await Promise.all([
    executor.query<{
      total_attempts: number;
      full_test_attempts: number;
      skill_only_attempts: number;
      completed_attempts: number;
      missing_results_count: number;
      graded_count: number;
      passed_count: number;
      full_test_graded: number;
      full_test_avg_pct: string | null;
      skill_only_graded: number;
      skill_only_avg_pct: string | null;
    }>(
      `SELECT
         COUNT(DISTINCT ea.id)::int AS total_attempts,
         COUNT(DISTINCT ea.id) FILTER (WHERE COALESCE(ea.section_filter, 'all') = 'all')::int AS full_test_attempts,
         COUNT(DISTINCT ea.id) FILTER (WHERE COALESCE(ea.section_filter, 'all') <> 'all')::int AS skill_only_attempts,
         COUNT(DISTINCT ea.id) FILTER (WHERE ea.status IN ('submitted', 'graded'))::int AS completed_attempts,
         COUNT(DISTINCT ea.id) FILTER (WHERE ea.status = 'submitted' AND r.id IS NULL)::int AS missing_results_count,
         COUNT(DISTINCT r.id)::int AS graded_count,
         COUNT(DISTINCT r.id) FILTER (WHERE r.benchmark_status_code = 'pass')::int AS passed_count,
         COUNT(DISTINCT r.id) FILTER (WHERE COALESCE(ea.section_filter, 'all') = 'all')::int AS full_test_graded,
         ROUND(AVG(r.percentage) FILTER (WHERE COALESCE(ea.section_filter, 'all') = 'all'), 1)::text AS full_test_avg_pct,
         COUNT(DISTINCT r.id) FILTER (WHERE COALESCE(ea.section_filter, 'all') <> 'all')::int AS skill_only_graded,
         ROUND(AVG(r.percentage) FILTER (WHERE COALESCE(ea.section_filter, 'all') <> 'all'), 1)::text AS skill_only_avg_pct
       FROM exam_attempts ea
       JOIN exam_versions ev ON ev.id = ea.version_id
       JOIN exams e ON e.id = ev.exam_id
       JOIN exam_standards es ON es.id = e.standard_id
       LEFT JOIN results r ON r.attempt_id = ea.id
       WHERE ($1::timestamptz IS NULL OR ea.started_at >= $1)
         AND ${standardFilterSql2}
         AND ${scopeFilterSql3}
         AND ${attemptSkillFilterSql4}`,
      [cutoff, standard, examScope, skill],
    ),
    cutoff && prevCutoff
      ? executor.query<{
          prev_total_attempts: number;
          prev_graded_count: number;
          prev_passed_count: number;
          prev_full_test_graded: number;
          prev_full_test_avg_pct: string | null;
        }>(
          `SELECT
             COUNT(DISTINCT ea.id)::int AS prev_total_attempts,
             COUNT(DISTINCT r.id)::int AS prev_graded_count,
             COUNT(DISTINCT r.id) FILTER (WHERE r.benchmark_status_code = 'pass')::int AS prev_passed_count,
             COUNT(DISTINCT r.id) FILTER (WHERE COALESCE(ea.section_filter, 'all') = 'all')::int AS prev_full_test_graded,
             ROUND(AVG(r.percentage) FILTER (WHERE COALESCE(ea.section_filter, 'all') = 'all'), 1)::text AS prev_full_test_avg_pct
           FROM exam_attempts ea
           JOIN exam_versions ev ON ev.id = ea.version_id
           JOIN exams e ON e.id = ev.exam_id
           JOIN exam_standards es ON es.id = e.standard_id
           LEFT JOIN results r ON r.attempt_id = ea.id
           WHERE ea.started_at >= $5
             AND ea.started_at < $1
             AND ${standardFilterSql2}
             AND ${scopeFilterSql3}
             AND ${attemptSkillFilterSql4}`,
          [cutoff, standard, examScope, skill, prevCutoff],
        )
      : Promise.resolve({ rows: [] }),
    executor.query<{
      b0_20: number;
      b21_40: number;
      b41_60: number;
      b61_80: number;
      b81_100: number;
    }>(
      `SELECT
         COUNT(*) FILTER (WHERE r.percentage <= 20)::int AS b0_20,
         COUNT(*) FILTER (WHERE r.percentage > 20 AND r.percentage <= 40)::int AS b21_40,
         COUNT(*) FILTER (WHERE r.percentage > 40 AND r.percentage <= 60)::int AS b41_60,
         COUNT(*) FILTER (WHERE r.percentage > 60 AND r.percentage <= 80)::int AS b61_80,
         COUNT(*) FILTER (WHERE r.percentage > 80)::int AS b81_100
       FROM results r
       JOIN exam_attempts ea ON ea.id = r.attempt_id
       JOIN exam_versions ev ON ev.id = ea.version_id
       JOIN exams e ON e.id = ev.exam_id
       JOIN exam_standards es ON es.id = e.standard_id
       WHERE ($1::timestamptz IS NULL OR ea.started_at >= $1)
         AND ${standardFilterSql2}
         AND ${scopeFilterSql3}
         AND ${attemptSkillFilterSql4}`,
      [cutoff, standard, examScope, skill],
    ),
    executor.query<RawAcademicDailyRow>(
      `SELECT
         to_char((COALESCE(r.graded_at, ea.started_at) AT TIME ZONE 'Asia/Ho_Chi_Minh')::date, 'YYYY-MM-DD') AS day_vn,
         COUNT(r.id)::int AS graded_count,
         ROUND(AVG(r.percentage), 1)::text AS avg_score_pct,
         ROUND(
           (COUNT(*) FILTER (WHERE r.benchmark_status_code = 'pass')::numeric / NULLIF(COUNT(*), 0)) * 100,
           1
         )::text AS pass_rate_pct
       FROM results r
       JOIN exam_attempts ea ON ea.id = r.attempt_id
       JOIN exam_versions ev ON ev.id = ea.version_id
       JOIN exams e ON e.id = ev.exam_id
       JOIN exam_standards es ON es.id = e.standard_id
       WHERE ($1::timestamptz IS NULL OR ea.started_at >= $1)
         AND ${standardFilterSql2}
         AND ${scopeFilterSql3}
         AND ${attemptSkillFilterSql4}
       GROUP BY 1
       ORDER BY 1 ASC`,
      [cutoff, standard, examScope, skill],
    ),
    executor.query<{
      skill_code: string;
      skill_name: string;
      section_count: number;
      avg_pct: string | null;
    }>(
      `SELECT
         lower(sk.code) AS skill_code,
         sk.name AS skill_name,
         COUNT(rss.id)::int AS section_count,
         ROUND(
           AVG(CASE WHEN rss.max_score > 0 THEN (rss.score / rss.max_score) * 100 ELSE NULL END),
           1
         )::text AS avg_pct
       FROM result_section_scores rss
       JOIN results r ON r.id = rss.result_id
       JOIN exam_attempts ea ON ea.id = r.attempt_id
       JOIN exam_versions ev ON ev.id = ea.version_id
       JOIN exams e ON e.id = ev.exam_id
       JOIN exam_standards es ON es.id = e.standard_id
       JOIN sections sec ON sec.id = rss.section_id
       JOIN skills sk ON sk.id = sec.skill_id
       WHERE ($1::timestamptz IS NULL OR ea.started_at >= $1)
         AND ${standardFilterSql2}
         AND ${scopeFilterSql3}
         AND ($4::text = 'all' OR lower(sk.code) = $4::text)
       GROUP BY sk.id, sk.code, sk.name`,
      [cutoff, standard, examScope, skill],
    ),
    executor.query<{
      standard_code: string;
      level_code: string;
      skill_code: string;
      section_order: number;
      section_title: string;
      graded_items_count: number;
      wrong_items_count: number;
      wrong_rate_pct: string | null;
    }>(
      `SELECT
         es.code AS standard_code,
         lv.code AS level_code,
         lower(sk.code) AS skill_code,
         sec.section_order,
         sec.title AS section_title,
         COUNT(ris.id)::int AS graded_items_count,
         COUNT(ris.id) FILTER (WHERE NOT ris.is_correct)::int AS wrong_items_count,
         ROUND(
           (COUNT(ris.id) FILTER (WHERE NOT ris.is_correct)::numeric / NULLIF(COUNT(ris.id), 0)) * 100,
           1
         )::text AS wrong_rate_pct
       FROM result_item_scores ris
       JOIN results r ON r.id = ris.result_id
       JOIN exam_attempts ea ON ea.id = r.attempt_id
       JOIN questions q ON q.id = ris.question_id
       JOIN sections sec ON sec.id = q.section_id
       JOIN skills sk ON sk.id = sec.skill_id
       JOIN exam_versions ev ON ev.id = ea.version_id
       JOIN exams e ON e.id = ev.exam_id
       JOIN exam_standards es ON es.id = e.standard_id
       JOIN levels lv ON lv.id = e.level_id
       WHERE ($1::timestamptz IS NULL OR COALESCE(ea.started_at, r.graded_at) >= $1)
         AND ${standardFilterSql2}
         AND ${scopeFilterSql3}
         AND ($4::text = 'all' OR lower(sk.code) = $4::text)
       GROUP BY es.code, lv.code, sk.code, sec.section_order, sec.title
       HAVING COUNT(ris.id) > 0
       ORDER BY (COUNT(ris.id) FILTER (WHERE NOT ris.is_correct)::numeric / NULLIF(COUNT(ris.id), 0)) DESC NULLS LAST,
                wrong_items_count DESC,
                sec.section_order ASC
       LIMIT 8`,
      [cutoff, standard, examScope, skill],
    ),
    executor.query<{
      source_question_id: string;
      prompt_text: string;
      skill: string;
      section_title: string;
      exam_slug: string;
      exam_title: string;
      attempt_count: number;
      wrong_count: number;
    }>(
      `SELECT
         q.source_question_id,
         q.prompt_text,
         sk.code AS skill,
         sec.title AS section_title,
         e.slug AS exam_slug,
         e.title AS exam_title,
         COUNT(*)::int AS attempt_count,
         COUNT(*) FILTER (WHERE NOT ris.is_correct)::int AS wrong_count
       FROM result_item_scores ris
       JOIN results r ON r.id = ris.result_id
       JOIN exam_attempts ea ON ea.id = r.attempt_id
       JOIN questions q ON q.id = ris.question_id
       JOIN sections sec ON sec.id = q.section_id
       JOIN skills sk ON sk.id = sec.skill_id
       JOIN exam_versions ev ON ev.id = q.version_id
       JOIN exams e ON e.id = ev.exam_id
       JOIN exam_standards es ON es.id = e.standard_id
       WHERE ($1::timestamptz IS NULL OR COALESCE(ea.started_at, r.graded_at) >= $1)
         AND ${standardFilterSql2}
         AND ${scopeFilterSql3}
         AND ($4::text = 'all' OR lower(sk.code) = $4::text)
       GROUP BY q.id, q.source_question_id, q.prompt_text, sk.code, sec.title, e.slug, e.title
       HAVING COUNT(*) FILTER (WHERE NOT ris.is_correct) > 0
       ORDER BY wrong_count DESC, attempt_count DESC, q.question_order ASC
       LIMIT 25`,
      [cutoff, standard, examScope, skill],
    ),
  ]);

  const sumRow = summaryRes.rows[0];
  const prevRow = prevSummaryRes.rows[0];

  const totalAttempts = sumRow?.total_attempts ?? 0;
  const fullTestAttempts = sumRow?.full_test_attempts ?? 0;
  const skillOnlyAttempts = sumRow?.skill_only_attempts ?? 0;
  const completedAttempts = sumRow?.completed_attempts ?? 0;
  const gradedCount = sumRow?.graded_count ?? 0;
  const passRatePct = toPctOrNull(sumRow?.passed_count ?? 0, gradedCount);
  const fullTestGradedCount = sumRow?.full_test_graded ?? 0;
  const fullTestAverageScorePct =
    fullTestGradedCount > 0 && sumRow?.full_test_avg_pct !== null && sumRow?.full_test_avg_pct !== undefined
      ? Number(sumRow.full_test_avg_pct)
      : null;

  const prevPassRatePct =
    cutoff && prevCutoff && (prevRow?.prev_graded_count ?? 0) > 0
      ? toPctOrNull(prevRow?.prev_passed_count ?? 0, prevRow?.prev_graded_count ?? 0)
      : null;
  const prevFullTestAvg =
    cutoff &&
    prevCutoff &&
    (prevRow?.prev_full_test_graded ?? 0) > 0 &&
    prevRow?.prev_full_test_avg_pct !== null &&
    prevRow?.prev_full_test_avg_pct !== undefined
      ? Number(prevRow.prev_full_test_avg_pct)
      : null;

  const histRow = histogramRes.rows[0];
  const countsByKey = {
    '0-20': histRow?.b0_20 ?? 0,
    '21-40': histRow?.b21_40 ?? 0,
    '41-60': histRow?.b41_60 ?? 0,
    '61-80': histRow?.b61_80 ?? 0,
    '81-100': histRow?.b81_100 ?? 0,
  };
  const totalHist = Object.values(countsByKey).reduce((s, c) => s + c, 0);
  const scoreHistogram: ScoreHistogramBucketValue[] = SCORE_HISTOGRAM_BUCKET_SPECS.map((spec) => {
    const count = countsByKey[spec.key];
    return {
      ...spec,
      count,
      pct: totalHist > 0 ? Math.round((count / totalHist) * 100) : null,
    };
  });

  const skillByCode = new Map(
    skillRes.rows
      .filter((r) => Boolean(r?.skill_code))
      .map((r) => [r.skill_code.toLowerCase(), r]),
  );
  const selectedSkills =
    skill === 'all' ? CORE_SKILL_META : CORE_SKILL_META.filter((m) => m.code === skill);
  const skillPerformance: AcademicSkillDetailItem[] = selectedSkills.map((meta) => {
    const found = skillByCode.get(meta.code);
    const sectionCount = Number(found?.section_count ?? 0);
    const avgScorePct =
      found && found.avg_pct !== null && found.avg_pct !== undefined && sectionCount > 0
        ? Number(found.avg_pct)
        : null;
    const statusNote =
      avgScorePct !== null
        ? `${sectionCount} lượt phần thi${sectionCount < 5 ? ' · Mẫu nhỏ (<5)' : ''}`
        : meta.isAutoGraded
          ? 'N/A · Chưa có lượt chấm trong bộ lọc'
          : 'N/A · Chưa chấm tự động';
    return {
      skillCode: meta.code,
      skillName: meta.name,
      sectionCount,
      avgScorePct,
      isSmallSample: sectionCount > 0 && sectionCount < 5,
      isAutoGraded: meta.isAutoGraded,
      statusNote,
    };
  });

  const teilWeaknesses: AcademicTeilWeaknessItem[] = teilWeaknessRes.rows
    .filter(
      (row) =>
        Boolean(row?.standard_code) &&
        Boolean(row?.level_code) &&
        Boolean(row?.section_title) &&
        row?.wrong_items_count !== undefined,
    )
    .map((row) => ({
      key: `${row.standard_code}-${row.level_code}-${row.skill_code}-${row.section_order}`,
      standardCode: row.standard_code,
      levelCode: row.level_code,
      skillCode: row.skill_code,
      sectionOrder: Number(row.section_order ?? 1),
      sectionTitle: row.section_title,
      gradedItemsCount: Number(row.graded_items_count ?? 0),
      wrongItemsCount: Number(row.wrong_items_count ?? 0),
      wrongRatePct: row.wrong_rate_pct !== null ? Number(row.wrong_rate_pct) : 0,
      isSmallSample: Number(row.graded_items_count ?? 0) < 5,
    }));

  const filteredTopWrongQuestions: AcademicWrongQuestionRow[] = filteredWrongRes.rows.map(
    (row) => ({
      sourceQuestionId: row.source_question_id,
      promptText: row.prompt_text,
      skill: row.skill,
      sectionTitle: row.section_title,
      examSlug: row.exam_slug,
      examTitle: row.exam_title,
      attemptCount: row.attempt_count,
      wrongCount: row.wrong_count,
      wrongRatePct:
        row.attempt_count > 0 ? Math.round((row.wrong_count / row.attempt_count) * 100) : 0,
      isSmallSample: row.attempt_count < 5,
      smallSampleWarning:
        row.attempt_count < 5
          ? 'Cỡ mẫu nhỏ (< 5 lượt chấm) — chưa đủ kết luận học thuật'
          : null,
    }),
  );

  return {
    filters: { skill, examScope },
    totalAttempts,
    fullTestAttempts,
    skillOnlyAttempts,
    completedAttempts,
    completionRatePct: toPctOrNull(completedAttempts, totalAttempts),
    missingResultsCount: sumRow?.missing_results_count ?? 0,
    gradedCount,
    fullTestGradedCount,
    fullTestAverageScorePct,
    skillOnlyGradedCount: sumRow?.skill_only_graded ?? 0,
    skillOnlyAverageScorePct:
      (sumRow?.skill_only_graded ?? 0) > 0 &&
      sumRow?.skill_only_avg_pct !== null &&
      sumRow?.skill_only_avg_pct !== undefined
        ? Number(sumRow.skill_only_avg_pct)
        : null,
    passRatePct,
    isSmallSamplePassRate: gradedCount > 0 && gradedCount < 5,
    attemptsComparison: computePeriodComparison({
      current: totalAttempts,
      previous: cutoff && prevCutoff ? (prevRow?.prev_total_attempts ?? 0) : null,
      range,
      unit: 'count',
    }),
    passRateComparison: computePeriodComparison({
      current: passRatePct,
      previous: prevPassRatePct,
      range,
      unit: 'pct',
    }),
    fullTestScoreComparison: computePeriodComparison({
      current: fullTestAverageScorePct,
      previous: prevFullTestAvg,
      range,
      unit: 'pct',
    }),
    scoreHistogram,
    scoreTrend: buildAcademicScoreTrendPoints(scoreTrendRes.rows),
    skillPerformance,
    teilWeaknesses,
    filteredTopWrongQuestions,
  };
}

const LESSON_TYPE_LABEL_MAP: Record<string, string> = {
  diktat: 'Diktat (Chính tả nghe)',
  shadowing: 'Shadowing (Nhại âm)',
  hoeren: 'Hören (Luyện nghe)',
  lesen: 'Lesen (Luyện đọc)',
  schreiben: 'Schreiben (Luyện viết)',
  sprechen: 'Sprechen (Luyện nói)',
};

export async function fetchContentIntelligenceData(input: {
  executor: AdminQueryExecutor;
  standard: DashboardExamStandard;
  dataOrigin?: DashboardDataOriginFilter;
  includeLeads?: boolean;
  cutoff: Date | null;
  buildStandardFilterSql: (paramIndex: number, standardAlias?: string, examAlias?: string) => string;
  draftPipeline: {
    draft: number;
    aiChecked: number;
    approved: number;
    rejected: number;
    published: number;
    stalePendingOver48h: number;
  } | null;
}): Promise<ContentIntelligenceData> {
  const {
    executor,
    standard,
    dataOrigin = 'demo',
    includeLeads = false,
    cutoff,
    buildStandardFilterSql,
    draftPipeline,
  } = input;
  const standardFilter1 = buildStandardFilterSql(1, 'es', 'e');
  const standardFilter2 = buildStandardFilterSql(2, 'es', 'e');

  const formatAndLeadPromise = fetchContentFormatAndLeadAnalytics({
    executor,
    standard,
    dataOrigin,
    cutoff,
    includeLeads,
    buildStandardFilterSql,
  });

  const [
    examInvRes,
    lessonInvRes,
    turnaroundRes,
    staleDraftsRes,
    assetStatsRes,
    examCoverageRes,
    lessonCoverageRes,
    examUsageRes,
  ] = await Promise.all([
    executor.query<{
      total_exams: number;
      published_exams: number;
      published_questions_count: number;
    }>(
      `SELECT
         COUNT(DISTINCT c_e.id)::int AS total_exams,
         COUNT(DISTINCT c_e.id) FILTER (WHERE ev_pub.id IS NOT NULL)::int AS published_exams,
         COUNT(DISTINCT c_q.id)::int AS published_questions_count
       FROM exams c_e
       JOIN exam_standards es ON es.id = c_e.standard_id
       LEFT JOIN exam_versions ev_pub ON ev_pub.exam_id = c_e.id AND ev_pub.status = 'published'
       LEFT JOIN questions c_q ON c_q.version_id = ev_pub.id
       WHERE c_e.is_active = true
         AND ${buildStandardFilterSql(1, 'es', 'c_e')}`,
      [standard],
    ),
    executor.query<{
      total_lessons: number;
      published_lessons: number;
      draft_lessons: number;
      archived_lessons: number;
      audio_lessons_missing_fk: number;
    }>(
      `SELECT
         COUNT(*)::int AS total_lessons,
         COUNT(*) FILTER (WHERE status = 'published')::int AS published_lessons,
         COUNT(*) FILTER (WHERE status = 'draft')::int AS draft_lessons,
         COUNT(*) FILTER (WHERE status = 'archived')::int AS archived_lessons,
         COUNT(*) FILTER (WHERE lesson_type IN ('diktat', 'hoeren', 'shadowing', 'sprechen') AND audio_asset_id IS NULL)::int AS audio_lessons_missing_fk
       FROM learning_lessons`,
    ),
    executor.query<{
      completed_drafts_count: number;
      avg_turnaround_hours: string | null;
    }>(
      `SELECT
         COUNT(*) FILTER (WHERE published_at IS NOT NULL)::int AS completed_drafts_count,
         ROUND(AVG(EXTRACT(EPOCH FROM (published_at - created_at)) / 3600.0) FILTER (WHERE published_at IS NOT NULL)::numeric, 1)::text AS avg_turnaround_hours
       FROM admin_exam_drafts`,
    ),
    executor.query<{
      id: string;
      exam_code: string;
      title: string;
      cefr_level: string;
      provider_format: string;
      workflow_status: string;
      updated_at: string;
    }>(
      `SELECT
         id::text AS id,
         exam_code,
         title,
         cefr_level,
         provider_format,
         workflow_status,
         updated_at::text AS updated_at
       FROM admin_exam_drafts
       WHERE workflow_status IN ('draft', 'ai_checked', 'teacher_approved', 'approved')
         AND updated_at < NOW() - INTERVAL '48 hours'
       ORDER BY updated_at ASC
       LIMIT 10`,
    ),
    executor.query<{
      total_audio_assets: number;
      verified_audio_assets: number;
      pending_audio_assets: number;
      failed_or_missing_audio_assets: number;
      audio_missing_size_count: number;
      audio_with_size_count: number;
      verified_audio_bytes: string;
      orphan_audio_assets_count: number;
    }>(
      `SELECT
         COUNT(*) FILTER (WHERE a.asset_type LIKE 'audio%')::int AS total_audio_assets,
         COUNT(*) FILTER (WHERE a.asset_type LIKE 'audio%' AND a.upload_status = 'verified')::int AS verified_audio_assets,
         COUNT(*) FILTER (WHERE a.asset_type LIKE 'audio%' AND a.upload_status = 'pending')::int AS pending_audio_assets,
         COUNT(*) FILTER (WHERE a.asset_type LIKE 'audio%' AND a.upload_status IN ('missing', 'failed'))::int AS failed_or_missing_audio_assets,
         COUNT(*) FILTER (WHERE a.asset_type LIKE 'audio%' AND COALESCE(a.file_size_bytes, 0) <= 0)::int AS audio_missing_size_count,
         COUNT(*) FILTER (WHERE a.asset_type LIKE 'audio%' AND COALESCE(a.file_size_bytes, 0) > 0)::int AS audio_with_size_count,
         COALESCE(SUM(CASE WHEN a.asset_type LIKE 'audio%' AND a.upload_status = 'verified' AND COALESCE(a.file_size_bytes, 0) > 0 THEN a.file_size_bytes ELSE 0 END), 0)::bigint::text AS verified_audio_bytes,
         COUNT(*) FILTER (
           WHERE a.asset_type LIKE 'audio%'
             AND NOT EXISTS (SELECT 1 FROM stimuli st WHERE st.asset_id = a.id)
             AND NOT EXISTS (SELECT 1 FROM learning_lessons ll WHERE ll.audio_asset_id = a.id)
         )::int AS orphan_audio_assets_count
       FROM assets a`,
    ),
    executor.query<{
      standard_code: string;
      standard_name: string;
      level_code: string;
      published_exams: number;
    }>(
      `SELECT
         es.code AS standard_code,
         es.name AS standard_name,
         lv.code AS level_code,
         COUNT(DISTINCT e.id) FILTER (WHERE ev_pub.id IS NOT NULL)::int AS published_exams
       FROM exams e
       JOIN exam_standards es ON es.id = e.standard_id
       JOIN levels lv ON lv.id = e.level_id
       LEFT JOIN exam_versions ev_pub ON ev_pub.exam_id = e.id AND ev_pub.status = 'published'
       WHERE e.is_active = true
         AND ${standardFilter1}
       GROUP BY es.code, es.name, lv.code, lv.rank_order
       ORDER BY published_exams DESC, es.name ASC, lv.rank_order ASC`,
      [standard],
    ),
    executor.query<{
      lesson_type: string;
      total_cnt: number;
      published_cnt: number;
      missing_audio_fk_cnt: number;
    }>(
      `SELECT
         lesson_type,
         COUNT(*)::int AS total_cnt,
         COUNT(*) FILTER (WHERE status = 'published')::int AS published_cnt,
         COUNT(*) FILTER (WHERE lesson_type IN ('diktat', 'hoeren', 'shadowing', 'sprechen') AND audio_asset_id IS NULL)::int AS missing_audio_fk_cnt
       FROM learning_lessons
       GROUP BY lesson_type
       ORDER BY published_cnt DESC, total_cnt DESC, lesson_type ASC`,
    ),
    executor.query<{
      exam_id: string;
      slug: string;
      title: string;
      standard_name: string;
      level_code: string;
      attempts_count: number;
      completed_attempts: number;
      incomplete_attempts: number;
    }>(
      `SELECT
         e.id::text AS exam_id,
         e.slug,
         e.title,
         es.name AS standard_name,
         lv.code AS level_code,
         COUNT(DISTINCT ea.id)::int AS attempts_count,
         COUNT(DISTINCT ea.id) FILTER (WHERE ea.status IN ('submitted', 'graded'))::int AS completed_attempts,
         COUNT(DISTINCT ea.id) FILTER (
           WHERE ea.status IN ('abandoned', 'expired')
              OR (ea.status = 'in_progress' AND ea.expires_at < NOW())
         )::int AS incomplete_attempts
       FROM exams e
       JOIN exam_standards es ON es.id = e.standard_id
       JOIN levels lv ON lv.id = e.level_id
       JOIN exam_versions ev_pub ON ev_pub.exam_id = e.id AND ev_pub.status = 'published'
       LEFT JOIN exam_attempts ea
         ON ea.version_id = ev_pub.id
         AND ($1::timestamptz IS NULL OR ea.started_at >= $1)
       WHERE e.is_active = true
         AND ${standardFilter2}
       GROUP BY e.id, e.slug, e.title, es.name, lv.code, lv.rank_order
       ORDER BY attempts_count DESC, completed_attempts DESC, e.title ASC`,
      [cutoff, standard],
    ),
  ]);

  let audioUsageViewAvailable = true;
  let examAudioPlayRecords: number | null = 0;
  let examAudioTotalPlays: number | null = 0;
  try {
    const audioRes = await executor.query<{
      total_play_records: number;
      total_play_count: number;
    }>(
      `SELECT
         COUNT(*)::int AS total_play_records,
         COALESCE(SUM(c_aap.play_count), 0)::int AS total_play_count
       FROM v_staff_audio_usage_summary c_aap`,
    );
    const aRow = audioRes.rows[0];
    examAudioPlayRecords = Number(aRow?.total_play_records ?? 0);
    examAudioTotalPlays = Number(aRow?.total_play_count ?? 0);
  } catch (err) {
    if (!isMissingRelationError(err)) throw err;
    audioUsageViewAvailable = false;
    examAudioPlayRecords = null;
    examAudioTotalPlays = null;
  }

  const exInv = examInvRes.rows[0];
  const lsInv = lessonInvRes.rows[0];
  const trRow = turnaroundRes.rows[0];
  const assetRow = assetStatsRes.rows[0];

  const publishedExamsCount = Number(exInv?.published_exams ?? 0);
  const totalExamsCount = Number(exInv?.total_exams ?? 0);
  const publishedQuestionsCount = Number(exInv?.published_questions_count ?? 0);
  const publishedLessonsCount = Number(lsInv?.published_lessons ?? 0);
  const draftLessonsCount = Number(lsInv?.draft_lessons ?? 0);
  const archivedLessonsCount = Number(lsInv?.archived_lessons ?? 0);
  const totalLessonsCount = Number(lsInv?.total_lessons ?? 0);
  const lessonsMissingAudioFkCount = Number(lsInv?.audio_lessons_missing_fk ?? 0);

  const verifiedAudioAssetsCount = Number(assetRow?.verified_audio_assets ?? 0);
  const totalAudioAssetsCount = Number(assetRow?.total_audio_assets ?? 0);
  const audioMissingSizeCount = Number(assetRow?.audio_missing_size_count ?? 0);
  const audioWithSizeCount = Number(assetRow?.audio_with_size_count ?? 0);
  const verifiedAudioBytes = Number(assetRow?.verified_audio_bytes ?? 0);
  const verifiedAudioMb =
    audioWithSizeCount > 0 && verifiedAudioBytes > 0
      ? Math.round((verifiedAudioBytes / (1024 * 1024)) * 100) / 100
      : null;
  const orphanAudioAssetsCount = Number(assetRow?.orphan_audio_assets_count ?? 0);

  const awaitingReviewDraftsCount =
    (draftPipeline?.aiChecked ?? 0) + (draftPipeline?.approved ?? 0);
  const draftEditingCount = (draftPipeline?.draft ?? 0) + (draftPipeline?.rejected ?? 0);
  const pendingDraftsCount = awaitingReviewDraftsCount + draftEditingCount;
  const stalePendingOver48hCount = draftPipeline?.stalePendingOver48h ?? 0;

  const statusBreakdown: ContentStatusSlice[] = [
    {
      key: 'published',
      label: 'Đã xuất bản',
      examsCount: publishedExamsCount,
      lessonsCount: publishedLessonsCount,
      totalCount: publishedExamsCount + publishedLessonsCount,
      color: '#059669',
    },
    {
      key: 'pending_review',
      label: 'Chờ kiểm duyệt',
      examsCount: awaitingReviewDraftsCount,
      lessonsCount: 0,
      totalCount: awaitingReviewDraftsCount,
      color: '#D97706',
    },
    {
      key: 'draft',
      label: 'Bản nháp',
      examsCount: draftEditingCount,
      lessonsCount: draftLessonsCount,
      totalCount: draftEditingCount + draftLessonsCount,
      color: '#64748B',
    },
  ];
  if (archivedLessonsCount > 0) {
    statusBreakdown.push({
      key: 'archived',
      label: 'Lưu trữ',
      examsCount: 0,
      lessonsCount: archivedLessonsCount,
      totalCount: archivedLessonsCount,
      color: '#94A3B8',
    });
  }

  const coverageItems: ContentCoverageItem[] = [
    ...examCoverageRes.rows
      .filter((r) => Boolean(r?.standard_name) && Number(r?.published_exams ?? 0) > 0)
      .map((r) => ({
        key: `exam-${r.standard_code}-${r.level_code}`,
        label: `Đề thi · ${r.standard_name} ${r.level_code}`,
        category: 'exam' as const,
        count: Number(r.published_exams ?? 0),
        detailNote: 'Đề đang phát hành',
        color: '#DA2527',
      })),
    ...lessonCoverageRes.rows
      .filter((r) => Boolean(r?.lesson_type))
      .map((r) => ({
        key: `lesson-${r.lesson_type}`,
        label: `Bài học · ${LESSON_TYPE_LABEL_MAP[r.lesson_type] ?? r.lesson_type}`,
        category: 'lesson' as const,
        count: Number(r.published_cnt ?? 0),
        detailNote:
          Number(r.missing_audio_fk_cnt ?? 0) > 0
            ? `${r.published_cnt} phát hành · ${r.missing_audio_fk_cnt} thiếu audio FK`
            : `${r.published_cnt}/${r.total_cnt} phát hành`,
        color: '#0284C7',
      })),
  ];

  const mappedUsage: ContentTopExamRow[] = examUsageRes.rows
    .filter((r) => Boolean(r?.slug) && Boolean(r?.title))
    .map((r) => {
      const attemptsCount = Number(r.attempts_count ?? 0);
      const completedAttempts = Number(r.completed_attempts ?? 0);
      const incompleteAttempts = Number(r.incomplete_attempts ?? 0);
      return {
        examId: r.exam_id,
        slug: r.slug,
        title: r.title,
        standardName: r.standard_name,
        levelCode: r.level_code,
        attemptsCount,
        completedAttempts,
        completionRatePct: toPctOrNull(completedAttempts, attemptsCount),
        incompleteRatePct: toPctOrNull(incompleteAttempts, attemptsCount),
        isSmallSample: attemptsCount > 0 && attemptsCount < 5,
      };
    });

  const topUsedExams = mappedUsage.filter((e) => e.attemptsCount > 0).slice(0, 8);
  const zeroUsageExams: ContentZeroUsageExamRow[] = mappedUsage
    .filter((e) => e.attemptsCount === 0)
    .map((e) => ({
      examId: e.examId,
      slug: e.slug,
      title: e.title,
      standardName: e.standardName,
      levelCode: e.levelCode,
    }));
  const highDropOffExams = mappedUsage.filter(
    (e) => e.attemptsCount >= 5 && e.incompleteRatePct !== null && e.incompleteRatePct > 40,
  );

  const staleDrafts: ContentStaleDraftRow[] = staleDraftsRes.rows
    .filter(
      (r) =>
        Boolean(r?.id) &&
        Boolean(r?.title) &&
        Boolean(r?.updated_at) &&
        !Number.isNaN(new Date(r.updated_at).getTime()),
    )
    .map((r) => ({
      id: r.id,
      examCode: r.exam_code,
      title: r.title,
      cefrLevel: r.cefr_level,
      providerFormat: r.provider_format,
      workflowStatus: r.workflow_status,
      updatedAtIso: new Date(r.updated_at).toISOString(),
    }));

  const attentionItems: ContentAttentionItem[] = [];
  if (stalePendingOver48hCount > 0) {
    attentionItems.push({
      id: 'content-stale-drafts',
      category: 'stale_draft',
      severity: 'warning',
      title: 'Bản nháp đề thi tồn đọng quá 48 giờ',
      detail: `${stalePendingOver48hCount} bản nháp chờ biên tập hoặc kiểm duyệt quá hạn 48 giờ cần xử lý.`,
      count: stalePendingOver48hCount,
      href: '/exams/reviews',
      actionLabel: 'Mở hàng đợi duyệt',
    });
  }
  if (zeroUsageExams.length > 0) {
    attentionItems.push({
      id: 'content-zero-usage-exams',
      category: 'zero_usage_exam',
      severity: 'info',
      title: 'Bộ đề đã xuất bản nhưng chưa có lượt làm',
      detail: `${zeroUsageExams.length}/${publishedExamsCount} bộ đề chưa phát sinh lượt làm bài nào trong khung thời gian lọc.`,
      count: zeroUsageExams.length,
      href: '/exams',
      actionLabel: 'Kiểm tra Ngân hàng đề',
    });
  }
  if (lessonsMissingAudioFkCount > 0) {
    attentionItems.push({
      id: 'content-lessons-missing-audio',
      category: 'missing_audio_fk',
      severity: 'info',
      title: 'Bài học âm thanh chưa gắn liên kết tài nguyên',
      detail: `${lessonsMissingAudioFkCount} bài học nghe/nói/chính tả chưa gắn khóa liên kết trực tiếp tới kho Audio (đường dẫn nằm trong nội dung).`,
      count: lessonsMissingAudioFkCount,
      href: '/lessons',
      actionLabel: 'Mở quản lý Bài học',
    });
  }
  if (audioMissingSizeCount > 0 || orphanAudioAssetsCount > 0) {
    attentionItems.push({
      id: 'content-assets-metadata',
      category: audioMissingSizeCount > 0 ? 'asset_metadata' : 'orphan_audio',
      severity: 'info',
      title: 'Tài nguyên Audio cần bổ sung metadata & kiểm tra sử dụng',
      detail: `${audioMissingSizeCount} tệp thiếu dung lượng byte · ${orphanAudioAssetsCount} tệp Audio chưa gắn vào câu hỏi hoặc bài học.`,
      count: Math.max(audioMissingSizeCount, orphanAudioAssetsCount),
      href: '/media',
      actionLabel: 'Mở kho tài nguyên',
    });
  }

  const completedDraftsCount = Number(trRow?.completed_drafts_count ?? 0);
  const turnaroundHoursAvg =
    completedDraftsCount > 0 && trRow?.avg_turnaround_hours !== null && trRow?.avg_turnaround_hours !== undefined
      ? Number(trRow.avg_turnaround_hours)
      : null;

  return {
    publishedExamsCount,
    totalExamsCount,
    targetExamsProposal: 47,
    publishedLessonsCount,
    draftLessonsCount,
    archivedLessonsCount,
    totalLessonsCount,
    publishedQuestionsCount,
    verifiedAudioAssetsCount,
    totalAudioAssetsCount,
    targetAudioProposal: 300,
    audioMissingSizeCount,
    audioWithSizeCount,
    verifiedAudioMb,
    orphanAudioAssetsCount,
    lessonsMissingAudioFkCount,
    pendingDraftsCount,
    awaitingReviewDraftsCount,
    draftEditingCount,
    stalePendingOver48hCount,
    completedDraftsCount,
    turnaroundHoursAvg,
    audioUsageViewAvailable,
    examAudioPlayRecords,
    examAudioTotalPlays,
    statusBreakdown,
    coverageItems,
    topUsedExams,
    zeroUsageExams,
    highDropOffExams,
    staleDrafts,
    attentionItems,
    formatAndLead: await formatAndLeadPromise,
    pendingPhase3Metrics: [
      {
        key: 'lesson-high-dropoff',
        label: 'Bài học có tỷ lệ bỏ dở cao',
        valueLabel: 'N/A',
        note: 'Chờ Phase 3 · Event Tracking',
        formulaTooltip:
          'Yêu cầu sự kiện bắt đầu và hoàn thành bài học ngoài bài thi trong luồng theo dõi học tập.',
      },
      {
        key: 'non-exam-audio-plays',
        label: 'Lượt nghe Audio ngoài bài thi',
        valueLabel: 'N/A',
        note:
          audioUsageViewAvailable
            ? `Chờ Phase 3 · Event Tracking (Audio trong bài thi hiện có ${examAudioTotalPlays ?? 0} lượt phát)`
            : 'Chờ Phase 3 · Event Tracking',
        formulaTooltip:
          'Luồng ghi lượt nghe bài học tự học sẽ được bổ sung ở Phase 3; thống kê Audio trong phòng thi đọc riêng từ security view.',
      },
      {
        key: 'learner-content-flags',
        label: 'Nội dung bị học viên báo lỗi',
        valueLabel: 'N/A',
        note: 'Chờ Phase 3 · Event Tracking',
        formulaTooltip: 'Chưa có luồng tiếp nhận báo lỗi trực tiếp trên từng bài học/câu hỏi.',
      },
      {
        key: 'lesson-zero-views',
        label: 'Bài học chưa có lượt xem (Zero-View)',
        valueLabel: 'N/A',
        note: 'Chờ Phase 3 · Event Tracking',
        formulaTooltip: 'Đề thi không có lượt làm đã đo trực tiếp; riêng lượt xem bài học chờ Phase 3.',
      },
    ],
  };
}

const LEAD_SIGNAL_LABEL_MAP: Record<string, string> = {
  registered_1on1_test: 'Đăng ký Test 1-1',
  timeline_urgent_1m: 'Mục tiêu thi gấp (<1 tháng)',
  timeline_1_3m: 'Mục tiêu thi 1–3 tháng',
  score_extreme_low: 'Điểm đầu vào thấp bất thường',
  score_near_pass: 'Điểm sát ngưỡng đạt chuẩn',
  goal_ausbildung_18b: 'Định hướng Ausbildung / §18b',
  full_exam_completed: 'Hoàn thành đề thi đầy đủ',
  multiple_replays: 'Nghe/làm lại nhiều lần',
  lifecycle_manual_update: 'Cập nhật phân nhóm thủ công',
  consent_revoked: 'Thu hồi đồng ý tư vấn',
  guardian_status_updated: 'Cập nhật xác minh phụ huynh',
};

const EXAM_TIMELINE_LABEL_MAP: Record<string, string> = {
  '1m': 'Trong 1 tháng tới',
  '1_3m': '1 – 3 tháng tới',
  '3_6m': '3 – 6 tháng tới',
  gt6m: 'Trên 6 tháng',
  unknown: 'Chưa xác định mốc thi',
};

export async function fetchGrowthAnalyticsData(input: {
  executor: AdminQueryExecutor;
  range: DashboardDateRange;
  standard: DashboardExamStandard;
  dataOrigin?: DashboardDataOriginFilter;
  cutoff: Date | null;
  prevCutoff: Date | null;
  now: Date;
  buildStandardFilterSql: (paramIndex: number, standardAlias?: string, examAlias?: string) => string;
  conversion: {
    totalLeads: number;
    phoneVerifiedCount: number;
    educationConsentCount: number;
    careerMarketingConsentCount: number;
    guardianVerifiedOrAdultCount: number;
    eligibleForCrmCount: number;
    crmConfirmedCount: number | null;
    crmConfigured: boolean;
    crmStatusLabel: string;
    crmSyncRatePct: number | null;
    under18PendingGuardianLeads: number;
    funnel: GrowthFunnelStepInput[];
  };
  newLeadsInPeriod: number;
  newLeadsComparison: PeriodComparisonDelta;
  eligibleLeadsComparison: PeriodComparisonDelta;
  leadTiers: Array<{ key: 'hot' | 'warm' | 'nurture' | 'unclassified'; label: string; count: number }>;
  lifecycleGroups: Array<{
    key:
      | 'seed_under18'
      | 'ausbildung_ready'
      | 'university_18b'
      | 'skilled_worker_18b'
      | 'general_referral'
      | 'unclassified';
    label: string;
    count: number;
  }>;
}): Promise<GrowthAnalyticsData> {
  const {
    executor,
    range,
    standard,
    dataOrigin = 'demo',
    cutoff,
    prevCutoff,
    now,
    buildStandardFilterSql,
    conversion,
    newLeadsInPeriod,
    newLeadsComparison,
    eligibleLeadsComparison,
    leadTiers,
    lifecycleGroups,
  } = input;

  const attributionAndCostPromise = fetchGrowthAttributionCostAndScorecard({
    executor,
    range,
    standard,
    dataOrigin,
    cutoff,
    now,
    buildStandardFilterSql,
  });
  const pipelinePromise = fetchPqlAndRichnessAnalytics({
    executor,
    dataOrigin,
    cutoff,
    includeLeadsAndPipeline: true,
  });

  const standardFilter2 = buildStandardFilterSql(2, 'es', 'e');
  const standardFilter3 = buildStandardFilterSql(3, 'es', 'e');
  const isCrmEligibleSql = buildCrmEligibleSql('g_ld', 'g_lr', 'g_gd');
  const latestCareerConsentSubquery = buildLatestConsentSubquery('g_lr.id', 'shd_career');

  const [
    currentDailyRes,
    prevDailyRes,
    prevPhoneVerifiedRes,
    revocationRes,
    timelinesRes,
    signalsRes,
  ] = await Promise.all([
    executor.query<RawGrowthDailyRow>(
      `SELECT
         to_char((COALESCE(ea.started_at, g_ld.created_at) AT TIME ZONE 'Asia/Ho_Chi_Minh')::date, 'YYYY-MM-DD') AS day_vn,
         COUNT(DISTINCT g_ld.id)::int AS new_leads,
         COUNT(DISTINCT g_ld.id) FILTER (WHERE ${isCrmEligibleSql})::int AS eligible_leads
       FROM leads g_ld
       JOIN v_masked_learners g_lr ON g_lr.id = g_ld.learner_id
       LEFT JOIN v_masked_guardians g_gd ON g_gd.learner_id = g_lr.id
       LEFT JOIN exam_attempts ea ON ea.id = g_ld.latest_attempt_id
       LEFT JOIN exam_versions ev ON ev.id = ea.version_id
       LEFT JOIN exams e ON e.id = ev.exam_id
       LEFT JOIN exam_standards es ON es.id = e.standard_id
       WHERE ($1::timestamptz IS NULL OR COALESCE(ea.started_at, g_ld.created_at) >= $1)
         AND ($2::text = 'all' OR (es.id IS NOT NULL AND ${standardFilter2}))
       GROUP BY 1
       ORDER BY 1 ASC`,
      [cutoff, standard],
    ),
    cutoff && prevCutoff
      ? executor.query<RawGrowthDailyRow>(
          `SELECT
             to_char((COALESCE(ea.started_at, g_ld.created_at) AT TIME ZONE 'Asia/Ho_Chi_Minh')::date, 'YYYY-MM-DD') AS day_vn,
             COUNT(DISTINCT g_ld.id)::int AS new_leads,
             COUNT(DISTINCT g_ld.id) FILTER (WHERE ${isCrmEligibleSql})::int AS eligible_leads
           FROM leads g_ld
           JOIN v_masked_learners g_lr ON g_lr.id = g_ld.learner_id
           LEFT JOIN v_masked_guardians g_gd ON g_gd.learner_id = g_lr.id
           LEFT JOIN exam_attempts ea ON ea.id = g_ld.latest_attempt_id
           LEFT JOIN exam_versions ev ON ev.id = ea.version_id
           LEFT JOIN exams e ON e.id = ev.exam_id
           LEFT JOIN exam_standards es ON es.id = e.standard_id
           WHERE COALESCE(ea.started_at, g_ld.created_at) >= $1
             AND COALESCE(ea.started_at, g_ld.created_at) < $2
             AND ($3::text = 'all' OR (es.id IS NOT NULL AND ${standardFilter3}))
           GROUP BY 1
           ORDER BY 1 ASC`,
          [prevCutoff, cutoff, standard],
        )
      : Promise.resolve({ rows: [] as RawGrowthDailyRow[] }),
    cutoff && prevCutoff
      ? executor.query<{ prev_phone_verified: number }>(
          `SELECT
             COUNT(DISTINCT g_ld.id) FILTER (WHERE g_lr.phone_verified_at IS NOT NULL)::int AS prev_phone_verified
           FROM leads g_ld
           JOIN v_masked_learners g_lr ON g_lr.id = g_ld.learner_id
           LEFT JOIN exam_attempts ea ON ea.id = g_ld.latest_attempt_id
           LEFT JOIN exam_versions ev ON ev.id = ea.version_id
           LEFT JOIN exams e ON e.id = ev.exam_id
           LEFT JOIN exam_standards es ON es.id = e.standard_id
           WHERE COALESCE(ea.started_at, g_ld.created_at) >= $1
             AND COALESCE(ea.started_at, g_ld.created_at) < $2
             AND ($3::text = 'all' OR (es.id IS NOT NULL AND ${standardFilter3}))`,
          [prevCutoff, cutoff, standard],
        )
      : Promise.resolve({ rows: [] as Array<{ prev_phone_verified: number }> }),
    executor.query<{
      marketing_opt_out_cnt: number;
      career_revoked_cnt: number;
      revocation_or_optout_cnt: number;
    }>(
      `SELECT
         COUNT(DISTINCT g_ld.id) FILTER (WHERE g_ld.marketing_opt_out_at IS NOT NULL)::int AS marketing_opt_out_cnt,
         COUNT(DISTINCT g_ld.id) FILTER (
           WHERE COALESCE(${latestCareerConsentSubquery}, 'not_granted') = 'revoked'
         )::int AS career_revoked_cnt,
         COUNT(DISTINCT g_ld.id) FILTER (
           WHERE g_ld.marketing_opt_out_at IS NOT NULL
              OR COALESCE(${latestCareerConsentSubquery}, 'not_granted') = 'revoked'
         )::int AS revocation_or_optout_cnt
       FROM leads g_ld
       JOIN v_masked_learners g_lr ON g_lr.id = g_ld.learner_id
       LEFT JOIN exam_attempts ea ON ea.id = g_ld.latest_attempt_id
       LEFT JOIN exam_versions ev ON ev.id = ea.version_id
       LEFT JOIN exams e ON e.id = ev.exam_id
       LEFT JOIN exam_standards es ON es.id = e.standard_id
       WHERE ($1::timestamptz IS NULL OR COALESCE(ea.started_at, g_ld.created_at) >= $1)
         AND ($2::text = 'all' OR (es.id IS NOT NULL AND ${standardFilter2}))`,
      [cutoff, standard],
    ),
    executor.query<{ exam_timeline: string; cnt: number }>(
      `SELECT
         COALESCE(g_ld.exam_timeline, 'unknown') AS exam_timeline,
         COUNT(DISTINCT g_ld.id)::int AS cnt
       FROM leads g_ld
       LEFT JOIN exam_attempts ea ON ea.id = g_ld.latest_attempt_id
       LEFT JOIN exam_versions ev ON ev.id = ea.version_id
       LEFT JOIN exams e ON e.id = ev.exam_id
       LEFT JOIN exam_standards es ON es.id = e.standard_id
       WHERE ($1::timestamptz IS NULL OR COALESCE(ea.started_at, g_ld.created_at) >= $1)
         AND ($2::text = 'all' OR (es.id IS NOT NULL AND ${standardFilter2}))
       GROUP BY 1
       ORDER BY cnt DESC, 1 ASC`,
      [cutoff, standard],
    ),
    executor.query<{
      signal_type: string;
      cnt: number;
      latest_captured_at: string | null;
    }>(
      `SELECT
         ls.signal_type,
         COUNT(*)::int AS cnt,
         MAX(ls.captured_at)::text AS latest_captured_at
       FROM lead_signals ls
       JOIN leads g_ld ON g_ld.id = ls.lead_id
       LEFT JOIN exam_attempts ea ON ea.id = g_ld.latest_attempt_id
       LEFT JOIN exam_versions ev ON ev.id = ea.version_id
       LEFT JOIN exams e ON e.id = ev.exam_id
       LEFT JOIN exam_standards es ON es.id = e.standard_id
       WHERE ($1::timestamptz IS NULL OR ls.captured_at >= $1)
         AND ($2::text = 'all' OR (es.id IS NOT NULL AND ${standardFilter2}))
       GROUP BY ls.signal_type
       ORDER BY cnt DESC, ls.signal_type ASC`,
      [cutoff, standard],
    ),
  ]);

  const dailyTrend = buildGrowthDailyTrendSeries({
    range,
    currentRows: currentDailyRes.rows,
    previousRows: prevDailyRes.rows,
    now,
  });
  const hasPreviousTrendData =
    range !== 'all' && prevDailyRes.rows.some((r) => Number(r?.new_leads ?? 0) > 0);

  const prevPhoneVerified =
    cutoff && prevCutoff ? Number(prevPhoneVerifiedRes.rows[0]?.prev_phone_verified ?? 0) : null;

  const revRow = revocationRes.rows[0];
  const marketingOptOutCount = Number(revRow?.marketing_opt_out_cnt ?? 0);
  const careerConsentRevokedCount = Number(revRow?.career_revoked_cnt ?? 0);
  const revocationOrOptOutCount = Number(revRow?.revocation_or_optout_cnt ?? 0);

  const lifecycleTotal = lifecycleGroups.reduce((sum, item) => sum + item.count, 0);
  const tierTotal = leadTiers.reduce((sum, item) => sum + item.count, 0);
  const timelineTotal = timelinesRes.rows.reduce((sum, r) => sum + Number(r?.cnt ?? 0), 0);

  const leadSignals: GrowthSignalItem[] = signalsRes.rows
    .filter((r) => Boolean(r?.signal_type))
    .map((r) => {
      const parsedDt = r.latest_captured_at ? new Date(r.latest_captured_at) : null;
      return {
        signalType: r.signal_type,
        label: LEAD_SIGNAL_LABEL_MAP[r.signal_type] ?? r.signal_type,
        count: Number(r.cnt ?? 0),
        latestCapturedAtIso:
          parsedDt && !Number.isNaN(parsedDt.getTime()) ? parsedDt.toISOString() : null,
      };
    });

  const totalLeadSignalsCount = leadSignals.reduce((sum, s) => sum + s.count, 0);

  const [attributionAndCost, pipelineBundle] = await Promise.all([
    attributionAndCostPromise,
    pipelinePromise,
  ]);

  return {
    totalLeads: conversion.totalLeads,
    newLeadsInPeriod,
    newLeadsComparison,
    phoneVerifiedCount: conversion.phoneVerifiedCount,
    phoneVerifiedRatePct: toPctOrNull(conversion.phoneVerifiedCount, conversion.totalLeads),
    phoneVerifiedComparison: computePeriodComparison({
      current: conversion.phoneVerifiedCount,
      previous: prevPhoneVerified,
      range,
      unit: 'count',
    }),
    educationConsentCount: conversion.educationConsentCount,
    careerMarketingConsentCount: conversion.careerMarketingConsentCount,
    guardianVerifiedOrAdultCount: conversion.guardianVerifiedOrAdultCount,
    eligibleForCrmCount: conversion.eligibleForCrmCount,
    eligibleLeadsComparison,
    under18PendingGuardianCount: conversion.under18PendingGuardianLeads,
    marketingOptOutCount,
    careerConsentRevokedCount,
    revocationOrOptOutCount,
    revocationOrOptOutRatePct: toPctOrNull(revocationOrOptOutCount, conversion.totalLeads),
    crmConfigured: conversion.crmConfigured,
    crmConfirmedCount: conversion.crmConfirmedCount,
    crmSyncRatePct: conversion.crmSyncRatePct,
    crmStatusLabel: conversion.crmConfigured
      ? 'Đã kết nối One Center CRM'
      : `N/A · Chờ R2 (${CRM_NOT_CONFIGURED_REASON})`,
    funnel: conversion.funnel,
    dailyTrend,
    hasPreviousTrendData,
    lifecycleGroups: lifecycleGroups.map((item) => ({
      ...item,
      pct: toPctOrNull(item.count, lifecycleTotal),
    })),
    leadTiers: leadTiers.map((item) => ({
      ...item,
      pct: toPctOrNull(item.count, tierTotal),
    })),
    examTimelines: timelinesRes.rows
      .filter((r) => Boolean(r?.exam_timeline))
      .map((r) => {
        const count = Number(r.cnt ?? 0);
        return {
          key: r.exam_timeline,
          label: EXAM_TIMELINE_LABEL_MAP[r.exam_timeline] ?? r.exam_timeline,
          count,
          pct: toPctOrNull(count, timelineTotal),
        };
      }),
    leadSignals,
    totalLeadSignalsCount,
    attributionAndCost,
    estimatedPipeline: pipelineBundle.estimatedPipeline,
    blockedR2Metrics: [
      {
        key: 'google-search-console-impressions',
        label: 'Hiển thị SEO Google Search Console (Impressions & Clicks)',
        valueLabel: 'N/A',
        statusLabel: 'Chờ tích hợp R2',
        detail: 'Lượt hiển thị từ khóa và vị trí tìm kiếm trên Google Search Console cần OAuth R2 (hiện đã đo đủ Organic SEO/GEO sessions nội bộ).',
      },
      {
        key: 'one-center-1on1-contracts',
        label: 'Chuyển đổi Test 1-1 & Doanh thu hợp đồng thực tế (One Center CRM)',
        valueLabel: 'N/A',
        statusLabel: 'Chờ tích hợp R2',
        detail: 'Hợp đồng chốt thực tế phụ thuộc webhook/đồng bộ hai chiều từ One Center CRM (hiện đã có Giá trị Pipeline ước tính nội bộ).',
      },
      {
        key: 'zns-oa-messaging',
        label: 'Tỷ lệ tương tác Zalo ZNS / Chăm sóc tự động',
        valueLabel: 'N/A',
        statusLabel: 'Chờ tích hợp R2',
        detail: 'Tín hiệu phản hồi Zalo OA Official Account & chiến dịch ZNS nằm ngoài phạm vi R1.',
      },
    ],
  };
}

const AUDIT_ACTION_GROUP_ORDER: ReadonlyArray<{ key: string; label: string }> = [
  { key: 'pii_reveal', label: 'Mở khóa SĐT học viên (PII)' },
  { key: 'rate_limited', label: 'Chặn vượt giới hạn mở khóa (429)' },
  { key: 'staff_auth', label: 'Đăng nhập / Đăng xuất quản trị' },
  { key: 'staff_security', label: 'Quản trị nhân sự & Thu hồi phiên' },
  { key: 'lead_compliance', label: 'Cập nhật Lead / Consent / Phụ huynh' },
  { key: 'exam_content', label: 'Biên soạn, kiểm duyệt & xuất bản đề' },
  { key: 'lessons_media', label: 'Quản lý bài học & kho tài nguyên' },
  { key: 'settings_system', label: 'Cấu hình CMS, Danh mục & Mã quà tặng' },
];

function classifyAdminAuditAction(action: string): string {
  if (action === 'VIEW_LEAD_PHONE') return 'pii_reveal';
  if (action === 'REVEAL_PHONE_RATE_LIMITED') return 'rate_limited';
  if (action === 'ADMIN_LOGIN' || action === 'STAFF_LOGOUT') return 'staff_auth';
  if (
    action === 'CREATE_STAFF_USER' ||
    action === 'UPDATE_STAFF_USER' ||
    action === 'REVOKE_STAFF_SESSIONS'
  ) {
    return 'staff_security';
  }
  if (
    action === 'SYNC_LEAD_CRM' ||
    action === 'UPDATE_LEARNER_GOAL' ||
    action === 'UPDATE_LEAD_LIFECYCLE' ||
    action === 'REVOKE_LEAD_CONSENT' ||
    action === 'UPDATE_GUARDIAN_STATUS' ||
    action === 'VIEW_STUDENT_DETAIL'
  ) {
    return 'lead_compliance';
  }
  if (action.includes('EXAM')) return 'exam_content';
  if (action.includes('LESSON') || action.includes('MEDIA')) return 'lessons_media';
  return 'settings_system';
}

const STAFF_ROLE_LABEL_MAP: Record<string, string> = {
  admin: 'Quản trị viên',
  teacher: 'Giảng viên',
  advisor: 'Tư vấn viên',
  dpo: 'Phụ trách dữ liệu (DPO)',
  auditor: 'Kiểm toán viên',
};

export async function fetchSystemOperationsData(input: {
  executor: AdminQueryExecutor;
  actorRole: AnyAdminRole;
  range: DashboardDateRange;
  cutoff: Date | null;
  prevCutoff: Date | null;
  now: Date;
  databaseLatencyMs: number | null;
  r2Configured: boolean;
  piiKeyConfigured: boolean;
  studentWebConfiguredUrl: string | null;
  crmConfigured: boolean;
  runtimeStage: AdminRuntimeStage;
  isDemoMode: boolean;
  isolatedDemoLeadsCount: number | null;
  outbox: {
    pending: number;
    processing: number;
    delivered: number;
    failed: number;
    deadLetter: number;
  };
  dataRequestsTotal: number;
  dataRequestsPending: number;
}): Promise<SystemOperationsData | null> {
  const canonicalRole = normalizeAdminRole(input.actorRole);
  if (canonicalRole !== 'admin' && canonicalRole !== 'auditor') {
    return null;
  }

  const { executor, range, cutoff, prevCutoff, now } = input;

  const [
    assetsSummaryRes,
    adminAuditGroupRes,
    currentAuditDailyRes,
    prevAuditDailyRes,
    giftCodesRes,
    staffByRoleRes,
    activeSessionsRes,
  ] = await Promise.all([
    executor.query<{
      total_assets: number;
      verified_assets: number;
      pending_assets: number;
      failed_assets: number;
      missing_size_count: number;
      with_size_count: number;
      verified_bytes_total: string;
    }>(
      `SELECT
         COUNT(*)::int AS total_assets,
         COUNT(*) FILTER (WHERE upload_status = 'verified')::int AS verified_assets,
         COUNT(*) FILTER (WHERE upload_status = 'pending')::int AS pending_assets,
         COUNT(*) FILTER (WHERE upload_status IN ('missing', 'failed'))::int AS failed_assets,
         COUNT(*) FILTER (WHERE upload_status = 'verified' AND COALESCE(file_size_bytes, 0) <= 0)::int AS missing_size_count,
         COUNT(*) FILTER (WHERE upload_status = 'verified' AND COALESCE(file_size_bytes, 0) > 0)::int AS with_size_count,
         COALESCE(SUM(CASE WHEN upload_status = 'verified' AND COALESCE(file_size_bytes, 0) > 0 THEN file_size_bytes ELSE 0 END), 0)::bigint::text AS verified_bytes_total
       FROM assets`,
    ),
    executor.query<{ action: string; cnt: number }>(
      `SELECT
         o_aal.action,
         COUNT(*)::int AS cnt
       FROM admin_audit_logs o_aal
       WHERE ($1::timestamptz IS NULL OR o_aal.created_at >= $1)
       GROUP BY o_aal.action
       ORDER BY cnt DESC, o_aal.action ASC`,
      [cutoff],
    ),
    executor.query<RawAuditDailyRow>(
      `SELECT
         to_char((o_aal.created_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date, 'YYYY-MM-DD') AS day_vn,
         COUNT(*)::int AS admin_events,
         COUNT(*) FILTER (
           WHERE o_aal.action IN ('VIEW_LEAD_PHONE', 'REVEAL_PHONE_RATE_LIMITED', 'REVOKE_LEAD_CONSENT', 'CREATE_STAFF_USER', 'UPDATE_STAFF_USER', 'REVOKE_STAFF_SESSIONS')
         )::int AS pii_and_limit_events
       FROM admin_audit_logs o_aal
       WHERE ($1::timestamptz IS NULL OR o_aal.created_at >= $1)
       GROUP BY 1
       ORDER BY 1 ASC`,
      [cutoff],
    ),
    cutoff && prevCutoff
      ? executor.query<RawAuditDailyRow>(
          `SELECT
             to_char((o_aal.created_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date, 'YYYY-MM-DD') AS day_vn,
             COUNT(*)::int AS admin_events,
             COUNT(*) FILTER (
               WHERE o_aal.action IN ('VIEW_LEAD_PHONE', 'REVEAL_PHONE_RATE_LIMITED', 'REVOKE_LEAD_CONSENT', 'CREATE_STAFF_USER', 'UPDATE_STAFF_USER', 'REVOKE_STAFF_SESSIONS')
             )::int AS pii_and_limit_events
           FROM admin_audit_logs o_aal
           WHERE o_aal.created_at >= $1
             AND o_aal.created_at < $2
           GROUP BY 1
           ORDER BY 1 ASC`,
          [prevCutoff, cutoff],
        )
      : Promise.resolve({ rows: [] as RawAuditDailyRow[] }),
    executor.query<{
      total_codes: number;
      active_codes: number;
      total_used_count: number;
      total_max_uses: number;
    }>(
      `SELECT
         COUNT(*)::int AS total_codes,
         COUNT(*) FILTER (WHERE is_active = true AND (expires_at IS NULL OR expires_at > NOW()))::int AS active_codes,
         COALESCE(SUM(used_count), 0)::int AS total_used_count,
         COALESCE(SUM(max_uses), 0)::int AS total_max_uses
       FROM gift_codes`,
    ),
    executor.query<{ role: string; cnt: number }>(
      `SELECT
         role,
         COUNT(*)::int AS cnt
       FROM staff_users
       WHERE is_active = true
       GROUP BY role
       ORDER BY cnt DESC, role ASC`,
    ),
    executor.query<{ active_sessions_count: number }>(
      `SELECT
         COUNT(*)::int AS active_sessions_count
       FROM staff_sessions
       WHERE revoked_at IS NULL
         AND expires_at > NOW()`,
    ),
  ]);

  // Query 0044 Security Views cleanly with 42P01 fallback (zero HTTP 500 if DB is at 0043)
  let crmInboundViewAvailable = true;
  let inboundTotalEvents: number | null = 0;
  let inboundProcessedEvents: number | null = 0;
  let inboundUnprocessedEvents: number | null = 0;
  try {
    const crmRes = await executor.query<{
      total_inbound_events: number;
      processed_events: number;
      unprocessed_events: number;
    }>(
      `SELECT
         COUNT(*)::int AS total_inbound_events,
         COUNT(*) FILTER (WHERE o_crm.processed = true)::int AS processed_events,
         COUNT(*) FILTER (WHERE o_crm.processed = false)::int AS unprocessed_events
       FROM v_staff_crm_event_summary o_crm
       WHERE ($1::timestamptz IS NULL OR o_crm.received_at >= $1)`,
      [cutoff],
    );
    const crmRow = crmRes.rows[0];
    inboundTotalEvents = Number(crmRow?.total_inbound_events ?? 0);
    inboundProcessedEvents = Number(crmRow?.processed_events ?? 0);
    inboundUnprocessedEvents = Number(crmRow?.unprocessed_events ?? 0);
  } catch (err) {
    if (!isMissingRelationError(err)) throw err;
    crmInboundViewAvailable = false;
    inboundTotalEvents = null;
    inboundProcessedEvents = null;
    inboundUnprocessedEvents = null;
  }

  let coreAuditViewAvailable = true;
  let totalCoreAuditEvents: number | null = 0;
  let failedOrDeniedLoginCount: number | null = 0;
  try {
    const audRes = await executor.query<{
      total_core_events: number;
      failed_or_denied_events: number;
    }>(
      `SELECT
         COUNT(*)::int AS total_core_events,
         COUNT(*) FILTER (
           WHERE lower(o_aud.action) LIKE '%fail%'
              OR lower(o_aud.action) LIKE '%denied%'
              OR lower(o_aud.action) LIKE '%invalid%'
         )::int AS failed_or_denied_events
       FROM v_staff_audit_summary o_aud
       WHERE ($1::timestamptz IS NULL OR o_aud.created_at >= $1)`,
      [cutoff],
    );
    const audRow = audRes.rows[0];
    totalCoreAuditEvents = Number(audRow?.total_core_events ?? 0);
    failedOrDeniedLoginCount = Number(audRow?.failed_or_denied_events ?? 0);
  } catch (err) {
    if (!isMissingRelationError(err)) throw err;
    coreAuditViewAvailable = false;
    totalCoreAuditEvents = null;
    failedOrDeniedLoginCount = null;
  }

  let entitlementViewAvailable = true;
  let totalEntitlements: number | null = 0;
  let unlockedEntitlements: number | null = 0;
  try {
    const entRes = await executor.query<{
      total_entitlements: number;
      unlocked_count: number;
    }>(
      `SELECT
         COUNT(*)::int AS total_entitlements,
         COUNT(*) FILTER (WHERE o_ent.full_solution_unlocked = true)::int AS unlocked_count
       FROM v_staff_entitlement_summary o_ent
       LEFT JOIN exam_attempts o_ea ON o_ea.id = o_ent.attempt_id
       WHERE ($1::timestamptz IS NULL OR COALESCE(o_ent.unlocked_at, o_ea.started_at) >= $1)`,
      [cutoff],
    );
    const entRow = entRes.rows[0];
    totalEntitlements = Number(entRow?.total_entitlements ?? 0);
    unlockedEntitlements = Number(entRow?.unlocked_count ?? 0);
  } catch (err) {
    if (!isMissingRelationError(err)) throw err;
    entitlementViewAvailable = false;
    totalEntitlements = null;
    unlockedEntitlements = null;
  }

  const assetRow = assetsSummaryRes.rows[0];
  const totalAssetsCount = Number(assetRow?.total_assets ?? 0);
  const verifiedAssetsCount = Number(assetRow?.verified_assets ?? 0);
  const pendingAssetsCount = Number(assetRow?.pending_assets ?? 0);
  const failedAssetsCount = Number(assetRow?.failed_assets ?? 0);
  const missingSizeCount = Number(assetRow?.missing_size_count ?? 0);
  const withSizeCount = Number(assetRow?.with_size_count ?? 0);
  const verifiedBytesTotal = Number(assetRow?.verified_bytes_total ?? 0);
  const verifiedStorageMb =
    withSizeCount > 0 && verifiedBytesTotal > 0
      ? Math.round((verifiedBytesTotal / (1024 * 1024)) * 100) / 100
      : null;
  const metadataStatus: 'complete' | 'partial' | 'empty' =
    verifiedAssetsCount === 0 ? 'empty' : missingSizeCount > 0 ? 'partial' : 'complete';

  let totalAdminAuditEvents = 0;
  let phoneRevealCount = 0;
  let phoneRevealRateLimitedCount = 0;
  let staffRoleAndSessionEventsCount = 0;
  const groupCounts = new Map<string, number>();

  for (const row of adminAuditGroupRes.rows) {
    if (!row?.action) continue;
    const cnt = Number(row.cnt ?? 0);
    totalAdminAuditEvents += cnt;
    if (row.action === 'VIEW_LEAD_PHONE') phoneRevealCount += cnt;
    if (row.action === 'REVEAL_PHONE_RATE_LIMITED') phoneRevealRateLimitedCount += cnt;
    if (
      row.action === 'CREATE_STAFF_USER' ||
      row.action === 'UPDATE_STAFF_USER' ||
      row.action === 'REVOKE_STAFF_SESSIONS'
    ) {
      staffRoleAndSessionEventsCount += cnt;
    }
    const groupKey = classifyAdminAuditAction(row.action);
    groupCounts.set(groupKey, (groupCounts.get(groupKey) ?? 0) + cnt);
  }

  const actionGroups: OperationsAuditGroupItem[] = AUDIT_ACTION_GROUP_ORDER.map((spec) => ({
    key: spec.key,
    label: spec.label,
    count: groupCounts.get(spec.key) ?? 0,
  })).filter((g) => g.count > 0 || g.key === 'pii_reveal' || g.key === 'rate_limited');

  const dailyTrend = buildAuditDailyTrendSeries({
    range,
    currentRows: currentAuditDailyRes.rows,
    previousRows: prevAuditDailyRes.rows,
    now,
  });
  const hasPreviousTrendData =
    range !== 'all' && prevAuditDailyRes.rows.some((r) => Number(r?.admin_events ?? 0) > 0);

  const giftRow = giftCodesRes.rows[0];
  const totalGiftCodes = Number(giftRow?.total_codes ?? 0);
  const activeGiftCodes = Number(giftRow?.active_codes ?? 0);
  const totalGiftCodeUsed = Number(giftRow?.total_used_count ?? 0);
  const totalGiftCodeMaxUses = Number(giftRow?.total_max_uses ?? 0);

  const staffByRole: OperationsStaffRoleCount[] = staffByRoleRes.rows
    .filter((r) => Boolean(r?.role))
    .map((r) => ({
      role: r.role,
      label: STAFF_ROLE_LABEL_MAP[r.role] ?? r.role,
      count: Number(r.cnt ?? 0),
    }));
  const activeStaffCount = staffByRole.reduce((sum, r) => sum + r.count, 0);
  const activeSessionsCount = Number(activeSessionsRes.rows[0]?.active_sessions_count ?? 0);

  return {
    services: {
      database: { status: 'connected', latencyMs: input.databaseLatencyMs },
      r2Storage: {
        status: input.r2Configured ? 'configured' : 'not_configured',
        totalAssetsCount,
        verifiedAssetsCount,
        pendingAssetsCount,
        failedAssetsCount,
        missingSizeCount,
        withSizeCount,
        verifiedStorageMb,
        metadataStatus,
        piiKeyConfigured: input.piiKeyConfigured,
      },
      studentWeb: {
        status: input.studentWebConfiguredUrl ? 'configured' : 'unknown',
        url: input.studentWebConfiguredUrl,
        note: input.studentWebConfiguredUrl
          ? 'Đã cấu hình đường dẫn miền tự học'
          : 'Chưa khai báo địa chỉ Website học viên',
      },
      oneCenterCrm: {
        status: input.crmConfigured ? 'configured' : 'not_configured',
        note: input.crmConfigured ? 'Đã kết nối One Center CRM' : 'Chưa kết nối · Phạm vi R2',
        outboxPending: input.outbox.pending,
        outboxProcessing: input.outbox.processing,
        outboxDelivered: input.outbox.delivered,
        outboxFailed: input.outbox.failed,
        outboxDeadLetter: input.outbox.deadLetter,
        inboundViewAvailable: crmInboundViewAvailable,
        inboundTotalEvents,
        inboundProcessedEvents,
        inboundUnprocessedEvents,
      },
    },
    environment: {
      runtimeStage: input.runtimeStage,
      isDemoMode: input.isDemoMode,
      piiKeyConfigured: input.piiKeyConfigured,
      isolatedDemoLeadsCount: input.isolatedDemoLeadsCount,
      asOfIso: now.toISOString(),
    },
    securityAudit: {
      coreAuditViewAvailable,
      totalAdminAuditEvents,
      totalCoreAuditEvents,
      phoneRevealCount,
      phoneRevealRateLimitedCount,
      staffRoleAndSessionEventsCount,
      failedOrDeniedLoginCount,
      actionGroups,
      dailyTrend,
      hasPreviousTrendData,
    },
    entitlementsAndGiftCodes: {
      entitlementViewAvailable,
      totalEntitlements,
      unlockedEntitlements,
      totalGiftCodes,
      activeGiftCodes,
      totalGiftCodeUsed,
      totalGiftCodeMaxUses,
      giftCodeUtilizationPct: toPctOrNull(totalGiftCodeUsed, totalGiftCodeMaxUses),
      scopeNote: 'Phạm vi Gift Code Demo R1 · Lịch sử quy đổi chi tiết theo học viên thuộc R2',
    },
    staffAndPrivacy: {
      activeStaffCount,
      activeSessionsCount,
      staffByRole,
      dataRequestsTotal: input.dataRequestsTotal,
      dataRequestsPending: input.dataRequestsPending,
    },
    dataReadiness: DATA_READINESS_BREAKDOWN,
    unconfiguredMonitors: [
      {
        key: 'uptime-30d',
        label: 'Uptime 30 ngày',
        statusLabel: 'Chưa cấu hình',
        detail: 'Chờ tích hợp công cụ giám sát uptime bên ngoài ở phạm vi hạ tầng.',
      },
      {
        key: 'api-latency-percentiles',
        label: 'API Latency p50 / p95',
        statusLabel: 'Chưa cấu hình',
        detail: 'Chưa gắn thu thập độ trễ tuyến API trên Vercel / Edge Telemetry.',
      },
      {
        key: 'backup-restore-verify',
        label: 'Xác minh khôi phục Backup tự động',
        statusLabel: 'Chưa cấu hình',
        detail: 'Kiểm thử khôi phục bản sao lưu Neon định kỳ thực hiện ngoài phạm vi R1.',
      },
    ],
  };
}

const ENGAGEMENT_FEATURE_SPECS: ReadonlyArray<{
  key: EngagementFeatureUsageItem['key'];
  label: string;
}> = [
  { key: 'online_test', label: 'Online Test (Thi thử chuẩn đề)' },
  { key: 'hoeren', label: 'Hören (Luyện nghe)' },
  { key: 'lesen', label: 'Lesen (Luyện đọc)' },
  { key: 'diktat', label: 'Diktat (Chép chính tả)' },
  { key: 'schreiben', label: 'Schreiben (Luyện viết)' },
  { key: 'sprechen', label: 'Sprechen (Luyện nói)' },
  { key: 'shadowing', label: 'Shadowing (Nhại âm)' },
];

export async function fetchLearningEngagementData(input: {
  executor: AdminQueryExecutor;
  range: DashboardDateRange;
  standard: DashboardExamStandard;
  dataOrigin: DashboardDataOriginFilter;
  cutoff: Date | null;
  prevCutoff: Date | null;
  now: Date;
  buildStandardFilterSql: (paramIndex: number, standardAlias?: string, examAlias?: string) => string;
}): Promise<LearningEngagementData> {
  const {
    executor,
    range,
    standard,
    dataOrigin,
    cutoff,
    prevCutoff,
    now,
    buildStandardFilterSql,
  } = input;
  const standardFilter2 = buildStandardFilterSql(2, 'es', 'e');
  const learningEventList = [...LEARNING_ACTIVITY_EVENT_NAMES];

  const [examSummaryRes, examHourlyRes] = await Promise.all([
    executor.query<{
      exam_started_cnt: number;
      exam_completed_cnt: number;
      exam_abandoned_cnt: number;
      exam_unique_actors: number;
      exam_avg_duration_min: string | null;
    }>(
      `SELECT
         COUNT(DISTINCT e_ea.id)::int AS exam_started_cnt,
         COUNT(DISTINCT e_ea.id) FILTER (WHERE e_ea.status IN ('submitted', 'graded'))::int AS exam_completed_cnt,
         COUNT(DISTINCT e_ea.id) FILTER (WHERE e_ea.status = 'in_progress' AND e_ea.expires_at < NOW())::int AS exam_abandoned_cnt,
         COUNT(DISTINCT COALESCE(e_ea.learner_id::text, 'visitor:' || e_ea.visitor_id::text))::int AS exam_unique_actors,
         ROUND(AVG(EXTRACT(EPOCH FROM (e_ea.submitted_at - e_ea.started_at)) / 60.0) FILTER (
           WHERE e_ea.submitted_at IS NOT NULL
             AND (e_ea.submitted_at - e_ea.started_at) BETWEEN INTERVAL '10 seconds' AND INTERVAL '240 minutes'
         )::numeric, 1)::text AS exam_avg_duration_min
       FROM exam_attempts e_ea
       JOIN exam_versions ev ON ev.id = e_ea.version_id
       JOIN exams e ON e.id = ev.exam_id
       JOIN exam_standards es ON es.id = e.standard_id
       WHERE ($1::timestamptz IS NULL OR e_ea.started_at >= $1)
         AND ${standardFilter2}`,
      [cutoff, standard],
    ),
    executor.query<{ hour_vn: number; cnt: number }>(
      `SELECT
         EXTRACT(HOUR FROM (e_ea.started_at AT TIME ZONE 'Asia/Ho_Chi_Minh'))::int AS hour_vn,
         COUNT(DISTINCT e_ea.id)::int AS cnt
       FROM exam_attempts e_ea
       JOIN exam_versions ev ON ev.id = e_ea.version_id
       JOIN exams e ON e.id = ev.exam_id
       JOIN exam_standards es ON es.id = e.standard_id
       WHERE ($1::timestamptz IS NULL OR e_ea.started_at >= $1)
         AND ${standardFilter2}
       GROUP BY 1`,
      [cutoff, standard],
    ),
  ]);

  let audioViewAvailable = true;
  let examAudioPlaysCount: number | null = 0;
  try {
    const audioRes = await executor.query<{ exam_audio_plays: number }>(
      `SELECT
         COALESCE(SUM(e_aap.play_count), 0)::int AS exam_audio_plays
       FROM v_staff_audio_usage_summary e_aap
       JOIN exam_attempts ea ON ea.id = e_aap.attempt_id
       WHERE ($1::timestamptz IS NULL OR ea.started_at >= $1)`,
      [cutoff],
    );
    examAudioPlaysCount = Number(audioRes.rows[0]?.exam_audio_plays ?? 0);
  } catch (err) {
    if (!isMissingRelationError(err)) throw err;
    audioViewAvailable = false;
    examAudioPlaysCount = null;
  }

  let learningEventViewAvailable = true;
  let curEvRow: {
    learning_sessions: number;
    total_duration_sec: number;
    lessons_started: number;
    lessons_completed: number;
    diktat_completed: number;
    audio_played: number;
    explanation_viewed: number;
    cta_clicked: number;
    total_events: number;
  } | null = null;
  let prevEvRow: {
    learning_sessions: number;
    total_duration_sec: number;
    lessons_started: number;
    audio_played: number;
    diktat_completed: number;
  } | null = null;
  let featureRows: Array<{ feature_key: string; total_events: number; unique_actors: number }> = [];
  let curDailyRows: RawEngagementDailyRow[] = [];
  let prevDailyRows: RawEngagementDailyRow[] = [];
  let eventHourlyRows: Array<{ hour_vn: number; cnt: number }> = [];
  let repeatActiveActorsCount = 0;
  let lessonDropOffRows: Array<{
    slug: string;
    lesson_type: string;
    started_cnt: number;
    completed_cnt: number;
  }> = [];

  try {
    const [
      curSumRes,
      prevSumRes,
      featRes,
      curDailyRes,
      prevDailyRes,
      evHourlyRes,
      repRes,
      dropOffRes,
    ] = await Promise.all([
      executor.query<{
        learning_sessions: number;
        total_duration_sec: number;
        lessons_started: number;
        lessons_completed: number;
        diktat_completed: number;
        audio_played: number;
        explanation_viewed: number;
        cta_clicked: number;
        total_events: number;
      }>(
        `WITH scoped_events AS (
           SELECT
             e_ev.id,
             e_ev.visitor_id,
             e_ev.event_name,
             e_ev.created_at,
             e_ev.module_key,
             e_ev.exam_slug,
             e_ev.duration_sec,
             e_ev.session_id,
             e_ev.lesson_run_id
           FROM v_staff_learning_event_analytics e_ev
           WHERE e_ev.data_origin = $2
         ),
         paired_lesson_runs AS (
           SELECT
             COALESCE(
               se.lesson_run_id,
               CONCAT(
                 'legacy:',
                 COALESCE(se.session_id, se.visitor_id::text, ''),
                 '|',
                 COALESCE(se.exam_slug, se.module_key, 'lesson')
               )
             ) AS run_key,
             MIN(se.created_at) FILTER (WHERE se.event_name = 'lesson_started') AS started_at,
             BOOL_OR(se.event_name = 'lesson_started') AS has_started,
             BOOL_OR(se.event_name IN ('lesson_completed', 'diktat_completed')) AS has_completed
           FROM scoped_events se
           WHERE se.event_name IN ('lesson_started', 'lesson_completed', 'diktat_completed')
           GROUP BY 1
         ),
         event_agg AS (
           SELECT
             COUNT(*) FILTER (WHERE $1::timestamptz IS NULL OR se.created_at >= $1)::int AS total_events,
             COUNT(
               DISTINCT COALESCE(
                 se.session_id,
                 CONCAT(
                   'legacy:',
                   COALESCE(se.visitor_id::text, ''),
                   '|',
                   to_char((se.created_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date, 'YYYY-MM-DD'),
                   '|',
                   COALESCE(se.module_key, se.event_name)
                 )
               )
             ) FILTER (
               WHERE ($1::timestamptz IS NULL OR se.created_at >= $1)
                 AND se.event_name = ANY($3::text[])
             )::int AS learning_sessions,
             COALESCE(
               ROUND(
                 SUM(COALESCE(se.duration_sec, 0)) FILTER (
                   WHERE ($1::timestamptz IS NULL OR se.created_at >= $1) AND se.duration_sec > 0
                 )
               ),
               0
             )::int AS total_duration_sec,
             COUNT(*) FILTER (WHERE ($1::timestamptz IS NULL OR se.created_at >= $1) AND se.event_name = 'diktat_completed')::int AS diktat_completed,
             COUNT(*) FILTER (WHERE ($1::timestamptz IS NULL OR se.created_at >= $1) AND se.event_name = 'audio_played')::int AS audio_played,
             COUNT(*) FILTER (WHERE ($1::timestamptz IS NULL OR se.created_at >= $1) AND se.event_name = 'explanation_viewed')::int AS explanation_viewed,
             COUNT(*) FILTER (WHERE ($1::timestamptz IS NULL OR se.created_at >= $1) AND se.event_name = 'cta_clicked')::int AS cta_clicked
           FROM scoped_events se
         ),
         lesson_agg AS (
           SELECT
             COUNT(*) FILTER (WHERE has_started AND ($1::timestamptz IS NULL OR started_at >= $1))::int AS lessons_started,
             COUNT(*) FILTER (WHERE has_started AND has_completed AND ($1::timestamptz IS NULL OR started_at >= $1))::int AS lessons_completed
           FROM paired_lesson_runs
         )
         SELECT
           ea.total_events,
           ea.learning_sessions,
           ea.total_duration_sec,
           la.lessons_started,
           la.lessons_completed,
           ea.diktat_completed,
           ea.audio_played,
           ea.explanation_viewed,
           ea.cta_clicked
         FROM event_agg ea
         CROSS JOIN lesson_agg la`,
        [cutoff, dataOrigin, learningEventList],
      ),
      cutoff && prevCutoff
        ? executor.query<{
            learning_sessions: number;
            total_duration_sec: number;
            lessons_started: number;
            audio_played: number;
            diktat_completed: number;
          }>(
            `WITH scoped_events AS (
               SELECT
                 e_ev.visitor_id,
                 e_ev.event_name,
                 e_ev.created_at,
                 e_ev.module_key,
                 e_ev.exam_slug,
                 e_ev.duration_sec,
                 e_ev.session_id,
                 e_ev.lesson_run_id
               FROM v_staff_learning_event_analytics e_ev
               WHERE e_ev.data_origin = $3
             ),
             paired_lesson_runs AS (
               SELECT
                 COALESCE(
                   se.lesson_run_id,
                   CONCAT(
                     'legacy:',
                     COALESCE(se.session_id, se.visitor_id::text, ''),
                     '|',
                     COALESCE(se.exam_slug, se.module_key, 'lesson')
                   )
                 ) AS run_key,
                 MIN(se.created_at) FILTER (WHERE se.event_name = 'lesson_started') AS started_at,
                 BOOL_OR(se.event_name = 'lesson_started') AS has_started
               FROM scoped_events se
               WHERE se.event_name = 'lesson_started'
               GROUP BY 1
             )
             SELECT
               (
                 SELECT COUNT(
                   DISTINCT COALESCE(
                     se.session_id,
                     CONCAT(
                       'legacy:',
                       COALESCE(se.visitor_id::text, ''),
                       '|',
                       to_char((se.created_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date, 'YYYY-MM-DD'),
                       '|',
                       COALESCE(se.module_key, se.event_name)
                     )
                   )
                 )::int
                 FROM scoped_events se
                 WHERE se.created_at >= $1
                   AND se.created_at < $2
                   AND se.event_name = ANY($4::text[])
               ) AS learning_sessions,
               (
                 SELECT COALESCE(ROUND(SUM(COALESCE(se.duration_sec, 0)) FILTER (WHERE se.duration_sec > 0)), 0)::int
                 FROM scoped_events se
                 WHERE se.created_at >= $1 AND se.created_at < $2
               ) AS total_duration_sec,
               (
                 SELECT COUNT(*) FILTER (WHERE has_started AND started_at >= $1 AND started_at < $2)::int
                 FROM paired_lesson_runs
               ) AS lessons_started,
               (
                 SELECT COUNT(*) FILTER (WHERE se.event_name = 'audio_played')::int
                 FROM scoped_events se
                 WHERE se.created_at >= $1 AND se.created_at < $2
               ) AS audio_played,
               (
                 SELECT COUNT(*) FILTER (WHERE se.event_name = 'diktat_completed')::int
                 FROM scoped_events se
                 WHERE se.created_at >= $1 AND se.created_at < $2
               ) AS diktat_completed`,
            [prevCutoff, cutoff, dataOrigin, learningEventList],
          )
        : Promise.resolve({
            rows: [] as Array<{
              learning_sessions: number;
              total_duration_sec: number;
              lessons_started: number;
              audio_played: number;
              diktat_completed: number;
            }>,
          }),
      executor.query<{ feature_key: string; total_events: number; unique_actors: number }>(
        `SELECT
           lower(COALESCE(e_ev.lesson_type, e_ev.skill_code, e_ev.module_key, 'other')) AS feature_key,
           COUNT(*)::int AS total_events,
           COUNT(DISTINCT e_ev.visitor_id)::int AS unique_actors
         FROM v_staff_learning_event_analytics e_ev
         WHERE e_ev.data_origin = $2
           AND ($1::timestamptz IS NULL OR e_ev.created_at >= $1)
           AND e_ev.event_name = ANY($3::text[])
         GROUP BY 1`,
        [cutoff, dataOrigin, learningEventList],
      ),
      executor.query<RawEngagementDailyRow>(
        `SELECT
           to_char((e_ev.created_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date, 'YYYY-MM-DD') AS day_vn,
           COUNT(
             DISTINCT COALESCE(
               e_ev.session_id,
               CONCAT('legacy:', COALESCE(e_ev.visitor_id::text, ''), '|', COALESCE(e_ev.module_key, e_ev.event_name))
             )
           ) FILTER (
             WHERE e_ev.event_name = ANY($3::text[])
           )::int AS sessions,
           COALESCE(ROUND(SUM(COALESCE(e_ev.duration_sec, 0)) FILTER (WHERE e_ev.duration_sec > 0) / 60.0), 0)::int AS active_minutes
         FROM v_staff_learning_event_analytics e_ev
         WHERE e_ev.data_origin = $2
           AND ($1::timestamptz IS NULL OR e_ev.created_at >= $1)
         GROUP BY 1
         ORDER BY 1 ASC`,
        [cutoff, dataOrigin, learningEventList],
      ),
      cutoff && prevCutoff
        ? executor.query<RawEngagementDailyRow>(
            `SELECT
               to_char((e_ev.created_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date, 'YYYY-MM-DD') AS day_vn,
               COUNT(
                 DISTINCT COALESCE(
                   e_ev.session_id,
                   CONCAT('legacy:', COALESCE(e_ev.visitor_id::text, ''), '|', COALESCE(e_ev.module_key, e_ev.event_name))
                 )
               ) FILTER (
                 WHERE e_ev.event_name = ANY($4::text[])
               )::int AS sessions,
               COALESCE(ROUND(SUM(COALESCE(e_ev.duration_sec, 0)) FILTER (WHERE e_ev.duration_sec > 0) / 60.0), 0)::int AS active_minutes
             FROM v_staff_learning_event_analytics e_ev
             WHERE e_ev.data_origin = $3
               AND e_ev.created_at >= $1
               AND e_ev.created_at < $2
             GROUP BY 1
             ORDER BY 1 ASC`,
            [prevCutoff, cutoff, dataOrigin, learningEventList],
          )
        : Promise.resolve({ rows: [] as RawEngagementDailyRow[] }),
      executor.query<{ hour_vn: number; cnt: number }>(
        `SELECT
           EXTRACT(HOUR FROM (e_ev.created_at AT TIME ZONE 'Asia/Ho_Chi_Minh'))::int AS hour_vn,
           COUNT(*)::int AS cnt
         FROM v_staff_learning_event_analytics e_ev
         WHERE e_ev.data_origin = $2
           AND ($1::timestamptz IS NULL OR e_ev.created_at >= $1)
           AND e_ev.event_name = ANY($3::text[])
         GROUP BY 1`,
        [cutoff, dataOrigin, learningEventList],
      ),
      executor.query<{ repeat_actors_cnt: number }>(
        `SELECT COUNT(*)::int AS repeat_actors_cnt
         FROM (
           SELECT e_ev.visitor_id
           FROM v_staff_learning_event_analytics e_ev
           WHERE e_ev.visitor_id IS NOT NULL
             AND e_ev.data_origin = $2
             AND e_ev.event_name = ANY($3::text[])
             AND ($1::timestamptz IS NULL OR e_ev.created_at >= $1)
           GROUP BY e_ev.visitor_id
           HAVING COUNT(
             DISTINCT COALESCE(
               e_ev.session_id,
               CONCAT(
                 'legacy:',
                 to_char((e_ev.created_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date, 'YYYY-MM-DD'),
                 '|',
                 COALESCE(e_ev.module_key, e_ev.event_name)
               )
             )
           ) >= 2
         ) sub_rep`,
        [cutoff, dataOrigin, learningEventList],
      ),
      executor.query<{
        slug: string;
        lesson_type: string;
        started_cnt: number;
        completed_cnt: number;
      }>(
        `WITH paired_lesson_runs AS (
           SELECT
             COALESCE(
               e_ev.lesson_run_id,
               CONCAT(
                 'legacy:',
                 COALESCE(e_ev.session_id, e_ev.visitor_id::text, ''),
                 '|',
                 e_ev.exam_slug
               )
             ) AS run_key,
             e_ev.exam_slug AS slug,
             COALESCE(MAX(e_ev.lesson_type), MAX(e_ev.skill_code), MAX(e_ev.module_key), 'lesson') AS lesson_type,
             MIN(e_ev.created_at) FILTER (WHERE e_ev.event_name = 'lesson_started') AS started_at,
             BOOL_OR(e_ev.event_name = 'lesson_started') AS has_started,
             BOOL_OR(e_ev.event_name IN ('lesson_completed', 'diktat_completed')) AS has_completed
           FROM v_staff_learning_event_analytics e_ev
           WHERE e_ev.data_origin = $2
             AND e_ev.exam_slug IS NOT NULL
             AND e_ev.event_name IN ('lesson_started', 'lesson_completed', 'diktat_completed')
           GROUP BY 1, e_ev.exam_slug
         )
         SELECT
           slug,
           MAX(lesson_type) AS lesson_type,
           COUNT(*) FILTER (WHERE has_started AND ($1::timestamptz IS NULL OR started_at >= $1))::int AS started_cnt,
           COUNT(*) FILTER (WHERE has_started AND has_completed AND ($1::timestamptz IS NULL OR started_at >= $1))::int AS completed_cnt
         FROM paired_lesson_runs
         GROUP BY slug
         HAVING COUNT(*) FILTER (WHERE has_started AND ($1::timestamptz IS NULL OR started_at >= $1)) > 0
         ORDER BY started_cnt DESC, slug ASC
         LIMIT 12`,
        [cutoff, dataOrigin],
      ),
    ]);

    curEvRow = curSumRes.rows[0] ?? null;
    prevEvRow = prevSumRes.rows[0] ?? null;
    featureRows = featRes.rows;
    curDailyRows = curDailyRes.rows;
    prevDailyRows = prevDailyRes.rows;
    eventHourlyRows = evHourlyRes.rows;
    repeatActiveActorsCount = Number(repRes.rows[0]?.repeat_actors_cnt ?? 0);
    lessonDropOffRows = dropOffRes.rows;
  } catch (err) {
    if (!isMissingRelationError(err)) throw err;
    learningEventViewAvailable = false;
  }

  const exSum = examSummaryRes.rows[0];
  const examStartedCount = Number(exSum?.exam_started_cnt ?? 0);
  const examCompletedCount = Number(exSum?.exam_completed_cnt ?? 0);
  const examAbandonedCount = Number(exSum?.exam_abandoned_cnt ?? 0);
  const examUniqueActors = Number(exSum?.exam_unique_actors ?? 0);
  const examAvgDurationMin =
    exSum?.exam_avg_duration_min !== null && exSum?.exam_avg_duration_min !== undefined
      ? Number(exSum.exam_avg_duration_min)
      : null;

  const totalLearningSessions = Number(curEvRow?.learning_sessions ?? 0);
  const totalActiveDurationSec = Number(curEvRow?.total_duration_sec ?? 0);
  const avgSessionDurationSec =
    totalLearningSessions > 0 ? Math.round(totalActiveDurationSec / totalLearningSessions) : null;
  const lessonsStartedCount = Number(curEvRow?.lessons_started ?? 0);
  const lessonsCompletedCount = Number(curEvRow?.lessons_completed ?? 0);
  const lessonCompletionRatePct = toPctOrNull(lessonsCompletedCount, lessonsStartedCount);
  const lessonDropOffRatePct =
    lessonCompletionRatePct !== null ? Math.max(0, 100 - lessonCompletionRatePct) : null;
  const diktatCompletedCount = Number(curEvRow?.diktat_completed ?? 0);
  const selfStudyAudioPlaysCount = Number(curEvRow?.audio_played ?? 0);
  const audioPlaysCount = selfStudyAudioPlaysCount + (examAudioPlaysCount ?? 0);
  const hasEvents =
    learningEventViewAvailable && (Number(curEvRow?.total_events ?? 0) > 0 || examStartedCount > 0);

  const featureMap = new Map<string, { totalEvents: number; uniqueActors: number }>();
  for (const row of featureRows) {
    if (!row?.feature_key) continue;
    const prev = featureMap.get(row.feature_key) ?? { totalEvents: 0, uniqueActors: 0 };
    featureMap.set(row.feature_key, {
      totalEvents: prev.totalEvents + Number(row.total_events ?? 0),
      uniqueActors: Math.max(prev.uniqueActors, Number(row.unique_actors ?? 0)),
    });
  }

  const featureUsage: EngagementFeatureUsageItem[] = ENGAGEMENT_FEATURE_SPECS.map((spec) => {
    if (spec.key === 'online_test') {
      const evData = featureMap.get('online_test');
      const totalEvents = Math.max(examStartedCount, evData?.totalEvents ?? 0);
      const uniqueActors = Math.max(examUniqueActors, evData?.uniqueActors ?? 0);
      return {
        key: spec.key,
        label: spec.label,
        totalEvents,
        uniqueActors,
        status: totalEvents > 0 ? 'active' : 'no_events',
      };
    }
    const evData = featureMap.get(spec.key);
    const totalEvents = evData?.totalEvents ?? 0;
    return {
      key: spec.key,
      label: spec.label,
      totalEvents,
      uniqueActors: evData?.uniqueActors ?? 0,
      status: totalEvents > 0 ? 'active' : 'no_events',
    };
  });

  const examHourMap = new Map<number, number>();
  for (const r of examHourlyRes.rows) {
    if (typeof r?.hour_vn === 'number') {
      examHourMap.set(r.hour_vn, Number(r.cnt ?? 0));
    }
  }
  const eventHourMap = new Map<number, number>();
  for (const r of eventHourlyRows) {
    if (typeof r?.hour_vn === 'number') {
      eventHourMap.set(r.hour_vn, Number(r.cnt ?? 0));
    }
  }

  const hourlyDistribution: EngagementHourlyBucket[] = Array.from({ length: 24 }, (_, hour) => {
    const examCount = examHourMap.get(hour) ?? 0;
    const eventCount = eventHourMap.get(hour) ?? 0;
    const totalCount = examCount + eventCount;
    return {
      hour,
      label: `${String(hour).padStart(2, '0')}h`,
      totalCount,
      examCount,
      eventCount,
    };
  });

  let peakHour: EngagementHourlyBucket | null = null;
  for (const bucket of hourlyDistribution) {
    if (bucket.totalCount > 0 && (!peakHour || bucket.totalCount > peakHour.totalCount)) {
      peakHour = bucket;
    }
  }

  const dailyTrend = buildEngagementDailySeries({
    range,
    currentRows: curDailyRows,
    previousRows: prevDailyRows,
    now,
  });
  const hasPreviousTrendData =
    range !== 'all' && prevDailyRows.some((r) => Number(r?.sessions ?? 0) > 0);

  const lessonDropOffs: EngagementLessonDropOffItem[] = lessonDropOffRows
    .filter((r) => Boolean(r?.slug))
    .map((r) => {
      const startedCount = Number(r.started_cnt ?? 0);
      const completedCount = Number(r.completed_cnt ?? 0);
      const completedBounded = Math.min(startedCount, completedCount);
      const dropOffRatePct =
        startedCount > 0 ? Math.round(((startedCount - completedBounded) / startedCount) * 100) : null;
      return {
        slug: r.slug,
        lessonType: r.lesson_type,
        startedCount,
        completedCount,
        dropOffRatePct,
        isSmallSample: startedCount < 5,
      };
    });

  return {
    learningEventViewAvailable,
    audioViewAvailable,
    dataOrigin,
    hasEvents,
    totalLearningSessions,
    sessionsComparison: computePeriodComparison({
      current: totalLearningSessions,
      previous: cutoff && prevCutoff ? Number(prevEvRow?.learning_sessions ?? 0) : null,
      range,
      unit: 'count',
    }),
    totalActiveDurationSec,
    avgSessionDurationSec,
    durationComparison: computePeriodComparison({
      current: totalActiveDurationSec,
      previous: cutoff && prevCutoff ? Number(prevEvRow?.total_duration_sec ?? 0) : null,
      range,
      unit: 'count',
    }),
    lessonsStartedCount,
    lessonsCompletedCount,
    lessonCompletionRatePct,
    lessonDropOffRatePct,
    lessonsComparison: computePeriodComparison({
      current: lessonsStartedCount,
      previous: cutoff && prevCutoff ? Number(prevEvRow?.lessons_started ?? 0) : null,
      range,
      unit: 'count',
    }),
    audioPlaysCount,
    selfStudyAudioPlaysCount,
    examAudioPlaysCount,
    audioComparison: computePeriodComparison({
      current: selfStudyAudioPlaysCount,
      previous: cutoff && prevCutoff ? Number(prevEvRow?.audio_played ?? 0) : null,
      range,
      unit: 'count',
    }),
    diktatCompletedCount,
    diktatComparison: computePeriodComparison({
      current: diktatCompletedCount,
      previous: cutoff && prevCutoff ? Number(prevEvRow?.diktat_completed ?? 0) : null,
      range,
      unit: 'count',
    }),
    featureUsage,
    dailyTrend,
    hasPreviousTrendData,
    hourlyDistribution,
    peakStudyHourLabel: peakHour
      ? `${String(peakHour.hour).padStart(2, '0')}h (${peakHour.totalCount} hoạt động)`
      : null,
    deepInteractions: {
      explanationViewedCount: Number(curEvRow?.explanation_viewed ?? 0),
      ctaClickedCount: Number(curEvRow?.cta_clicked ?? 0),
      repeatActiveActorsCount,
      examStartedCount,
      examCompletedCount,
      examDropOffRatePct: toPctOrNull(examAbandonedCount, examStartedCount),
      examAvgDurationMin,
    },
    lessonDropOffs,
  };
}
