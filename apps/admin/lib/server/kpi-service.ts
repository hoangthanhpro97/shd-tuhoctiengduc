import 'server-only';
import {
  buildDailyTrendSeries,
  buildExecutiveActivityDailySeries,
  computePeriodComparison,
  DATA_READINESS_BREAKDOWN,
  formatVnDateKey,
  normalizeAcademicScopeFilter,
  normalizeAcademicSkillFilter,
  resolveEffectiveDataOrigin,
  SCORE_HISTOGRAM_BUCKET_SPECS,
  type DashboardAcademicScopeFilter,
  type DashboardAcademicSkillFilter,
  type DashboardDataOriginFilter,
  type DashboardDateRange,
  type DashboardExamStandard,
  type ExecutiveActivityTrendPoint,
  type LearningTrendPoint,
  type PeriodComparisonDelta,
  type RawDailySeriesRow,
  type RawExecutiveActivityDailyRow,
  type ScoreHistogramBucketKey,
} from '../dashboard-analytics';
import {
  fetchAcademicAnalyticsData,
  fetchContentIntelligenceData,
  fetchGrowthAnalyticsData,
  fetchLearnerAnalyticsData,
  fetchLearningEngagementData,
  fetchSystemOperationsData,
  LEARNING_ACTIVITY_EVENT_NAMES,
  type AcademicAnalyticsData,
  type ContentIntelligenceData,
  type GrowthAnalyticsData,
  type LearnerAnalyticsData,
  type LearningEngagementData,
  type SystemOperationsData,
} from './dashboard-deep-analytics';
import { hasAnyPermission, hasPermission, type AdminPermission } from '../permissions';
import { normalizeAdminRole, type AnyAdminRole } from '../roles';
import { getAdminPool } from './db';
import { getAdminEnv } from './env';
import {
  buildActiveCareerConsentSql,
  buildActiveEducationConsentSql,
  buildConfirmedRealCrmDeliverySql,
  buildCrmEligibleSql,
  buildGuardianVerifiedOrAdultSql,
  CRM_NOT_CONFIGURED_REASON,
  isRealOneCenterCrmConfigured,
  type AdminQueryExecutor,
} from './lead-reconciliation';

export type {
  AcademicAnalyticsData,
  AcademicSkillDetailItem,
  AcademicTeilWeaknessItem,
  ContentAttentionItem,
  ContentCoverageItem,
  ContentIntelligenceData,
  ContentStaleDraftRow,
  ContentStatusSlice,
  ContentTopExamRow,
  ContentZeroUsageExamRow,
  EngagementFeatureUsageItem,
  EngagementHourlyBucket,
  EngagementLessonDropOffItem,
  GrowthAnalyticsData,
  GrowthBlockedMetric,
  GrowthLifecycleBreakdownItem,
  GrowthSignalItem,
  GrowthTierBreakdownItem,
  GrowthTimelineItem,
  LearnerAnalyticsData,
  LearningEngagementData,
  OperationsAuditGroupItem,
  OperationsBlockedMonitorItem,
  OperationsStaffRoleCount,
  SystemOperationsData,
} from './dashboard-deep-analytics';
export type {
  AuditDailyTrendPoint,
  CohortRetentionBucket,
  CohortRetentionSummary,
  DashboardAcademicScopeFilter,
  DashboardAcademicSkillFilter,
  DashboardDataOriginFilter,
  DashboardDateRange,
  DashboardExamStandard,
  DashboardTabKey,
  EngagementTrendPoint,
  ExecutiveActivityTrendPoint,
  GrowthTrendPoint,
  LearningTrendPoint,
  PeriodComparisonDelta,
} from '../dashboard-analytics';

export interface DashboardFilters {
  range: DashboardDateRange;
  standard: DashboardExamStandard;
  dataOrigin: DashboardDataOriginFilter;
}

export interface AvailableExamStandardOption {
  code: string;
  name: string;
}

export interface FunnelStage {
  key: 'started' | 'submitted' | 'lead' | 'eligible_crm' | 'confirmed_crm';
  label: string;
  count: number | null;
  conversionPct: number | null;
  stepConversionPct: number | null;
  cohortConversionPct: number | null;
  displayValue: string;
  note?: string;
}

export interface ProviderDistributionItem {
  standardCode: string;
  standardName: string;
  levelCode: string;
  label: string;
  attempts: number;
  publishedExams: number;
  sharePct: number | null;
  toneClass: string;
}

export interface WrongQuestionItem {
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

export interface AttemptSegmentMetrics {
  totalAttempts: number;
  completedAttempts: number;
  completionRatePct: number | null;
  gradedCount: number;
  averageScorePct: number | null;
  passRatePct: number | null;
}

export interface AcademicKpiBlock {
  totalAttempts: number;
  completedAttempts: number;
  completionRatePct: number | null;
  gradedCount: number;
  averageScorePct: number | null;
  passRatePct: number | null;
  fullTest: AttemptSegmentMetrics;
  skillOnly: AttemptSegmentMetrics;
  distribution: ProviderDistributionItem[];
  availableStandards: AvailableExamStandardOption[];
  topWrongQuestions: WrongQuestionItem[];
  hasSmallSampleWrongQuestions: boolean;
}

export interface UnconnectedMetric {
  label: string;
  value: null;
  displayValue: 'N/A';
  reason: string;
}

export interface ConversionKpiBlock {
  cohortUniqueStartedLearners: number;
  cohortUniqueSubmittedLearners: number;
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
  verifiedLeads: number;
  validConsentLeads: number;
  hotProgramLeads: number;
  under18PendingGuardianLeads: number;
  syncedCrmCount: number | null;
  crmConversionRatePct: number | null;
  funnel: FunnelStage[];
  unconnectedMetrics: {
    seoVisits: UnconnectedMetric;
    cac: UnconnectedMetric;
    roi: UnconnectedMetric;
  };
}

export interface OperationsKpiBlock {
  database: {
    status: 'connected' | 'error';
    latencyMs: number | null;
  };
  r2Storage: {
    status: 'configured' | 'not_configured';
  };
  studentWeb: {
    status: 'configured' | 'unknown';
    url: string | null;
    note: string;
  };
  oneCenterCrm: {
    status: 'configured' | 'not_configured';
    note: string;
  };
  draftPipeline: {
    draft: number;
    aiChecked: number;
    approved: number;
    rejected: number;
    published: number;
    stalePendingOver48h: number;
  } | null;
  crmOutbox: {
    pending: number;
    processing: number;
    delivered: number;
    failed: number;
    deadLetter: number;
  } | null;
  runtime: {
    stage: 'development' | 'test' | 'demo' | 'production';
    isDemoMode: boolean;
    piiKeyConfigured: boolean;
    asOf: string;
  };
}

export interface MissingResultAttemptItem {
  attemptId: string;
  examCode: string;
  examSlug: string;
  examTitle: string;
  standardCode: string;
  levelCode: string;
  mode: string;
  sectionFilter: string;
  submissionType: string | null;
  startedAt: string;
  submittedAt: string | null;
  elapsedMs: number | null;
  savedAnswersCount: number;
}

export interface ExecutiveActionItem {
  id: string;
  tone: 'danger' | 'warning' | 'info' | 'success';
  title: string;
  detail: string;
  count: number;
  actionType: 'drawer_missing_results' | 'link';
  actionHref?: string;
  actionLabel: string;
}

export interface ExecutiveProposalBenchmark {
  key: 'visits' | 'eligible_leads' | 'published_exams';
  label: string;
  current: number | null;
  target: number;
  pct: number;
  status: 'on_track' | 'needs_push';
  statusLabel: 'Đạt chuẩn' | 'Cần đẩy mạnh';
}

export interface TopEngagingContentItem {
  key: string;
  title: string;
  slug: string;
  contentType: 'exam' | 'lesson';
  categoryLabel: string;
  interactionsCount: number;
  leadsCount: number | null;
  conversionRatePct: number | null;
}

export interface TeacherSkillScoreItem {
  skillCode: string;
  skillName: string;
  sectionCount: number;
  avgScorePct: number | null;
  isSmallSample: boolean;
}

export interface TeacherScoreBucket {
  key: '0-20' | '21-40' | '41-60' | '61-80' | '81-100';
  label: string;
  min: number;
  max: number;
  count: number;
  pct: number | null;
  isPassingRange: boolean;
}

export interface TeacherContentUnitSlice {
  key: string;
  label: string;
  count: number;
}

export interface TeacherWorkspaceData {
  skillPerformance: TeacherSkillScoreItem[];
  scoreHistogram: TeacherScoreBucket[];
  publishedContentSlices: TeacherContentUnitSlice[];
  pendingDraftsTotal: number;
  draftsNeedingEditCount: number;
  draftsAwaitingReviewCount: number;
  stalePendingOver48h: number;
  actionItems: ExecutiveActionItem[];
}

export interface AdvisorTierItem {
  key: 'hot' | 'warm' | 'nurture' | 'unclassified';
  label: string;
  count: number;
}

export interface AdvisorLifecycleGroupItem {
  key:
    | 'seed_under18'
    | 'ausbildung_ready'
    | 'university_18b'
    | 'skilled_worker_18b'
    | 'general_referral'
    | 'unclassified';
  label: string;
  count: number;
}

export interface AdvisorGoalItem {
  key: string;
  label: string;
  count: number;
}

export interface AdvisorWorkspaceData {
  newLeadsInRange: number;
  newLeadsComparison: PeriodComparisonDelta;
  hotLeadsCount: number;
  eligibleForCrmCount: number;
  under18PendingGuardianCount: number;
  activeLearnersCount: number;
  anonymizedLearnersCount: number;
  incompleteProfilesCount: number;
  leadTiers: AdvisorTierItem[];
  lifecycleGroups: AdvisorLifecycleGroupItem[];
  learningGoals: AdvisorGoalItem[];
  actionItems: ExecutiveActionItem[];
}

export interface DpoWorkspaceData {
  totalLeads: number;
  phoneVerifiedCount: number;
  activeEducationConsentCount: number;
  activeCareerConsentCount: number;
  guardianVerifiedOrAdultCount: number;
  eligibleForCrmCount: number;
  under18PendingGuardianCount: number;
  marketingOptOutCount: number;
  dataRequestsTotal: number;
  dataRequestsPending: number;
  activeLearnersCount: number;
  anonymizedLearnersCount: number;
  actionItems: ExecutiveActionItem[];
}

export interface ExecutiveContentHealth {
  publishedExams: number;
  targetExamsProposal: number;
  publishedLessons: number;
  verifiedAudioAssets: number;
  targetAudioProposal: number;
  audioMissingSizeCount: number;
  lessonsMissingAudioFkCount: number;
  pendingDrafts: number;
  stalePendingOver48h: number;
}

export interface ExecutiveKpiBlock {
  uniqueStarters: number;
  uniqueStartersComparison: PeriodComparisonDelta;
  uniqueVisitors: number | null;
  uniqueVisitorsComparison: PeriodComparisonDelta | null;
  learningActiveUsers: number | null;
  newLearningUsers: number | null;
  returningLearningUsers: number | null;
  learningActiveComparison: PeriodComparisonDelta | null;
  learningActiveTrend: ExecutiveActivityTrendPoint[];
  hasPreviousLearningActiveTrendData: boolean;
  totalLeadsComparison: PeriodComparisonDelta | null;
  learnToLeadRatePct: number | null;
  hotUnprocessedLeads: number;
  eligiblePendingCount: number;
  highPotentialAusbildung18bCount: number;
  consentGrantedInRange: number;
  consentRevokedInRange: number;
  netConsentAsset: number;
  netConsentComparison: PeriodComparisonDelta | null;
  proposalBenchmarks: ExecutiveProposalBenchmark[];
  topEngagingContent: TopEngagingContentItem[];
  attemptsComparison: PeriodComparisonDelta;
  submittedComparison: PeriodComparisonDelta;
  completionRateComparison: PeriodComparisonDelta;
  gradedComparison: PeriodComparisonDelta;
  eligibleLeadsComparison: PeriodComparisonDelta | null;
  publishedExamsCount: number;
  submittedMissingResultCountInRange: number;
  openSubmittedMissingResultCount: number;
  missingResultAttempts: MissingResultAttemptItem[];
  learningTrend: LearningTrendPoint[];
  hasPreviousTrendData: boolean;
  trendGranularityNote: string;
  contentHealth: ExecutiveContentHealth;
  actionItems: ExecutiveActionItem[];
  cplAndPipeline?: {
    totalCostVnd: number;
    mediaAdsCostVnd: number;
    blendedCostVnd: number;
    mediaCplVnd: number | null;
    mediaCpqlVnd: number | null;
    blendedCplVnd: number | null;
    fullyLoadedCplVnd: number | null;
    estimatedPipelineVnd: number | null;
    organicLeadsCount: number;
    paidLeadsCount: number;
  } | null;
  pqlOverview?: {
    hotPqlCount: number;
    avgRichnessPercent: number | null;
    full4LayerRatePct: number | null;
    segments: Array<{ key: string; label: string; count: number; hotCount: number }>;
  } | null;
  dataReadiness: typeof DATA_READINESS_BREAKDOWN;
}

export interface DashboardAlertItem {
  id: string;
  severity: 'danger' | 'warning' | 'info';
  category: 'academic' | 'leads_crm' | 'compliance' | 'system';
  title: string;
  detail: string;
  count: number;
  actionLabel: string;
  actionHref: '/exams' | '/leads' | '/staff' | '/settings';
}

export interface DemoIsolationContext {
  isDemoEnvironment: true;
  isolatedDemoLeadsCount: number;
  note: string;
}

export interface DashboardKpiData {
  filters: DashboardFilters;
  academic: AcademicKpiBlock;
  conversion: ConversionKpiBlock | null;
  operations: OperationsKpiBlock;
  executive: ExecutiveKpiBlock;
  teacherWorkspace: TeacherWorkspaceData | null;
  advisorWorkspace: AdvisorWorkspaceData | null;
  dpoWorkspace: DpoWorkspaceData | null;
  learnerAnalytics?: LearnerAnalyticsData | null;
  engagementAnalytics?: LearningEngagementData | null;
  academicAnalytics?: AcademicAnalyticsData | null;
  contentAnalytics?: ContentIntelligenceData | null;
  growthAnalytics?: GrowthAnalyticsData | null;
  operationsAnalytics?: SystemOperationsData | null;
  alerts: DashboardAlertItem[];
  demoContext: DemoIsolationContext | null;
  generatedAt: string;
}

const DISTRIBUTION_TONES = [
  'bg-[#da2527]',
  'bg-emerald-600',
  'bg-indigo-600',
  'bg-amber-500',
  'bg-sky-600',
  'bg-violet-600',
] as const;

export function normalizeDashboardFilters(raw?: {
  range?: string | null;
  standard?: string | null;
  dataOrigin?: string | null;
  runtimeStage?: 'development' | 'test' | 'demo' | 'production';
}): DashboardFilters {
  const range: DashboardDateRange =
    raw?.range === '7d' ||
    raw?.range === '30d' ||
    raw?.range === '90d' ||
    raw?.range === 'all'
      ? raw.range
      : 'all';
  const rawStandard = raw?.standard?.trim().toLowerCase() ?? 'all';
  let standard = 'all';
  if (rawStandard && rawStandard !== 'all' && /^[a-z0-9_-]{1,32}$/.test(rawStandard)) {
    standard = rawStandard === 'oesd' ? 'osd' : rawStandard;
  }
  const dataOrigin = resolveEffectiveDataOrigin(raw?.dataOrigin, raw?.runtimeStage ?? 'demo');
  return { range, standard, dataOrigin };
}

function addDaysToKey(dateKey: string, deltaDays: number): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  const dt = new Date(Date.UTC(y ?? 2026, (m ?? 1) - 1, d ?? 1) + deltaDays * 24 * 60 * 60 * 1000);
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

/**
 * Resolves cutoff & equal-width previous period bounds using `Asia/Ho_Chi_Minh` (`+07:00`) day boundaries
 * so KPI card counts and daily trend series align 100%.
 */
function resolveRangeBounds(
  range: DashboardDateRange,
  now = new Date(),
): { cutoff: Date | null; prevCutoff: Date | null } {
  if (range === 'all') {
    return { cutoff: null, prevCutoff: null };
  }
  const windowDays = range === '7d' ? 7 : range === '30d' ? 30 : 90;
  const todayKey = formatVnDateKey(now);
  const startKey = addDaysToKey(todayKey, -(windowDays - 1));
  const prevStartKey = addDaysToKey(startKey, -windowDays);
  return {
    cutoff: new Date(`${startKey}T00:00:00+07:00`),
    prevCutoff: new Date(`${prevStartKey}T00:00:00+07:00`),
  };
}

function isR2Configured(): boolean {
  return Boolean(
    process.env.R2_S3_ENDPOINT?.trim() &&
      process.env.R2_ACCESS_KEY_ID?.trim() &&
      process.env.R2_SECRET_ACCESS_KEY?.trim(),
  );
}

function buildStandardFilterSql(paramIndex: number, standardAlias = 'es', examAlias = 'e'): string {
  return `(
    $${paramIndex}::text = 'all'
    OR ($${paramIndex}::text = 'osd' AND (lower(${standardAlias}.code) IN ('osd', 'oesd') OR ${examAlias}.slug LIKE 'osd-%'))
    OR ($${paramIndex}::text = 'goethe' AND (lower(${standardAlias}.code) = 'goethe' OR ${examAlias}.slug LIKE 'goethe-%'))
    OR lower(${standardAlias}.code) = lower($${paramIndex}::text)
  )`;
}

function toPctOrNull(numerator: number, denominator: number): number | null {
  if (denominator <= 0) return null;
  return Math.min(100, Math.round((numerator / denominator) * 100));
}

function isMissingAnalyticsSchemaError(err: unknown): boolean {
  const code = (err as { code?: string })?.code;
  return code === '42P01' || code === '42703';
}

interface ExecutiveLearningActiveStats {
  viewAvailable: boolean;
  learningActiveUsers: number | null;
  newLearningUsers: number | null;
  returningLearningUsers: number | null;
  prevLearningActiveUsers: number | null;
  curDailyRows: Array<{ day_vn: string; learning_active_users: number }>;
  prevDailyRows: Array<{ day_vn: string; learning_active_users: number }>;
}

/**
 * Fetches Learning Active Users (`New` / `Returning`) and daily trend filtered by `data_origin`.
 */
async function fetchExecutiveLearningActiveStats(input: {
  executor: AdminQueryExecutor;
  dataOrigin: DashboardDataOriginFilter;
  cutoff: Date | null;
  prevCutoff: Date | null;
}): Promise<ExecutiveLearningActiveStats> {
  const { executor, dataOrigin, cutoff, prevCutoff } = input;
  const learningEvents = [...LEARNING_ACTIVITY_EVENT_NAMES];
  try {
    const [sumRes, curDailyRes, prevDailyRes] = await Promise.all([
      executor.query<{
        learning_active_users: number;
        new_learning_users: number;
        prev_learning_active_users: number;
      }>(
        `WITH actor_first AS (
           SELECT
             ex_ev.visitor_id,
             MIN(ex_ev.created_at) AS first_learning_at,
             COUNT(DISTINCT to_char((ex_ev.created_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date, 'YYYY-MM-DD'))::int AS active_days_all
           FROM v_staff_learning_event_analytics ex_ev
           WHERE ex_ev.visitor_id IS NOT NULL
             AND ex_ev.data_origin = $1
             AND ex_ev.event_name = ANY($2::text[])
           GROUP BY ex_ev.visitor_id
         ),
         period_actors AS (
           SELECT DISTINCT ex_ev.visitor_id
           FROM v_staff_learning_event_analytics ex_ev
           WHERE ex_ev.visitor_id IS NOT NULL
             AND ex_ev.data_origin = $1
             AND ex_ev.event_name = ANY($2::text[])
             AND ($3::timestamptz IS NULL OR ex_ev.created_at >= $3)
         ),
         prev_actors AS (
           SELECT DISTINCT ex_ev.visitor_id
           FROM v_staff_learning_event_analytics ex_ev
           WHERE ex_ev.visitor_id IS NOT NULL
             AND ex_ev.data_origin = $1
             AND ex_ev.event_name = ANY($2::text[])
             AND $3::timestamptz IS NOT NULL
             AND $4::timestamptz IS NOT NULL
             AND ex_ev.created_at >= $4
             AND ex_ev.created_at < $3
         )
         SELECT
           (SELECT COUNT(*)::int FROM period_actors) AS learning_active_users,
           (SELECT COUNT(*)::int
            FROM period_actors pa
            JOIN actor_first af ON af.visitor_id = pa.visitor_id
            WHERE ($3::timestamptz IS NOT NULL AND af.first_learning_at >= $3)
               OR ($3::timestamptz IS NULL AND af.active_days_all <= 1)) AS new_learning_users,
           (SELECT COUNT(*)::int FROM prev_actors) AS prev_learning_active_users`,
        [dataOrigin, learningEvents, cutoff, prevCutoff],
      ),
      executor.query<{ day_vn: string; learning_active_users: number }>(
        `SELECT
           to_char((ex_ev.created_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date, 'YYYY-MM-DD') AS day_vn,
           COUNT(DISTINCT ex_ev.visitor_id)::int AS learning_active_users
         FROM v_staff_learning_event_analytics ex_ev
         WHERE ex_ev.visitor_id IS NOT NULL
           AND ex_ev.data_origin = $1
           AND ex_ev.event_name = ANY($2::text[])
           AND ($3::timestamptz IS NULL OR ex_ev.created_at >= $3)
         GROUP BY 1
         ORDER BY 1 ASC`,
        [dataOrigin, learningEvents, cutoff],
      ),
      cutoff && prevCutoff
        ? executor.query<{ day_vn: string; learning_active_users: number }>(
            `SELECT
               to_char((ex_ev.created_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date, 'YYYY-MM-DD') AS day_vn,
               COUNT(DISTINCT ex_ev.visitor_id)::int AS learning_active_users
             FROM v_staff_learning_event_analytics ex_ev
             WHERE ex_ev.visitor_id IS NOT NULL
               AND ex_ev.data_origin = $1
               AND ex_ev.event_name = ANY($2::text[])
               AND ex_ev.created_at >= $3
               AND ex_ev.created_at < $4
             GROUP BY 1
             ORDER BY 1 ASC`,
            [dataOrigin, learningEvents, prevCutoff, cutoff],
          )
        : Promise.resolve({
            rows: [] as Array<{ day_vn: string; learning_active_users: number }>,
          }),
    ]);
    const row = sumRes.rows[0];
    const active = Number(row?.learning_active_users ?? 0);
    const newUsers = Math.min(active, Number(row?.new_learning_users ?? 0));
    const returningUsers = Math.max(0, active - newUsers);
    return {
      viewAvailable: true,
      learningActiveUsers: active,
      newLearningUsers: newUsers,
      returningLearningUsers: returningUsers,
      prevLearningActiveUsers: cutoff && prevCutoff ? Number(row?.prev_learning_active_users ?? 0) : null,
      curDailyRows: curDailyRes.rows,
      prevDailyRows: prevDailyRes.rows,
    };
  } catch (err) {
    if (!isMissingAnalyticsSchemaError(err)) throw err;
    return {
      viewAvailable: false,
      learningActiveUsers: null,
      newLearningUsers: null,
      returningLearningUsers: null,
      prevLearningActiveUsers: null,
      curDailyRows: [],
      prevDailyRows: [],
    };
  }
}

interface ExecutiveConsentAndPotentialStats {
  consentGrantedInRange: number;
  consentRevokedInRange: number;
  prevConsentGrantedInRange: number | null;
  prevConsentRevokedInRange: number | null;
  highPotentialAusbildung18bCount: number;
  curConsentDailyRows: Array<{ day_vn: string; consent_net: number }>;
  prevConsentDailyRows: Array<{ day_vn: string; consent_net: number }>;
}

/**
 * Fetches net Consent asset (`shd_career` grants minus revocations/opt-outs) and >=65% high-potential Ausbildung/§18b learners.
 */
async function fetchExecutiveConsentAndPotential(input: {
  executor: AdminQueryExecutor;
  standard: DashboardExamStandard;
  cutoff: Date | null;
  prevCutoff: Date | null;
}): Promise<ExecutiveConsentAndPotentialStats> {
  const { executor, standard, cutoff, prevCutoff } = input;
  const standardFilterSql2 = buildStandardFilterSql(2, 'es', 'e');

  const [consentSumRes, potentialRes, curConsentDailyRes, prevConsentDailyRes] = await Promise.all([
    executor.query<{
      granted_in_range: number;
      revoked_in_range: number;
      prev_granted_in_range: number;
      prev_revoked_in_range: number;
    }>(
      `WITH career_consents AS (
         SELECT
           ex_mc.learner_id,
           ex_mc.action,
           ex_mc.recorded_at
         FROM v_masked_consents ex_mc
         JOIN consent_texts ct ON ct.id = ex_mc.consent_text_id
         JOIN consent_purposes cp ON cp.id = ct.purpose_id
         WHERE cp.code = 'shd_career'
       ),
       lead_optouts AS (
         SELECT
           ex_ld.learner_id,
           ex_ld.marketing_opt_out_at AS ts
         FROM leads ex_ld
         WHERE ex_ld.marketing_opt_out_at IS NOT NULL
       ),
       revoke_events AS (
         SELECT cc.learner_id, cc.recorded_at AS ts FROM career_consents cc WHERE cc.action = 'revoked'
         UNION ALL
         SELECT lo.learner_id, lo.ts FROM lead_optouts lo
       )
       SELECT
         (SELECT COUNT(DISTINCT cc.learner_id)::int FROM career_consents cc
          WHERE cc.action = 'granted' AND ($1::timestamptz IS NULL OR cc.recorded_at >= $1)) AS granted_in_range,
         (SELECT COUNT(DISTINCT re.learner_id)::int FROM revoke_events re
          WHERE $1::timestamptz IS NULL OR re.ts >= $1) AS revoked_in_range,
         (SELECT COUNT(DISTINCT cc.learner_id)::int FROM career_consents cc
          WHERE cc.action = 'granted' AND $1::timestamptz IS NOT NULL AND $2::timestamptz IS NOT NULL
            AND cc.recorded_at >= $2 AND cc.recorded_at < $1) AS prev_granted_in_range,
         (SELECT COUNT(DISTINCT re.learner_id)::int FROM revoke_events re
          WHERE $1::timestamptz IS NOT NULL AND $2::timestamptz IS NOT NULL
            AND re.ts >= $2 AND re.ts < $1) AS prev_revoked_in_range`,
      [cutoff, prevCutoff],
    ),
    executor.query<{ high_potential_cnt: number }>(
      `SELECT COUNT(DISTINCT hp_lr.id)::int AS high_potential_cnt
       FROM v_staff_learners hp_lr
       LEFT JOIN leads hp_ld ON hp_ld.learner_id = hp_lr.id
       LEFT JOIN learning_goals hp_ldg ON hp_ldg.id = hp_ld.learning_goal_id
       WHERE hp_lr.anonymized_at IS NULL
         AND (
           COALESCE(hp_lr.learning_goal_code, hp_ldg.code) IN ('ausbildung', 'career_18b')
           OR hp_ld.lifecycle_group IN ('ausbildung_ready', 'university_18b', 'skilled_worker_18b')
         )
         AND EXISTS (
           SELECT 1
           FROM exam_attempts ea
           JOIN results r ON r.attempt_id = ea.id
           JOIN exam_versions ev ON ev.id = ea.version_id
           JOIN exams e ON e.id = ev.exam_id
           JOIN exam_standards es ON es.id = e.standard_id
           WHERE ea.learner_id = hp_lr.id
             AND r.percentage >= 65
             AND ($1::timestamptz IS NULL OR COALESCE(r.graded_at, ea.started_at) >= $1)
             AND ${standardFilterSql2}
         )`,
      [cutoff, standard],
    ),
    executor.query<{ day_vn: string; consent_net: number }>(
      `WITH events AS (
         SELECT
           to_char((ex_mc.recorded_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date, 'YYYY-MM-DD') AS day_vn,
           CASE WHEN ex_mc.action = 'granted' THEN 1 WHEN ex_mc.action = 'revoked' THEN -1 ELSE 0 END AS delta
         FROM v_masked_consents ex_mc
         JOIN consent_texts ct ON ct.id = ex_mc.consent_text_id
         JOIN consent_purposes cp ON cp.id = ct.purpose_id
         WHERE cp.code = 'shd_career'
           AND ($1::timestamptz IS NULL OR ex_mc.recorded_at >= $1)
       )
       SELECT day_vn, COALESCE(SUM(delta), 0)::int AS consent_net
       FROM events
       GROUP BY day_vn
       ORDER BY day_vn ASC`,
      [cutoff],
    ),
    cutoff && prevCutoff
      ? executor.query<{ day_vn: string; consent_net: number }>(
          `WITH events AS (
             SELECT
               to_char((ex_mc.recorded_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date, 'YYYY-MM-DD') AS day_vn,
               CASE WHEN ex_mc.action = 'granted' THEN 1 WHEN ex_mc.action = 'revoked' THEN -1 ELSE 0 END AS delta
             FROM v_masked_consents ex_mc
             JOIN consent_texts ct ON ct.id = ex_mc.consent_text_id
             JOIN consent_purposes cp ON cp.id = ct.purpose_id
             WHERE cp.code = 'shd_career'
               AND ex_mc.recorded_at >= $1
               AND ex_mc.recorded_at < $2
           )
           SELECT day_vn, COALESCE(SUM(delta), 0)::int AS consent_net
           FROM events
           GROUP BY day_vn
           ORDER BY day_vn ASC`,
          [prevCutoff, cutoff],
        )
      : Promise.resolve({ rows: [] as Array<{ day_vn: string; consent_net: number }> }),
  ]);

  const cRow = consentSumRes.rows[0];
  return {
    consentGrantedInRange: Number(cRow?.granted_in_range ?? 0),
    consentRevokedInRange: Number(cRow?.revoked_in_range ?? 0),
    prevConsentGrantedInRange: cutoff && prevCutoff ? Number(cRow?.prev_granted_in_range ?? 0) : null,
    prevConsentRevokedInRange: cutoff && prevCutoff ? Number(cRow?.prev_revoked_in_range ?? 0) : null,
    highPotentialAusbildung18bCount: Number(potentialRes.rows[0]?.high_potential_cnt ?? 0),
    curConsentDailyRows: curConsentDailyRes.rows,
    prevConsentDailyRows: prevConsentDailyRes.rows,
  };
}

/**
 * Ranks top published exams and tracked learning lessons by interactions and attributed Lead volume.
 * Respects Zero-PII strictly (`leadsCount` and Lead join omitted when `includeLeads === false`).
 */
async function fetchTopEngagingContent(input: {
  executor: AdminQueryExecutor;
  standard: DashboardExamStandard;
  dataOrigin: DashboardDataOriginFilter;
  cutoff: Date | null;
  includeLeads: boolean;
}): Promise<TopEngagingContentItem[]> {
  const { executor, standard, dataOrigin, cutoff, includeLeads } = input;
  const standardFilterSql2 = buildStandardFilterSql(2, 'es', 'top_ex');
  const learningEvents = [...LEARNING_ACTIVITY_EVENT_NAMES];

  const examsRes = await executor.query<{
    slug: string;
    title: string;
    category_label: string;
    interactions_cnt: number;
    leads_cnt: number | null;
  }>(
    includeLeads
      ? `SELECT
           top_ex.slug,
           top_ex.title,
           (es.name || ' ' || lv.code) AS category_label,
           COUNT(DISTINCT ea.id)::int AS interactions_cnt,
           COUNT(DISTINCT top_ld.id)::int AS leads_cnt
         FROM exams top_ex
         JOIN exam_standards es ON es.id = top_ex.standard_id
         JOIN levels lv ON lv.id = top_ex.level_id
         JOIN exam_versions ev ON ev.exam_id = top_ex.id AND ev.status = 'published'
         LEFT JOIN exam_attempts ea
           ON ea.version_id = ev.id
           AND ($1::timestamptz IS NULL OR ea.started_at >= $1)
         LEFT JOIN leads top_ld
           ON (top_ld.latest_attempt_id = ea.id OR (ea.learner_id IS NOT NULL AND top_ld.learner_id = ea.learner_id))
         WHERE top_ex.is_active = true
           AND ${standardFilterSql2}
         GROUP BY top_ex.id, top_ex.slug, top_ex.title, es.name, lv.code
         HAVING COUNT(DISTINCT ea.id) > 0
         ORDER BY COUNT(DISTINCT top_ld.id) DESC, COUNT(DISTINCT ea.id) DESC, top_ex.title ASC
         LIMIT 6`
      : `SELECT
           top_ex.slug,
           top_ex.title,
           (es.name || ' ' || lv.code) AS category_label,
           COUNT(DISTINCT ea.id)::int AS interactions_cnt,
           NULL::int AS leads_cnt
         FROM exams top_ex
         JOIN exam_standards es ON es.id = top_ex.standard_id
         JOIN levels lv ON lv.id = top_ex.level_id
         JOIN exam_versions ev ON ev.exam_id = top_ex.id AND ev.status = 'published'
         LEFT JOIN exam_attempts ea
           ON ea.version_id = ev.id
           AND ($1::timestamptz IS NULL OR ea.started_at >= $1)
         WHERE top_ex.is_active = true
           AND ${standardFilterSql2}
         GROUP BY top_ex.id, top_ex.slug, top_ex.title, es.name, lv.code
         HAVING COUNT(DISTINCT ea.id) > 0
         ORDER BY COUNT(DISTINCT ea.id) DESC, top_ex.title ASC
         LIMIT 6`,
    [cutoff, standard],
  );

  let lessonRows: Array<{
    slug: string;
    title: string | null;
    category_label: string;
    interactions_cnt: number;
  }> = [];

  try {
    const lessonEvRes = await executor.query<{
      slug: string;
      title: string | null;
      category_label: string;
      interactions_cnt: number;
    }>(
      `SELECT
         top_ev.exam_slug AS slug,
         MAX(top_ll.title) AS title,
         COALESCE(MAX(top_ev.lesson_type), MAX(top_ev.module_key), 'Tự học') AS category_label,
         COUNT(*)::int AS interactions_cnt
       FROM v_staff_learning_event_analytics top_ev
       LEFT JOIN learning_lessons top_ll ON top_ll.slug = top_ev.exam_slug
       WHERE top_ev.data_origin = $1
         AND top_ev.exam_slug IS NOT NULL
         AND top_ev.event_name = ANY($2::text[])
         AND ($3::timestamptz IS NULL OR top_ev.created_at >= $3)
       GROUP BY top_ev.exam_slug
       ORDER BY COUNT(*) DESC, top_ev.exam_slug ASC
       LIMIT 6`,
      [dataOrigin, learningEvents, cutoff],
    );
    lessonRows = lessonEvRes.rows;
  } catch (err) {
    if (!isMissingAnalyticsSchemaError(err)) throw err;
  }

  const combined = new Map<string, TopEngagingContentItem>();

  for (const row of examsRes.rows) {
    if (!row?.slug) continue;
    const interactionsCount = Number(row.interactions_cnt ?? 0);
    const leadsCount = includeLeads && row.leads_cnt !== null ? Number(row.leads_cnt) : null;
    combined.set(row.slug, {
      key: `exam:${row.slug}`,
      title: row.title,
      slug: row.slug,
      contentType: 'exam',
      categoryLabel: `Đề thi · ${row.category_label}`,
      interactionsCount,
      leadsCount,
      conversionRatePct:
        leadsCount !== null ? toPctOrNull(leadsCount, interactionsCount) : null,
    });
  }

  for (const row of lessonRows) {
    if (!row?.slug) continue;
    const interactionsCount = Number(row.interactions_cnt ?? 0);
    const existing = combined.get(row.slug);
    if (existing) {
      const mergedInteractions = existing.interactionsCount + interactionsCount;
      combined.set(row.slug, {
        ...existing,
        interactionsCount: mergedInteractions,
        conversionRatePct:
          existing.leadsCount !== null
            ? toPctOrNull(existing.leadsCount, mergedInteractions)
            : null,
      });
    } else {
      combined.set(row.slug, {
        key: `lesson:${row.slug}`,
        title: row.title ?? row.slug,
        slug: row.slug,
        contentType: 'lesson',
        categoryLabel: `Bài học · ${row.category_label}`,
        interactionsCount,
        leadsCount: includeLeads ? 0 : null,
        conversionRatePct: includeLeads ? 0 : null,
      });
    }
  }

  return [...combined.values()]
    .sort((a, b) => {
      const scoreA = a.interactionsCount + (a.leadsCount ?? 0) * 5;
      const scoreB = b.interactionsCount + (b.leadsCount ?? 0) * 5;
      if (scoreB !== scoreA) return scoreB - scoreA;
      return a.title.localeCompare(b.title);
    })
    .slice(0, 6);
}

export async function getDashboardKpiData(options?: {
  range?: string | null;
  standard?: string | null;
  skill?: string | null;
  examScope?: string | null;
  dataOrigin?: string | null;
  actorRole?: AnyAdminRole;
  executor?: AdminQueryExecutor;
}): Promise<DashboardKpiData> {
  const pool = options?.executor ?? getAdminPool();
  const env = getAdminEnv();
  const filters = normalizeDashboardFilters({
    range: options?.range,
    standard: options?.standard,
    dataOrigin: options?.dataOrigin,
    runtimeStage: env.runtimeStage,
  });
  const academicSkillFilter: DashboardAcademicSkillFilter = normalizeAcademicSkillFilter(
    options?.skill,
  );
  const academicScopeFilter: DashboardAcademicScopeFilter = normalizeAcademicScopeFilter(
    options?.examScope,
  );
  const actorRole: AnyAdminRole = options?.actorRole ?? 'admin';
  const canonicalRole = normalizeAdminRole(actorRole);
  const now = new Date();
  const { cutoff, prevCutoff } = resolveRangeBounds(filters.range, now);
  const crmConfigured = isRealOneCenterCrmConfigured();

  const canViewLeads = hasPermission(actorRole, 'leads:read');
  const canViewCompliance = hasAnyPermission(actorRole, ['compliance:manage', 'audit:read']);
  const canViewLearnersTab = canViewLeads || canViewCompliance;
  const canViewOperationsAnalytics = canonicalRole === 'admin' || canonicalRole === 'auditor';
  const canViewTeacherWorkspace = hasAnyPermission(actorRole, [
    'exams:read',
    'exams:approve',
    'exams:publish',
    'lessons:read',
  ]);
  const canViewAcademicOps = hasAnyPermission(actorRole, [
    'exams:read',
    'exams:approve',
    'exams:publish',
    'system:read',
  ]);
  const canViewMediaOps = hasAnyPermission(actorRole, ['media:read', 'exams:read', 'system:read']);
  const canViewCrmOps = hasAnyPermission(actorRole, ['leads:read', 'leads:sync_crm', 'system:read']);
  const canReconcileMissingResults = hasAnyPermission(actorRole, [
    'exams:read',
    'exams:approve',
    'students:read',
    'system:read',
  ]);

  const standardFilterSql2 = buildStandardFilterSql(2, 'es', 'e');
  const standardFilterSql3 = buildStandardFilterSql(3, 'es', 'e');
  const activeEducationConsentSql = buildActiveEducationConsentSql('lr');
  const activeCareerConsentSql = buildActiveCareerConsentSql('ld', 'lr');
  const verifiedAdultOrGuardianSql = buildGuardianVerifiedOrAdultSql('lr', 'g');
  const isCrmEligibleSql = buildCrmEligibleSql('ld', 'lr', 'g');
  const confirmedRealCrmSql = buildConfirmedRealCrmDeliverySql('ld', 'lr', 'cl');

  const queryStartMs = Date.now();

  const [
    attemptStatsRes,
    dynamicDistRes,
    standardsRes,
    wrongQuestionsRes,
    cohortFunnelRes,
    leadComplianceRes,
    draftStatsRes,
    outboxStatsRes,
    executiveAttemptMetricsRes,
    dailyTrendRes,
    missingResultDetailsRes,
    contentInventoryRes,
    prevAttemptSummaryRes,
    prevDailyTrendRes,
    prevEligibleLeadsRes,
    teacherSkillRes,
    teacherHistogramRes,
    teacherLessonsBreakdownRes,
    advisorPipelineRes,
    prevAdvisorLeadsRes,
    staffLearnerProfileSummaryRes,
    staffGoalDistributionRes,
    dpoRequestsSummaryRes,
  ] = await Promise.all([
    // 1. Attempt Metrics (total + split Full Test vs Skill-only)
    pool.query<{
      total_attempts: number;
      completed_attempts: number;
      graded_count: number;
      full_test_attempts: number;
      full_test_completed: number;
      full_test_graded: number;
      full_test_avg_pct: string | null;
      full_test_passed: number;
      skill_only_attempts: number;
      skill_only_completed: number;
      skill_only_graded: number;
      skill_only_avg_pct: string | null;
      skill_only_passed: number;
    }>(
      `SELECT
         COUNT(DISTINCT ea.id)::int AS total_attempts,
         COUNT(DISTINCT ea.id) FILTER (WHERE ea.status IN ('submitted', 'graded'))::int AS completed_attempts,
         COUNT(DISTINCT r.id)::int AS graded_count,
         COUNT(DISTINCT ea.id) FILTER (WHERE COALESCE(ea.section_filter, 'all') = 'all')::int AS full_test_attempts,
         COUNT(DISTINCT ea.id) FILTER (WHERE COALESCE(ea.section_filter, 'all') = 'all' AND ea.status IN ('submitted', 'graded'))::int AS full_test_completed,
         COUNT(DISTINCT r.id) FILTER (WHERE COALESCE(ea.section_filter, 'all') = 'all')::int AS full_test_graded,
         ROUND(AVG(r.percentage) FILTER (WHERE COALESCE(ea.section_filter, 'all') = 'all'), 1)::text AS full_test_avg_pct,
         COUNT(DISTINCT r.id) FILTER (WHERE COALESCE(ea.section_filter, 'all') = 'all' AND r.benchmark_status_code = 'pass')::int AS full_test_passed,
         COUNT(DISTINCT ea.id) FILTER (WHERE COALESCE(ea.section_filter, 'all') <> 'all')::int AS skill_only_attempts,
         COUNT(DISTINCT ea.id) FILTER (WHERE COALESCE(ea.section_filter, 'all') <> 'all' AND ea.status IN ('submitted', 'graded'))::int AS skill_only_completed,
         COUNT(DISTINCT r.id) FILTER (WHERE COALESCE(ea.section_filter, 'all') <> 'all')::int AS skill_only_graded,
         ROUND(AVG(r.percentage) FILTER (WHERE COALESCE(ea.section_filter, 'all') <> 'all'), 1)::text AS skill_only_avg_pct,
         COUNT(DISTINCT r.id) FILTER (WHERE COALESCE(ea.section_filter, 'all') <> 'all' AND r.benchmark_status_code = 'pass')::int AS skill_only_passed
       FROM exam_attempts ea
       JOIN exam_versions ev ON ev.id = ea.version_id
       JOIN exams e ON e.id = ev.exam_id
       JOIN exam_standards es ON es.id = e.standard_id
       LEFT JOIN results r ON r.attempt_id = ea.id
       WHERE ($1::timestamptz IS NULL OR ea.started_at >= $1)
         AND ${standardFilterSql2}`,
      [cutoff, filters.standard],
    ),
    // 2. Dynamic Exam Standard x Level distribution from DB catalog
    pool.query<{
      standard_code: string;
      standard_name: string;
      level_code: string;
      level_rank: number;
      bucket_label: string;
      published_exams: number;
      attempt_count: number;
    }>(
      `SELECT
         es.code AS standard_code,
         es.name AS standard_name,
         lv.code AS level_code,
         lv.rank_order AS level_rank,
         (es.name || ' ' || lv.code) AS bucket_label,
         COUNT(DISTINCT e.id) FILTER (WHERE ev.status = 'published')::int AS published_exams,
         COUNT(DISTINCT ea.id) FILTER (
           WHERE ea.id IS NOT NULL AND ($1::timestamptz IS NULL OR ea.started_at >= $1)
         )::int AS attempt_count
       FROM exams e
       JOIN exam_standards es ON es.id = e.standard_id
       JOIN levels lv ON lv.id = e.level_id
       JOIN exam_versions ev ON ev.exam_id = e.id
       LEFT JOIN exam_attempts ea ON ea.version_id = ev.id
       WHERE ${standardFilterSql2}
       GROUP BY es.code, es.name, lv.code, lv.rank_order
       HAVING COUNT(DISTINCT e.id) FILTER (WHERE ev.status = 'published') > 0
           OR COUNT(DISTINCT ea.id) FILTER (WHERE ea.id IS NOT NULL AND ($1::timestamptz IS NULL OR ea.started_at >= $1)) > 0
       ORDER BY lv.rank_order ASC, es.name ASC, lv.code ASC`,
      [cutoff, filters.standard],
    ),
    // 3. Dynamic available standards for FilterBar
    pool.query<{ code: string; name: string }>(
      `SELECT code, name FROM exam_standards WHERE is_active = true ORDER BY name ASC`,
    ),
    // 4. Top wrong questions synchronized with (cutoff on ea.started_at, exam_standard)
    pool.query<{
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
         s.title AS section_title,
         e.slug AS exam_slug,
         e.title AS exam_title,
         COUNT(*)::int AS attempt_count,
         COUNT(*) FILTER (WHERE NOT ris.is_correct)::int AS wrong_count
       FROM result_item_scores ris
       JOIN results r ON r.id = ris.result_id
       JOIN exam_attempts ea ON ea.id = r.attempt_id
       JOIN questions q ON q.id = ris.question_id
       JOIN sections s ON s.id = q.section_id
       JOIN skills sk ON sk.id = s.skill_id
       JOIN exam_versions ev ON ev.id = q.version_id
       JOIN exams e ON e.id = ev.exam_id
       JOIN exam_standards es ON es.id = e.standard_id
       WHERE ($1::timestamptz IS NULL OR COALESCE(ea.started_at, r.graded_at) >= $1)
         AND ${standardFilterSql2}
       GROUP BY q.id, q.source_question_id, q.prompt_text, sk.code, s.title, e.slug, e.title
       HAVING COUNT(*) FILTER (WHERE NOT ris.is_correct) > 0
       ORDER BY wrong_count DESC, attempt_count DESC, q.question_order ASC
       LIMIT 8`,
      [cutoff, filters.standard],
    ),
    // 5. Unique Cohort Funnel (deduplicated per visitor/learner unit, anchored to same range + standard)
    canViewLeads
      ? pool.query<{
          cohort_started_learners: number;
          cohort_submitted_learners: number;
          cohort_lead_learners: number;
          cohort_eligible_crm_learners: number;
          cohort_confirmed_crm_learners: number;
        }>(
          `WITH filtered_attempts AS (
             SELECT
               ea.id AS attempt_id,
               ea.visitor_id,
               ea.learner_id,
               ea.status,
               ea.started_at
             FROM exam_attempts ea
             JOIN exam_versions ev ON ev.id = ea.version_id
             JOIN exams e ON e.id = ev.exam_id
             JOIN exam_standards es ON es.id = e.standard_id
             WHERE ($1::timestamptz IS NULL OR ea.started_at >= $1)
               AND ${standardFilterSql2}
           ),
           visitor_to_learner AS (
             SELECT DISTINCT ON (ea_all.visitor_id)
               ea_all.visitor_id,
               ea_all.learner_id
             FROM exam_attempts ea_all
             WHERE ea_all.learner_id IS NOT NULL
             ORDER BY ea_all.visitor_id, ea_all.started_at DESC
           ),
           cohort_actors AS (
             SELECT
               COALESCE(fa.learner_id::text, vtl.learner_id::text, 'visitor:' || fa.visitor_id::text) AS actor_key,
               NULLIF(MAX(COALESCE(fa.learner_id::text, vtl.learner_id::text)), '')::uuid AS resolved_learner_id,
               BOOL_OR(fa.status IN ('submitted', 'graded')) AS has_submitted
             FROM filtered_attempts fa
             LEFT JOIN visitor_to_learner vtl ON vtl.visitor_id = fa.visitor_id
             GROUP BY 1
           )
           SELECT
             COUNT(*)::int AS cohort_started_learners,
             COUNT(*) FILTER (WHERE ca.has_submitted)::int AS cohort_submitted_learners,
             COUNT(*) FILTER (WHERE ca.has_submitted AND ld.id IS NOT NULL)::int AS cohort_lead_learners,
             COUNT(*) FILTER (
               WHERE ca.has_submitted
                 AND ld.id IS NOT NULL
                 AND ${isCrmEligibleSql}
             )::int AS cohort_eligible_crm_learners,
             COUNT(*) FILTER (
               WHERE ca.has_submitted
                 AND ld.id IS NOT NULL
                 AND ${isCrmEligibleSql}
                 AND $3::boolean = true
                 AND ${confirmedRealCrmSql}
             )::int AS cohort_confirmed_crm_learners
           FROM cohort_actors ca
           LEFT JOIN leads ld ON ld.learner_id = ca.resolved_learner_id
           LEFT JOIN v_masked_learners lr ON lr.id = ca.resolved_learner_id
           LEFT JOIN v_masked_guardians g ON g.learner_id = lr.id
           LEFT JOIN crm_links cl ON cl.learner_id = lr.id`,
          [cutoff, filters.standard, crmConfigured],
        )
      : Promise.resolve({ rows: [] }),
    // 6. Separated 6 Consent/Guardian/CRM Lead Compliance Metrics (aligned time + standard)
    canViewLeads
      ? pool.query<{
          total_leads: number;
          phone_verified_count: number;
          education_consent_count: number;
          career_marketing_consent_count: number;
          guardian_verified_or_adult_count: number;
          eligible_for_crm_count: number;
          crm_confirmed_count: number;
          hot_leads: number;
          hot_unprocessed_leads: number;
          under18_pending_guardian: number;
        }>(
          `SELECT
             COUNT(DISTINCT ld.id)::int AS total_leads,
             COUNT(DISTINCT ld.id) FILTER (WHERE lr.phone_verified_at IS NOT NULL)::int AS phone_verified_count,
             COUNT(DISTINCT ld.id) FILTER (WHERE ${activeEducationConsentSql})::int AS education_consent_count,
             COUNT(DISTINCT ld.id) FILTER (WHERE ${activeCareerConsentSql})::int AS career_marketing_consent_count,
             COUNT(DISTINCT ld.id) FILTER (WHERE ${verifiedAdultOrGuardianSql})::int AS guardian_verified_or_adult_count,
             COUNT(DISTINCT ld.id) FILTER (WHERE ${isCrmEligibleSql})::int AS eligible_for_crm_count,
             COUNT(DISTINCT ld.id) FILTER (WHERE $3::boolean = true AND ${confirmedRealCrmSql})::int AS crm_confirmed_count,
             COUNT(DISTINCT ld.id) FILTER (
               WHERE COALESCE(ld.lifecycle_tier, ld.lead_temperature) = 'hot'
             )::int AS hot_leads,
             COUNT(DISTINCT ld.id) FILTER (
               WHERE COALESCE(ld.lifecycle_tier, ld.lead_temperature) = 'hot'
                 AND NOT ($3::boolean = true AND ${confirmedRealCrmSql})
             )::int AS hot_unprocessed_leads,
             COUNT(DISTINCT ld.id) FILTER (
               WHERE (COALESCE(lr.is_under_18, false) = true OR lr.age_group = 'student_under18')
                 AND COALESCE(g.verification_status, 'pending') <> 'approved'
             )::int AS under18_pending_guardian
           FROM leads ld
           JOIN v_masked_learners lr ON lr.id = ld.learner_id
           LEFT JOIN v_masked_guardians g ON g.learner_id = lr.id
           LEFT JOIN crm_links cl ON cl.learner_id = lr.id
           LEFT JOIN exam_attempts ea ON ea.id = ld.latest_attempt_id
           LEFT JOIN exam_versions ev ON ev.id = ea.version_id
           LEFT JOIN exams e ON e.id = ev.exam_id
           LEFT JOIN exam_standards es ON es.id = e.standard_id
           WHERE ($1::timestamptz IS NULL OR COALESCE(ea.started_at, ld.created_at) >= $1)
             AND (
               $2::text = 'all'
               OR (es.id IS NOT NULL AND ${standardFilterSql2})
             )`,
          [cutoff, filters.standard, crmConfigured],
        )
      : Promise.resolve({ rows: [] }),
    // 7. Draft pipeline (teacher / admin / auditor)
    canViewAcademicOps
      ? pool.query<{
          draft_cnt: number;
          ai_checked_cnt: number;
          approved_cnt: number;
          rejected_cnt: number;
          published_cnt: number;
          stale_pending_cnt: number;
        }>(
          `SELECT
             COUNT(*) FILTER (WHERE workflow_status = 'draft')::int AS draft_cnt,
             COUNT(*) FILTER (WHERE workflow_status = 'ai_checked')::int AS ai_checked_cnt,
             COUNT(*) FILTER (WHERE workflow_status IN ('teacher_approved', 'approved'))::int AS approved_cnt,
             COUNT(*) FILTER (WHERE workflow_status = 'rejected')::int AS rejected_cnt,
             COUNT(*) FILTER (WHERE workflow_status = 'published')::int AS published_cnt,
             COUNT(*) FILTER (WHERE workflow_status IN ('draft', 'ai_checked') AND updated_at < now() - interval '48 hours')::int AS stale_pending_cnt
           FROM admin_exam_drafts`,
        )
      : Promise.resolve({ rows: [] }),
    // 8. CRM outbox
    canViewCrmOps
      ? pool.query<{
          pending_cnt: number;
          processing_cnt: number;
          delivered_cnt: number;
          failed_cnt: number;
          dead_letter_cnt: number;
        }>(
          `SELECT
             COUNT(*) FILTER (WHERE status = 'pending')::int AS pending_cnt,
             COUNT(*) FILTER (WHERE status = 'processing')::int AS processing_cnt,
             COUNT(*) FILTER (WHERE status = 'delivered')::int AS delivered_cnt,
             COUNT(*) FILTER (WHERE status = 'failed')::int AS failed_cnt,
             COUNT(*) FILTER (WHERE status = 'dead_letter')::int AS dead_letter_cnt
           FROM crm_outbox`,
        )
      : Promise.resolve({ rows: [] }),
    // 9. Executive Cohort Unique Starters & Missing Results (100% consistent with visitor_to_learner & shd_staff_api)
    pool.query<{
      cohort_unique_starters_window: number;
      submitted_missing_results_in_range: number;
      published_exams_filtered: number;
    }>(
      `WITH visitor_to_learner AS (
         SELECT DISTINCT ON (ea_all.visitor_id)
           ea_all.visitor_id,
           ea_all.learner_id
         FROM exam_attempts ea_all
         WHERE ea_all.learner_id IS NOT NULL
         ORDER BY ea_all.visitor_id, ea_all.started_at DESC
       )
       SELECT
         COUNT(DISTINCT COALESCE(ea.learner_id::text, vtl.learner_id::text, 'visitor:' || ea.visitor_id::text)) FILTER (WHERE ea.id IS NOT NULL)::int AS cohort_unique_starters_window,
         COUNT(DISTINCT ea.id) FILTER (WHERE ea.id IS NOT NULL AND ea.status = 'submitted' AND r.id IS NULL)::int AS submitted_missing_results_in_range,
         COUNT(DISTINCT e.id) FILTER (WHERE ev.status = 'published')::int AS published_exams_filtered
       FROM exams e
       JOIN exam_versions ev ON ev.exam_id = e.id
       JOIN exam_standards es ON es.id = e.standard_id
       LEFT JOIN exam_attempts ea
         ON ea.version_id = ev.id
         AND ($1::timestamptz IS NULL OR ea.started_at >= $1)
       LEFT JOIN visitor_to_learner vtl ON vtl.visitor_id = ea.visitor_id
       LEFT JOIN results r ON r.attempt_id = ea.id
       WHERE ${standardFilterSql2}`,
      [cutoff, filters.standard],
    ),
    // 10. Current Daily Series in Asia/Ho_Chi_Minh
    pool.query<RawDailySeriesRow>(
      `WITH visitor_to_learner AS (
         SELECT DISTINCT ON (ea_all.visitor_id)
           ea_all.visitor_id,
           ea_all.learner_id
         FROM exam_attempts ea_all
         WHERE ea_all.learner_id IS NOT NULL
         ORDER BY ea_all.visitor_id, ea_all.started_at DESC
       )
       SELECT
         to_char((ea.started_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date, 'YYYY-MM-DD') AS day_vn,
         COUNT(DISTINCT ea.id)::int AS attempts,
         COUNT(DISTINCT COALESCE(ea.learner_id::text, vtl.learner_id::text, 'visitor:' || ea.visitor_id::text))::int AS unique_starters
       FROM exam_attempts ea
       JOIN exam_versions ev ON ev.id = ea.version_id
       JOIN exams e ON e.id = ev.exam_id
       JOIN exam_standards es ON es.id = e.standard_id
       LEFT JOIN visitor_to_learner vtl ON vtl.visitor_id = ea.visitor_id
       WHERE ($1::timestamptz IS NULL OR ea.started_at >= $1)
         AND ${standardFilterSql2}
       GROUP BY 1
       ORDER BY 1 ASC`,
      [cutoff, filters.standard],
    ),
    // 11. Read-only open backlog of submitted attempts lacking results (zero PII)
    canReconcileMissingResults
      ? pool.query<{
          missing_attempt_id: string;
          exam_code: string;
          exam_slug: string;
          exam_title: string;
          standard_code: string;
          level_code: string;
          mode: string;
          section_filter: string;
          submission_type: string | null;
          started_at: Date | string;
          submitted_at: Date | string | null;
          saved_answers_count: number;
          total_missing_count: number;
        }>(
          `SELECT
             ea.id AS missing_attempt_id,
             e.code AS exam_code,
             e.slug AS exam_slug,
             e.title AS exam_title,
             es.code AS standard_code,
             lv.code AS level_code,
             ea.mode,
             COALESCE(ea.section_filter, 'all') AS section_filter,
             ea.submission_type,
             ea.started_at,
             ea.submitted_at,
             COUNT(aa.id)::int AS saved_answers_count,
             COUNT(*) OVER()::int AS total_missing_count
           FROM exam_attempts ea
           JOIN exam_versions ev ON ev.id = ea.version_id
           JOIN exams e ON e.id = ev.exam_id
           JOIN exam_standards es ON es.id = e.standard_id
           JOIN levels lv ON lv.id = e.level_id
           LEFT JOIN results r ON r.attempt_id = ea.id
           LEFT JOIN attempt_answers aa ON aa.attempt_id = ea.id
           WHERE ea.status = 'submitted'
             AND r.id IS NULL
             AND ${buildStandardFilterSql(1, 'es', 'e')}
           GROUP BY ea.id, e.code, e.slug, e.title, es.code, lv.code
           ORDER BY COALESCE(ea.submitted_at, ea.started_at) DESC
           LIMIT 25`,
          [filters.standard],
        )
      : Promise.resolve({ rows: [] }),
    // 12. Content & Media inventory for Action Center & Teacher overview (passes under shd_staff_api)
    canViewMediaOps || canViewAcademicOps
      ? pool.query<{
          published_lessons_cnt: number;
          verified_audio_assets_cnt: number;
          asset_missing_metadata_count: number;
          lessons_missing_audio_fk_cnt: number;
        }>(
          `SELECT
             (SELECT COUNT(*)::int FROM learning_lessons WHERE status = 'published') AS published_lessons_cnt,
             (SELECT COUNT(*)::int FROM assets WHERE asset_type LIKE 'audio%' AND upload_status = 'verified') AS verified_audio_assets_cnt,
             (SELECT COUNT(*)::int FROM assets WHERE asset_type LIKE 'audio%' AND (COALESCE(file_size_bytes, 0) <= 0 OR upload_status <> 'verified')) AS asset_missing_metadata_count,
             (SELECT COUNT(*)::int FROM learning_lessons WHERE lesson_type IN ('diktat', 'hoeren', 'sprechen') AND audio_asset_id IS NULL) AS lessons_missing_audio_fk_cnt`,
        )
      : Promise.resolve({ rows: [] }),
    // 13. Previous period attempts & starters summary (when cutoff !== null)
    cutoff && prevCutoff
      ? pool.query<{
          prev_total_attempts: number;
          prev_completed_attempts: number;
          prev_graded_count: number;
          prev_unique_starters: number;
        }>(
          `WITH visitor_to_learner AS (
             SELECT DISTINCT ON (ea_all.visitor_id)
               ea_all.visitor_id,
               ea_all.learner_id
             FROM exam_attempts ea_all
             WHERE ea_all.learner_id IS NOT NULL
             ORDER BY ea_all.visitor_id, ea_all.started_at DESC
           )
           SELECT
             COUNT(DISTINCT ea.id)::int AS prev_total_attempts,
             COUNT(DISTINCT ea.id) FILTER (WHERE ea.status IN ('submitted', 'graded'))::int AS prev_completed_attempts,
             COUNT(DISTINCT r.id)::int AS prev_graded_count,
             COUNT(DISTINCT COALESCE(ea.learner_id::text, vtl.learner_id::text, 'visitor:' || ea.visitor_id::text))::int AS prev_unique_starters
           FROM exam_attempts ea
           JOIN exam_versions ev ON ev.id = ea.version_id
           JOIN exams e ON e.id = ev.exam_id
           JOIN exam_standards es ON es.id = e.standard_id
           LEFT JOIN visitor_to_learner vtl ON vtl.visitor_id = ea.visitor_id
           LEFT JOIN results r ON r.attempt_id = ea.id
           WHERE ea.started_at >= $1
             AND ea.started_at < $2
             AND ${standardFilterSql3}`,
          [prevCutoff, cutoff, filters.standard],
        )
      : Promise.resolve({ rows: [] }),
    // 14. Previous period daily trend
    cutoff && prevCutoff
      ? pool.query<RawDailySeriesRow>(
          `WITH visitor_to_learner AS (
             SELECT DISTINCT ON (ea_all.visitor_id)
               ea_all.visitor_id,
               ea_all.learner_id
             FROM exam_attempts ea_all
             WHERE ea_all.learner_id IS NOT NULL
             ORDER BY ea_all.visitor_id, ea_all.started_at DESC
           )
           SELECT
             to_char((ea.started_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date, 'YYYY-MM-DD') AS day_vn,
             COUNT(DISTINCT ea.id)::int AS attempts,
             COUNT(DISTINCT COALESCE(ea.learner_id::text, vtl.learner_id::text, 'visitor:' || ea.visitor_id::text))::int AS unique_starters
           FROM exam_attempts ea
           JOIN exam_versions ev ON ev.id = ea.version_id
           JOIN exams e ON e.id = ev.exam_id
           JOIN exam_standards es ON es.id = e.standard_id
           LEFT JOIN visitor_to_learner vtl ON vtl.visitor_id = ea.visitor_id
           WHERE ea.started_at >= $1
             AND ea.started_at < $2
             AND ${standardFilterSql3}
           GROUP BY 1
           ORDER BY 1 ASC`,
          [prevCutoff, cutoff, filters.standard],
        )
      : Promise.resolve({ rows: [] }),
    // 15. Previous period eligible CRM leads (only when leads:read + bounded range)
    canViewLeads && cutoff && prevCutoff
      ? pool.query<{ prev_eligible_leads: number }>(
          `SELECT
             COUNT(DISTINCT ld.id) FILTER (WHERE ${isCrmEligibleSql})::int AS prev_eligible_leads
           FROM leads ld
           JOIN v_masked_learners lr ON lr.id = ld.learner_id
           LEFT JOIN v_masked_guardians g ON g.learner_id = lr.id
           LEFT JOIN exam_attempts ea ON ea.id = ld.latest_attempt_id
           LEFT JOIN exam_versions ev ON ev.id = ea.version_id
           LEFT JOIN exams e ON e.id = ev.exam_id
           LEFT JOIN exam_standards es ON es.id = e.standard_id
           WHERE COALESCE(ea.started_at, ld.created_at) >= $1
             AND COALESCE(ea.started_at, ld.created_at) < $2
             AND (
               $3::text = 'all'
               OR (es.id IS NOT NULL AND ${standardFilterSql3})
             )`,
          [prevCutoff, cutoff, filters.standard],
        )
      : Promise.resolve({ rows: [] }),
    // 16. Teacher skill performance (result_section_scores under shd_staff_api)
    canViewTeacherWorkspace
      ? pool.query<{
          skill_code: string;
          skill_name: string;
          section_count: number;
          avg_pct: string | null;
        }>(
          `SELECT
             sk.code AS skill_code,
             sk.name AS skill_name,
             COUNT(rss.id)::int AS section_count,
             ROUND(AVG(CASE WHEN rss.max_score > 0 THEN (rss.score / rss.max_score) * 100 ELSE NULL END), 1)::text AS avg_pct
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
           GROUP BY sk.id, sk.code, sk.name
           ORDER BY AVG(CASE WHEN rss.max_score > 0 THEN (rss.score / rss.max_score) * 100 ELSE NULL END) ASC NULLS LAST, sk.name ASC`,
          [cutoff, filters.standard],
        )
      : Promise.resolve({ rows: [] }),
    // 17. Teacher 5-bucket score histogram (results under shd_staff_api)
    canViewTeacherWorkspace
      ? pool.query<{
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
             AND ${standardFilterSql2}`,
          [cutoff, filters.standard],
        )
      : Promise.resolve({ rows: [] }),
    // 18. Teacher published lessons breakdown by lesson_type
    canViewTeacherWorkspace
      ? pool.query<{
          lesson_type: string;
          cnt: number;
        }>(
          `SELECT
             lesson_type,
             COUNT(*)::int AS cnt
           FROM learning_lessons
           WHERE status = 'published'
           GROUP BY lesson_type
           ORDER BY cnt DESC, lesson_type ASC`,
        )
      : Promise.resolve({ rows: [] }),
    // 19. Advisor lead tier & 5 lifecycle group counts (only when leads:read)
    canViewLeads
      ? pool.query<{
          new_leads_in_range: number;
          tier_hot: number;
          tier_warm: number;
          tier_nurture: number;
          tier_unclassified: number;
          grp_seed_under18: number;
          grp_ausbildung_ready: number;
          grp_university_18b: number;
          grp_skilled_worker_18b: number;
          grp_general_referral: number;
          grp_unclassified: number;
        }>(
          `SELECT
             COUNT(DISTINCT ld.id)::int AS new_leads_in_range,
             COUNT(DISTINCT ld.id) FILTER (WHERE COALESCE(ld.lifecycle_tier, ld.lead_temperature) = 'hot')::int AS tier_hot,
             COUNT(DISTINCT ld.id) FILTER (WHERE COALESCE(ld.lifecycle_tier, ld.lead_temperature) = 'warm')::int AS tier_warm,
             COUNT(DISTINCT ld.id) FILTER (WHERE COALESCE(ld.lifecycle_tier, ld.lead_temperature) = 'nurture')::int AS tier_nurture,
             COUNT(DISTINCT ld.id) FILTER (
               WHERE COALESCE(ld.lifecycle_tier, ld.lead_temperature) IS NULL
                  OR COALESCE(ld.lifecycle_tier, ld.lead_temperature) NOT IN ('hot', 'warm', 'nurture')
             )::int AS tier_unclassified,
             COUNT(DISTINCT ld.id) FILTER (WHERE COALESCE(ld.lifecycle_group, 'unclassified') = 'seed_under18')::int AS grp_seed_under18,
             COUNT(DISTINCT ld.id) FILTER (WHERE COALESCE(ld.lifecycle_group, 'unclassified') = 'ausbildung_ready')::int AS grp_ausbildung_ready,
             COUNT(DISTINCT ld.id) FILTER (WHERE COALESCE(ld.lifecycle_group, 'unclassified') = 'university_18b')::int AS grp_university_18b,
             COUNT(DISTINCT ld.id) FILTER (WHERE COALESCE(ld.lifecycle_group, 'unclassified') = 'skilled_worker_18b')::int AS grp_skilled_worker_18b,
             COUNT(DISTINCT ld.id) FILTER (WHERE COALESCE(ld.lifecycle_group, 'unclassified') = 'general_referral')::int AS grp_general_referral,
             COUNT(DISTINCT ld.id) FILTER (WHERE COALESCE(ld.lifecycle_group, 'unclassified') = 'unclassified')::int AS grp_unclassified
           FROM leads ld
           LEFT JOIN exam_attempts ea ON ea.id = ld.latest_attempt_id
           LEFT JOIN exam_versions ev ON ev.id = ea.version_id
           LEFT JOIN exams e ON e.id = ev.exam_id
           LEFT JOIN exam_standards es ON es.id = e.standard_id
           WHERE ($1::timestamptz IS NULL OR COALESCE(ea.started_at, ld.created_at) >= $1)
             AND (
               $2::text = 'all'
               OR (es.id IS NOT NULL AND ${standardFilterSql2})
             )`,
          [cutoff, filters.standard],
        )
      : Promise.resolve({ rows: [] }),
    // 20. Previous period new leads count for advisor comparison
    canViewLeads && cutoff && prevCutoff
      ? pool.query<{ prev_new_leads: number }>(
          `SELECT
             COUNT(DISTINCT ld.id)::int AS prev_new_leads
           FROM leads ld
           LEFT JOIN exam_attempts ea ON ea.id = ld.latest_attempt_id
           LEFT JOIN exam_versions ev ON ev.id = ea.version_id
           LEFT JOIN exams e ON e.id = ev.exam_id
           LEFT JOIN exam_standards es ON es.id = e.standard_id
           WHERE COALESCE(ea.started_at, ld.created_at) >= $1
             AND COALESCE(ea.started_at, ld.created_at) < $2
             AND (
               $3::text = 'all'
               OR (es.id IS NOT NULL AND ${standardFilterSql3})
             )`,
          [prevCutoff, cutoff, filters.standard],
        )
      : Promise.resolve({ rows: [] }),
    // 21. Staff learner completeness & anonymization summary via Security Barrier View v_staff_learners
    canViewLeads || canViewCompliance
      ? pool.query<{
          active_learners: number;
          anonymized_learners: number;
          incomplete_learners: number;
        }>(
          `SELECT
             COUNT(*) FILTER (WHERE lr.anonymized_at IS NULL)::int AS active_learners,
             COUNT(*) FILTER (WHERE lr.anonymized_at IS NOT NULL)::int AS anonymized_learners,
             COUNT(*) FILTER (
               WHERE lr.anonymized_at IS NULL
                 AND (lr.learning_goal_code IS NULL OR lr.target_level_code IS NULL OR lr.phone_verified_at IS NULL)
             )::int AS incomplete_learners
           FROM v_staff_learners lr`,
        )
      : Promise.resolve({ rows: [] }),
    // 22. Advisor learner goal distribution via v_staff_learners + learning_goals
    canViewLeads
      ? pool.query<{
          goal_key: string;
          goal_label: string;
          cnt: number;
        }>(
          `SELECT
             COALESCE(lr.learning_goal_code, 'unassigned') AS goal_key,
             COALESCE(lg.name, 'Chưa cập nhật mục tiêu') AS goal_label,
             COUNT(*)::int AS cnt
           FROM v_staff_learners lr
           LEFT JOIN learning_goals lg ON lg.code = lr.learning_goal_code
           WHERE lr.anonymized_at IS NULL
           GROUP BY 1, 2
           ORDER BY cnt DESC, goal_label ASC`,
        )
      : Promise.resolve({ rows: [] }),
    // 23. DPO compliance requests & opt-out summary (only when compliance:read)
    canViewCompliance
      ? pool.query<{
          total_requests: number;
          pending_requests: number;
          marketing_opt_outs: number;
        }>(
          `SELECT
             (SELECT COUNT(*)::int FROM data_requests) AS total_requests,
             (SELECT COUNT(*)::int FROM data_requests WHERE status = 'pending') AS pending_requests,
             (SELECT COUNT(*)::int FROM leads WHERE marketing_opt_out_at IS NOT NULL) AS marketing_opt_outs`,
        )
      : Promise.resolve({ rows: [] }),
  ]);

  const dbLatencyMs = Math.max(1, Date.now() - queryStartMs);

  // SEC-07: Never query admin_demo_leads in Production and never mix demo counts into real KPIs.
  let demoContext: DemoIsolationContext | null = null;
  if (env.isDemoMode && env.runtimeStage !== 'production') {
    const demoRes = await pool
      .query<{ cnt: number }>(`SELECT COUNT(*)::int AS cnt FROM admin_demo_leads`)
      .catch(() => ({ rows: [{ cnt: 0 }] }));
    demoContext = {
      isDemoEnvironment: true,
      isolatedDemoLeadsCount: demoRes.rows[0]?.cnt ?? 0,
      note: 'Dữ liệu mẫu trình diễn được tách riêng hoàn toàn, không cộng vào chỉ số thực tế.',
    };
  }

  const attemptRow = attemptStatsRes.rows[0];
  const totalAttempts = attemptRow?.total_attempts ?? 0;
  const completedAttempts = attemptRow?.completed_attempts ?? 0;
  const completionRatePct = toPctOrNull(completedAttempts, totalAttempts);
  const gradedCount = attemptRow?.graded_count ?? 0;

  const fullTest: AttemptSegmentMetrics = {
    totalAttempts: attemptRow?.full_test_attempts ?? 0,
    completedAttempts: attemptRow?.full_test_completed ?? 0,
    completionRatePct: toPctOrNull(
      attemptRow?.full_test_completed ?? 0,
      attemptRow?.full_test_attempts ?? 0,
    ),
    gradedCount: attemptRow?.full_test_graded ?? 0,
    averageScorePct:
      (attemptRow?.full_test_graded ?? 0) > 0 &&
      attemptRow?.full_test_avg_pct !== null &&
      attemptRow?.full_test_avg_pct !== undefined
        ? Number(attemptRow.full_test_avg_pct)
        : null,
    passRatePct: toPctOrNull(attemptRow?.full_test_passed ?? 0, attemptRow?.full_test_graded ?? 0),
  };

  const skillOnly: AttemptSegmentMetrics = {
    totalAttempts: attemptRow?.skill_only_attempts ?? 0,
    completedAttempts: attemptRow?.skill_only_completed ?? 0,
    completionRatePct: toPctOrNull(
      attemptRow?.skill_only_completed ?? 0,
      attemptRow?.skill_only_attempts ?? 0,
    ),
    gradedCount: attemptRow?.skill_only_graded ?? 0,
    averageScorePct:
      (attemptRow?.skill_only_graded ?? 0) > 0 &&
      attemptRow?.skill_only_avg_pct !== null &&
      attemptRow?.skill_only_avg_pct !== undefined
        ? Number(attemptRow.skill_only_avg_pct)
        : null,
    passRatePct: toPctOrNull(
      attemptRow?.skill_only_passed ?? 0,
      attemptRow?.skill_only_graded ?? 0,
    ),
  };

  const averageScorePct = fullTest.averageScorePct;
  const passRatePct = fullTest.passRatePct;

  const totalDistAttempts = dynamicDistRes.rows.reduce((sum, r) => sum + r.attempt_count, 0);
  const distribution: ProviderDistributionItem[] = dynamicDistRes.rows.map((row, idx) => ({
    standardCode: row.standard_code,
    standardName: row.standard_name,
    levelCode: row.level_code,
    label: row.bucket_label,
    attempts: row.attempt_count,
    publishedExams: row.published_exams,
    sharePct: toPctOrNull(row.attempt_count, totalDistAttempts),
    toneClass: DISTRIBUTION_TONES[idx % DISTRIBUTION_TONES.length]!,
  }));

  const availableStandards: AvailableExamStandardOption[] = standardsRes.rows.map((s) => ({
    code: s.code,
    name: s.name,
  }));

  const topWrongQuestions: WrongQuestionItem[] = wrongQuestionsRes.rows.map((row) => ({
    sourceQuestionId: row.source_question_id,
    promptText: row.prompt_text,
    skill: row.skill,
    sectionTitle: row.section_title,
    examSlug: row.exam_slug,
    examTitle: row.exam_title,
    attemptCount: row.attempt_count,
    wrongCount: row.wrong_count,
    wrongRatePct: row.attempt_count > 0 ? Math.round((row.wrong_count / row.attempt_count) * 100) : 0,
    isSmallSample: row.attempt_count < 5,
    smallSampleWarning:
      row.attempt_count < 5
        ? 'Cỡ mẫu nhỏ (< 5 lượt chấm) — chưa đủ kết luận học thuật'
        : null,
  }));
  const hasSmallSampleWrongQuestions = topWrongQuestions.some((q) => q.isSmallSample);

  let conversion: ConversionKpiBlock | null = null;
  let under18PendingGuardian = 0;
  let hotUnprocessedLeads = 0;
  if (canViewLeads) {
    const fRow = cohortFunnelRes.rows[0];
    const cRow = leadComplianceRes.rows[0];

    const cohortStarted = fRow?.cohort_started_learners ?? 0;
    const cohortSubmitted = fRow?.cohort_submitted_learners ?? 0;
    const cohortLead = fRow?.cohort_lead_learners ?? 0;
    const cohortEligible = fRow?.cohort_eligible_crm_learners ?? 0;
    const cohortConfirmedRaw = fRow?.cohort_confirmed_crm_learners ?? 0;
    const cohortConfirmed = crmConfigured ? cohortConfirmedRaw : null;

    const totalLeads = cRow?.total_leads ?? 0;
    const phoneVerifiedCount = cRow?.phone_verified_count ?? 0;
    const educationConsentCount = cRow?.education_consent_count ?? 0;
    const careerMarketingConsentCount = cRow?.career_marketing_consent_count ?? 0;
    const guardianVerifiedOrAdultCount = cRow?.guardian_verified_or_adult_count ?? 0;
    const eligibleForCrmCount = cRow?.eligible_for_crm_count ?? 0;
    const crmConfirmedCount = crmConfigured ? (cRow?.crm_confirmed_count ?? 0) : null;
    const hotProgramLeads = cRow?.hot_leads ?? 0;
    hotUnprocessedLeads = cRow?.hot_unprocessed_leads ?? hotProgramLeads;
    under18PendingGuardian = cRow?.under18_pending_guardian ?? 0;

    const crmSyncRatePct =
      crmConfigured && crmConfirmedCount !== null
        ? toPctOrNull(crmConfirmedCount, eligibleForCrmCount)
        : null;

    const funnel: FunnelStage[] = [
      {
        key: 'started',
        label: 'Người học bắt đầu thi (duy nhất)',
        count: cohortStarted,
        stepConversionPct: cohortStarted > 0 ? 100 : null,
        cohortConversionPct: cohortStarted > 0 ? 100 : null,
        conversionPct: cohortStarted > 0 ? 100 : null,
        displayValue: cohortStarted > 0 ? '100%' : 'N/A',
      },
      {
        key: 'submitted',
        label: 'Người học nộp bài',
        count: cohortSubmitted,
        stepConversionPct: toPctOrNull(cohortSubmitted, cohortStarted),
        cohortConversionPct: toPctOrNull(cohortSubmitted, cohortStarted),
        conversionPct: toPctOrNull(cohortSubmitted, cohortStarted),
        displayValue:
          toPctOrNull(cohortSubmitted, cohortStarted) !== null
            ? `${toPctOrNull(cohortSubmitted, cohortStarted)}%`
            : 'N/A',
      },
      {
        key: 'lead',
        label: 'Lead định danh (trong cohort)',
        count: cohortLead,
        stepConversionPct: toPctOrNull(cohortLead, cohortSubmitted),
        cohortConversionPct: toPctOrNull(cohortLead, cohortStarted),
        conversionPct: toPctOrNull(cohortLead, cohortSubmitted),
        displayValue:
          toPctOrNull(cohortLead, cohortSubmitted) !== null
            ? `${toPctOrNull(cohortLead, cohortSubmitted)}%`
            : 'N/A',
      },
      {
        key: 'eligible_crm',
        label: 'Đủ điều kiện chuyển CRM (SĐT + đồng ý tư vấn + PH)',
        count: cohortEligible,
        stepConversionPct: toPctOrNull(cohortEligible, cohortLead),
        cohortConversionPct: toPctOrNull(cohortEligible, cohortStarted),
        conversionPct: toPctOrNull(cohortEligible, cohortLead),
        displayValue:
          toPctOrNull(cohortEligible, cohortLead) !== null
            ? `${toPctOrNull(cohortEligible, cohortLead)}%`
            : 'N/A',
      },
      {
        key: 'confirmed_crm',
        label: 'Đã đồng bộ One Center CRM thật',
        count: cohortConfirmed,
        stepConversionPct:
          cohortConfirmed !== null ? toPctOrNull(cohortConfirmed, cohortEligible) : null,
        cohortConversionPct:
          cohortConfirmed !== null ? toPctOrNull(cohortConfirmed, cohortStarted) : null,
        conversionPct:
          cohortConfirmed !== null ? toPctOrNull(cohortConfirmed, cohortEligible) : null,
        displayValue: !crmConfigured
          ? 'N/A'
          : toPctOrNull(cohortConfirmed ?? 0, cohortEligible) !== null
            ? `${toPctOrNull(cohortConfirmed ?? 0, cohortEligible)}%`
            : 'N/A',
        note: !crmConfigured ? CRM_NOT_CONFIGURED_REASON : undefined,
      },
    ];

    conversion = {
      cohortUniqueStartedLearners: cohortStarted,
      cohortUniqueSubmittedLearners: cohortSubmitted,
      totalLeads,
      phoneVerifiedCount,
      educationConsentCount,
      careerMarketingConsentCount,
      guardianVerifiedOrAdultCount,
      eligibleForCrmCount,
      crmConfirmedCount,
      crmConfigured,
      crmStatusLabel: crmConfigured ? 'Đã kết nối One Center CRM' : CRM_NOT_CONFIGURED_REASON,
      crmSyncRatePct,
      verifiedLeads: phoneVerifiedCount,
      validConsentLeads: eligibleForCrmCount,
      hotProgramLeads,
      under18PendingGuardianLeads: under18PendingGuardian,
      syncedCrmCount: crmConfirmedCount,
      crmConversionRatePct: crmSyncRatePct,
      funnel,
      unconnectedMetrics: {
        seoVisits: {
          label: 'Lượt truy cập SEO',
          value: null,
          displayValue: 'N/A',
          reason: 'Chưa kết nối Analytics SEO (GA4 / Plausible)',
        },
        cac: {
          label: 'Chi phí mỗi Lead (CAC)',
          value: null,
          displayValue: 'N/A',
          reason: 'Chưa có nguồn chi phí quảng cáo',
        },
        roi: {
          label: 'ROI / Doanh thu chuyển đổi',
          value: null,
          displayValue: 'N/A',
          reason: 'Chưa kết nối One Center CRM',
        },
      },
    };
  }

  const draftRow = draftStatsRes.rows[0];
  const draftPipeline = canViewAcademicOps
    ? {
        draft: draftRow?.draft_cnt ?? 0,
        aiChecked: draftRow?.ai_checked_cnt ?? 0,
        approved: draftRow?.approved_cnt ?? 0,
        rejected: draftRow?.rejected_cnt ?? 0,
        published: draftRow?.published_cnt ?? 0,
        stalePendingOver48h: draftRow?.stale_pending_cnt ?? 0,
      }
    : null;

  const outboxRow = outboxStatsRes.rows[0];
  const crmOutbox = canViewCrmOps
    ? {
        pending: outboxRow?.pending_cnt ?? 0,
        processing: outboxRow?.processing_cnt ?? 0,
        delivered: outboxRow?.delivered_cnt ?? 0,
        failed: outboxRow?.failed_cnt ?? 0,
        deadLetter: outboxRow?.dead_letter_cnt ?? 0,
      }
    : null;

  const r2Configured = isR2Configured();
  const piiKeyConfigured = Boolean(
    process.env.PII_ENCRYPTION_KEY && process.env.PII_ENCRYPTION_KEY.trim().length >= 32,
  );
  const studentWebConfiguredUrl = env.NEXT_PUBLIC_STUDENT_WEB_URL?.trim() || null;

  // Build Executive Phase 1 metrics cleanly
  const execRow = executiveAttemptMetricsRes.rows[0];
  const uniqueStarters =
    execRow?.cohort_unique_starters_window ?? conversion?.cohortUniqueStartedLearners ?? 0;
  const submittedMissingResultCountInRange =
    execRow?.submitted_missing_results_in_range ??
    Math.max(0, completedAttempts - gradedCount);
  const publishedExamsCount =
    execRow?.published_exams_filtered ??
    distribution.reduce((sum, item) => sum + item.publishedExams, 0);

  const missingResultAttempts: MissingResultAttemptItem[] = missingResultDetailsRes.rows.map(
    (row) => {
      const startedMs = new Date(row.started_at).getTime();
      const submittedMs = row.submitted_at ? new Date(row.submitted_at).getTime() : Number.NaN;
      const elapsedMs =
        !Number.isNaN(startedMs) && !Number.isNaN(submittedMs) && submittedMs >= startedMs
          ? submittedMs - startedMs
          : null;
      return {
        attemptId: row.missing_attempt_id,
        examCode: row.exam_code,
        examSlug: row.exam_slug,
        examTitle: row.exam_title,
        standardCode: row.standard_code,
        levelCode: row.level_code,
        mode: row.mode,
        sectionFilter: row.section_filter,
        submissionType: row.submission_type,
        startedAt: new Date(row.started_at).toISOString(),
        submittedAt: row.submitted_at ? new Date(row.submitted_at).toISOString() : null,
        elapsedMs,
        savedAnswersCount: row.saved_answers_count,
      };
    },
  );
  const openMissingTotalFromSql =
    missingResultDetailsRes.rows[0]?.total_missing_count ?? missingResultAttempts.length;
  const openSubmittedMissingResultCount = Math.max(
    submittedMissingResultCountInRange,
    openMissingTotalFromSql,
  );

  const prevSummary = prevAttemptSummaryRes.rows[0];
  const hasPreviousBounds = filters.range !== 'all' && cutoff !== null && prevCutoff !== null;
  const prevAttempts = hasPreviousBounds ? (prevSummary?.prev_total_attempts ?? 0) : null;
  const prevSubmitted = hasPreviousBounds ? (prevSummary?.prev_completed_attempts ?? 0) : null;
  const prevGraded = hasPreviousBounds ? (prevSummary?.prev_graded_count ?? 0) : null;
  const prevUniqueStarters = hasPreviousBounds ? (prevSummary?.prev_unique_starters ?? 0) : null;
  const prevCompletionRatePct =
    prevAttempts !== null && prevSubmitted !== null
      ? toPctOrNull(prevSubmitted, prevAttempts)
      : null;
  const prevEligibleLeads =
    canViewLeads && hasPreviousBounds
      ? (prevEligibleLeadsRes.rows[0]?.prev_eligible_leads ?? 0)
      : null;

  const learningTrend = buildDailyTrendSeries({
    range: filters.range,
    currentRows: dailyTrendRes.rows,
    previousRows: prevDailyTrendRes.rows,
    now,
  });
  const hasPreviousTrendData = learningTrend.some((p) => (p.previousAttempts ?? 0) > 0);

  const uniqueStartersComparison = computePeriodComparison({
    current: uniqueStarters,
    previous: prevUniqueStarters,
    range: filters.range,
    unit: 'count',
  });
  const eligibleLeadsComparison = conversion
    ? computePeriodComparison({
        current: conversion.eligibleForCrmCount,
        previous: prevEligibleLeads,
        range: filters.range,
        unit: 'count',
      })
    : null;

  const contentRow = contentInventoryRes.rows[0];
  const pendingDraftsCount = draftPipeline
    ? draftPipeline.draft + draftPipeline.aiChecked + draftPipeline.approved
    : 0;
  const contentHealth: ExecutiveContentHealth = {
    publishedExams: publishedExamsCount,
    targetExamsProposal: 47,
    publishedLessons: contentRow?.published_lessons_cnt ?? 0,
    verifiedAudioAssets: contentRow?.verified_audio_assets_cnt ?? 0,
    targetAudioProposal: 300,
    audioMissingSizeCount: contentRow?.asset_missing_metadata_count ?? 0,
    lessonsMissingAudioFkCount: contentRow?.lessons_missing_audio_fk_cnt ?? 0,
    pendingDrafts: pendingDraftsCount,
    stalePendingOver48h: draftPipeline?.stalePendingOver48h ?? 0,
  };

  // M01.04 Legacy Actionable Alerts — preserved for API compatibility & RBAC verification
  const candidateAlerts: Array<
    DashboardAlertItem & { requiredPermissions: readonly AdminPermission[] }
  > = [];

  if (draftPipeline && draftPipeline.draft + draftPipeline.aiChecked + draftPipeline.approved > 0) {
    const waitingCount = draftPipeline.draft + draftPipeline.aiChecked + draftPipeline.approved;
    candidateAlerts.push({
      id: 'drafts-pending-review',
      severity: draftPipeline.stalePendingOver48h > 0 ? 'danger' : 'warning',
      category: 'academic',
      title: 'Bản nháp đề thi đang chờ xử lý / duyệt xuất bản',
      detail: `${draftPipeline.draft} nháp mới · ${draftPipeline.aiChecked} đã AI-Check · ${draftPipeline.approved} chờ Admin xuất bản${draftPipeline.stalePendingOver48h > 0 ? ` (${draftPipeline.stalePendingOver48h} quá 48h)` : ''}.`,
      count: waitingCount,
      actionLabel: 'Mở hàng đợi Đề thi',
      actionHref: '/exams',
      requiredPermissions: ['exams:read', 'exams:approve', 'exams:publish'],
    });
  }

  if (crmOutbox && crmOutbox.failed + crmOutbox.deadLetter > 0) {
    const errorCount = crmOutbox.failed + crmOutbox.deadLetter;
    candidateAlerts.push({
      id: 'crm-outbox-errors',
      severity: crmOutbox.deadLetter > 0 ? 'danger' : 'warning',
      category: 'leads_crm',
      title: 'Sự kiện đồng bộ One Center CRM gặp lỗi',
      detail: `${crmOutbox.failed} lượt gửi lỗi · ${crmOutbox.deadLetter} lượt tạm dừng trong hàng đợi đồng bộ CRM cần kiểm tra.`,
      count: errorCount,
      actionLabel: 'Kiểm tra Lead & CRM',
      actionHref: '/leads',
      requiredPermissions: ['leads:read', 'leads:sync_crm'],
    });
  }

  if (canViewLeads && under18PendingGuardian > 0) {
    candidateAlerts.push({
      id: 'under18-guardian-pending',
      severity: 'warning',
      category: 'compliance',
      title: 'Lead dưới 18 tuổi đang chờ xác minh Phụ huynh',
      detail: `${under18PendingGuardian} hồ sơ học viên < 18 tuổi đang tạm giữ theo quy định bảo vệ dữ liệu cho tới khi phụ huynh xác nhận.`,
      count: under18PendingGuardian,
      actionLabel: 'Xem hồ sơ Lead <18',
      actionHref: '/leads',
      requiredPermissions: ['leads:read', 'compliance:read'],
    });
  }

  if (!r2Configured) {
    candidateAlerts.push({
      id: 'r2-storage-unconfigured',
      severity: 'info',
      category: 'system',
      title: 'Cloudflare R2 Storage chưa cấu hình đầy đủ',
      detail:
        'Thiếu biến môi trường R2_S3_ENDPOINT / R2_ACCESS_KEY_ID / R2_SECRET_ACCESS_KEY; presigned upload Audio đang tạm tắt.',
      count: 1,
      actionLabel: 'Kiểm tra Ngân hàng đề',
      actionHref: '/exams',
      requiredPermissions: ['media:presign', 'system:read'],
    });
  }

  if (env.runtimeStage === 'production' && !piiKeyConfigured) {
    candidateAlerts.push({
      id: 'pii-key-missing',
      severity: 'danger',
      category: 'system',
      title: 'Cảnh báo bảo mật: thiếu PII_ENCRYPTION_KEY đạt chuẩn',
      detail: 'Cần cấu hình khóa AES-256-GCM tối thiểu 32 ký tự để giải mã/mã hóa SĐT an toàn.',
      count: 1,
      actionLabel: 'Quản trị Nhân sự & Bảo mật',
      actionHref: '/staff',
      requiredPermissions: ['staff:read', 'system:read'],
    });
  }

  if (env.isDemoMode && env.runtimeStage === 'demo') {
    candidateAlerts.push({
      id: 'runtime-demo-isolation',
      severity: 'info',
      category: 'system',
      title: 'Hệ thống đang chạy ở chế độ Demo Cô lập',
      detail:
        'Đăng nhập nhanh Demo đang bật; các chỉ số vận hành thực tế không gộp dữ liệu mẫu trình diễn.',
      count: 1,
      actionLabel: 'Quản trị Nhân sự',
      actionHref: '/staff',
      requiredPermissions: ['staff:read', 'system:read'],
    });
  }

  const alerts: DashboardAlertItem[] = candidateAlerts
    .filter((alert) => hasAnyPermission(actorRole, alert.requiredPermissions))
    .map(({ requiredPermissions: _ignored, ...publicAlert }) => publicAlert);

  const nowIso = now.toISOString();

  // Build role-scoped workspaces strictly guarded by RBAC (zero cross-role data leakage)
  let teacherWorkspace: TeacherWorkspaceData | null = null;
  if (canViewTeacherWorkspace) {
    const skillPerformance: TeacherSkillScoreItem[] = teacherSkillRes.rows.map((row) => ({
      skillCode: row.skill_code,
      skillName: row.skill_name,
      sectionCount: row.section_count,
      avgScorePct: row.avg_pct !== null ? Number(row.avg_pct) : null,
      isSmallSample: row.section_count < 5,
    }));

    const histRow = teacherHistogramRes.rows[0];
    const countsByKey: Record<ScoreHistogramBucketKey, number> = {
      '0-20': histRow?.b0_20 ?? 0,
      '21-40': histRow?.b21_40 ?? 0,
      '41-60': histRow?.b41_60 ?? 0,
      '61-80': histRow?.b61_80 ?? 0,
      '81-100': histRow?.b81_100 ?? 0,
    };
    const totalHistogramCount = Object.values(countsByKey).reduce((sum, c) => sum + c, 0);
    const scoreHistogram: TeacherScoreBucket[] = SCORE_HISTOGRAM_BUCKET_SPECS.map((spec) => {
      const count = countsByKey[spec.key];
      return {
        ...spec,
        count,
        pct: totalHistogramCount > 0 ? Math.round((count / totalHistogramCount) * 100) : null,
      };
    });

    const lessonTypeLabels: Record<string, string> = {
      diktat: 'Diktat',
      sprechen: 'Sprechen',
      schreiben: 'Schreiben',
      hoeren: 'Hören',
      lesen: 'Lesen',
    };
    const publishedContentSlices: TeacherContentUnitSlice[] = [
      { key: 'exams', label: 'Đề thi xuất bản', count: publishedExamsCount },
      ...teacherLessonsBreakdownRes.rows.map((row) => ({
        key: `lesson-${row.lesson_type}`,
        label: lessonTypeLabels[row.lesson_type] ?? row.lesson_type,
        count: row.cnt,
      })),
    ];

    const draftsNeedingEditCount = (draftPipeline?.draft ?? 0) + (draftPipeline?.rejected ?? 0);
    const draftsAwaitingReviewCount = (draftPipeline?.aiChecked ?? 0) + (draftPipeline?.approved ?? 0);

    const teacherActionItems: ExecutiveActionItem[] = [
      {
        id: 'teacher-drafts-need-edit',
        tone: draftsNeedingEditCount > 0 ? 'warning' : 'success',
        title: 'Bản nháp đề thi cần chỉnh sửa',
        detail:
          draftsNeedingEditCount > 0
            ? `${draftPipeline?.draft ?? 0} bản nháp mới · ${draftPipeline?.rejected ?? 0} bản cần sửa lại.`
            : 'Không có bản nháp cần biên tập lại.',
        count: draftsNeedingEditCount,
        actionType: 'link',
        actionHref: '/exams',
        actionLabel: 'Mở ngân hàng đề',
      },
      {
        id: 'teacher-drafts-review-queue',
        tone: draftsAwaitingReviewCount > 0 ? 'warning' : 'info',
        title: 'Đề thi chờ kiểm duyệt / xuất bản',
        detail:
          draftsAwaitingReviewCount > 0
            ? `${draftPipeline?.aiChecked ?? 0} chờ GV duyệt · ${draftPipeline?.approved ?? 0} chờ xuất bản${
                contentHealth.stalePendingOver48h > 0
                  ? ` (${contentHealth.stalePendingOver48h} quá 48h)`
                  : ''
              }.`
            : 'Hàng đợi kiểm duyệt đề thi đang sạch.',
        count: draftsAwaitingReviewCount,
        actionType: 'link',
        actionHref: '/exams/reviews',
        actionLabel: 'Kiểm duyệt đề',
      },
      {
        id: 'teacher-missing-results',
        tone: openSubmittedMissingResultCount > 0 ? 'danger' : 'success',
        title: 'Bài thi đã nộp thiếu kết quả',
        detail:
          openSubmittedMissingResultCount > 0
            ? `${openSubmittedMissingResultCount} lượt đã nộp chưa có bản ghi điểm (chế độ chỉ đọc, không PII).`
            : 'Tất cả lượt nộp bài đều đã có kết quả chấm.',
        count: openSubmittedMissingResultCount,
        actionType: 'drawer_missing_results',
        actionLabel: 'Mở danh sách đối soát',
      },
      {
        id: 'teacher-lessons-media-review',
        tone:
          contentHealth.audioMissingSizeCount > 0 || contentHealth.lessonsMissingAudioFkCount > 0
            ? 'info'
            : 'success',
        title: 'Học liệu & Audio cần rà soát',
        detail:
          contentHealth.audioMissingSizeCount > 0 || contentHealth.lessonsMissingAudioFkCount > 0
            ? `${contentHealth.audioMissingSizeCount} tệp audio thiếu dung lượng · ${contentHealth.lessonsMissingAudioFkCount} bài học âm thanh chưa gắn liên kết tài nguyên (trên tổng ${contentHealth.publishedLessons} bài xuất bản).`
            : 'Toàn bộ học liệu và tệp audio đều đã gắn đủ thông tin.',
        count: contentHealth.lessonsMissingAudioFkCount + contentHealth.audioMissingSizeCount,
        actionType: 'link',
        actionHref: '/lessons',
        actionLabel: 'Kiểm tra học liệu',
      },
    ];

    teacherWorkspace = {
      skillPerformance,
      scoreHistogram,
      publishedContentSlices,
      pendingDraftsTotal: pendingDraftsCount,
      draftsNeedingEditCount,
      draftsAwaitingReviewCount,
      stalePendingOver48h: contentHealth.stalePendingOver48h,
      actionItems: teacherActionItems,
    };
  }

  let advisorWorkspace: AdvisorWorkspaceData | null = null;
  let sharedNewLeadsInRange = conversion?.totalLeads ?? 0;
  let sharedNewLeadsComparison: PeriodComparisonDelta = computePeriodComparison({
    current: sharedNewLeadsInRange,
    previous: null,
    range: filters.range,
    unit: 'count',
  });
  let sharedLeadTiers: AdvisorTierItem[] = [];
  let sharedLifecycleGroups: AdvisorLifecycleGroupItem[] = [];

  if (canViewLeads && conversion) {
    const advRow = advisorPipelineRes.rows[0];
    const learnerSummary = staffLearnerProfileSummaryRes.rows[0];
    sharedNewLeadsInRange = advRow?.new_leads_in_range ?? conversion.totalLeads;
    const prevNewLeads = hasPreviousBounds
      ? (prevAdvisorLeadsRes.rows[0]?.prev_new_leads ?? 0)
      : null;
    sharedNewLeadsComparison = computePeriodComparison({
      current: sharedNewLeadsInRange,
      previous: prevNewLeads,
      range: filters.range,
      unit: 'count',
    });
    const incompleteProfilesCount = learnerSummary?.incomplete_learners ?? 0;

    sharedLeadTiers = [
      { key: 'hot', label: 'Hot Lead (Ưu tiên ngay)', count: advRow?.tier_hot ?? 0 },
      { key: 'warm', label: 'Warm Lead (Đang quan tâm)', count: advRow?.tier_warm ?? 0 },
      { key: 'nurture', label: 'Nurture (Ươm mầm dài hạn)', count: advRow?.tier_nurture ?? 0 },
      { key: 'unclassified', label: 'Chưa phân tầng', count: advRow?.tier_unclassified ?? 0 },
    ];

    sharedLifecycleGroups = [
      { key: 'seed_under18', label: 'Ươm mầm THCS / THPT (<18)', count: advRow?.grp_seed_under18 ?? 0 },
      { key: 'ausbildung_ready', label: 'Sẵn sàng Ausbildung (18–24)', count: advRow?.grp_ausbildung_ready ?? 0 },
      { key: 'university_18b', label: 'Sinh viên ĐH (§18b)', count: advRow?.grp_university_18b ?? 0 },
      { key: 'skilled_worker_18b', label: 'Lao động tay nghề (§18b)', count: advRow?.grp_skilled_worker_18b ?? 0 },
      { key: 'general_referral', label: 'Nguồn giới thiệu chung', count: advRow?.grp_general_referral ?? 0 },
      { key: 'unclassified', label: 'Chưa phân nhóm vòng đời', count: advRow?.grp_unclassified ?? 0 },
    ];

    const learningGoals: AdvisorGoalItem[] = staffGoalDistributionRes.rows.map((row) => ({
      key: row.goal_key,
      label: row.goal_label,
      count: row.cnt,
    }));

    const advisorActionItems: ExecutiveActionItem[] = [
      {
        id: 'advisor-eligible-leads',
        tone: conversion.eligibleForCrmCount > 0 ? 'success' : 'info',
        title: 'Lead đủ điều kiện tư vấn',
        detail:
          conversion.eligibleForCrmCount > 0
            ? `${conversion.eligibleForCrmCount} Lead đủ ĐK SĐT + đồng ý tư vấn + phụ huynh <18.`
            : `0/${conversion.totalLeads} Lead đủ toàn bộ ĐK (đang thiếu đồng ý tư vấn hoặc xác nhận <18).`,
        count: conversion.eligibleForCrmCount,
        actionType: 'link',
        actionHref: '/leads',
        actionLabel: 'Mở danh sách Lead',
      },
      {
        id: 'advisor-under18-guardian',
        tone: under18PendingGuardian > 0 ? 'warning' : 'success',
        title: 'Lead <18 chờ xác minh phụ huynh',
        detail:
          under18PendingGuardian > 0
            ? `${under18PendingGuardian} hồ sơ dưới 18 tuổi đang tạm giữ chờ phụ huynh duyệt trước khi liên hệ.`
            : 'Không có hồ sơ <18 chờ xác nhận phụ huynh.',
        count: under18PendingGuardian,
        actionType: 'link',
        actionHref: '/leads',
        actionLabel: 'Kiểm tra hồ sơ <18',
      },
      {
        id: 'advisor-incomplete-profiles',
        tone: incompleteProfilesCount > 0 ? 'warning' : 'success',
        title: 'Hồ sơ học viên cần bổ sung',
        detail:
          incompleteProfilesCount > 0
            ? `${incompleteProfilesCount} hồ sơ đang hoạt động thiếu mục tiêu học, trình độ đích hoặc SĐT xác thực.`
            : 'Tất cả hồ sơ đang hoạt động đều đủ thông tin tư vấn.',
        count: incompleteProfilesCount,
        actionType: 'link',
        actionHref: '/students',
        actionLabel: 'Mở danh bạ học viên',
      },
    ];

    advisorWorkspace = {
      newLeadsInRange: sharedNewLeadsInRange,
      newLeadsComparison: sharedNewLeadsComparison,
      hotLeadsCount: conversion.hotProgramLeads,
      eligibleForCrmCount: conversion.eligibleForCrmCount,
      under18PendingGuardianCount: under18PendingGuardian,
      activeLearnersCount: learnerSummary?.active_learners ?? 0,
      anonymizedLearnersCount: learnerSummary?.anonymized_learners ?? 0,
      incompleteProfilesCount,
      leadTiers: sharedLeadTiers,
      lifecycleGroups: sharedLifecycleGroups,
      learningGoals,
      actionItems: advisorActionItems,
    };
  }

  let dpoWorkspace: DpoWorkspaceData | null = null;
  if (canViewCompliance) {
    const dpoRow = dpoRequestsSummaryRes.rows[0];
    const learnerSummary = staffLearnerProfileSummaryRes.rows[0];
    const dataRequestsTotal = dpoRow?.total_requests ?? 0;
    const dataRequestsPending = dpoRow?.pending_requests ?? 0;
    const marketingOptOutCount = dpoRow?.marketing_opt_outs ?? 0;
    const totalLeadsCount = conversion?.totalLeads ?? 0;

    dpoWorkspace = {
      totalLeads: totalLeadsCount,
      phoneVerifiedCount: conversion?.phoneVerifiedCount ?? 0,
      activeEducationConsentCount: conversion?.educationConsentCount ?? 0,
      activeCareerConsentCount: conversion?.careerMarketingConsentCount ?? 0,
      guardianVerifiedOrAdultCount: conversion?.guardianVerifiedOrAdultCount ?? 0,
      eligibleForCrmCount: conversion?.eligibleForCrmCount ?? 0,
      under18PendingGuardianCount: under18PendingGuardian,
      marketingOptOutCount,
      dataRequestsTotal,
      dataRequestsPending,
      activeLearnersCount: learnerSummary?.active_learners ?? 0,
      anonymizedLearnersCount: learnerSummary?.anonymized_learners ?? 0,
      actionItems: [
        {
          id: 'dpo-under18-guardian',
          tone: under18PendingGuardian > 0 ? 'warning' : 'success',
          title: 'Xác minh đồng ý phụ huynh (<18)',
          detail:
            under18PendingGuardian > 0
              ? `${under18PendingGuardian} hồ sơ <18 chưa có xác minh phụ huynh hợp lệ.`
              : 'Không có hồ sơ <18 tồn đọng chờ xác minh phụ huynh.',
          count: under18PendingGuardian,
          actionType: 'link',
          actionHref: '/leads',
          actionLabel: 'Rà soát hồ sơ <18',
        },
        {
          id: 'dpo-data-requests',
          tone: dataRequestsPending > 0 ? 'danger' : 'info',
          title: 'Yêu cầu quyền dữ liệu (Data Requests)',
          detail:
            dataRequestsPending > 0
              ? `${dataRequestsPending} yêu cầu xuất/xóa/ẩn danh dữ liệu đang chờ DPO xử lý.`
              : `Tổng ${dataRequestsTotal} yêu cầu quyền dữ liệu · 0 tồn đọng.`,
          count: dataRequestsPending,
          actionType: 'link',
          actionHref: '/students',
          actionLabel: 'Mở danh bạ học viên',
        },
        {
          id: 'dpo-opt-outs',
          tone: marketingOptOutCount > 0 ? 'warning' : 'info',
          title: 'Thu hồi Consent & Opt-out tiếp thị',
          detail: `${marketingOptOutCount} Lead đã bật chặn liên hệ tiếp thị · ${conversion?.careerMarketingConsentCount ?? 0}/${totalLeadsCount} Lead có đồng ý tư vấn hợp lệ.`,
          count: marketingOptOutCount,
          actionType: 'link',
          actionHref: '/leads',
          actionLabel: 'Kiểm tra trạng thái Consent',
        },
      ],
    };
  }

  const [
    learnerAnalytics,
    academicAnalytics,
    contentAnalytics,
    growthAnalytics,
    operationsAnalytics,
    engagementAnalytics,
    executiveLearningActive,
    executiveConsentPotential,
    topEngagingContent,
  ] = await Promise.all([
    canViewLearnersTab
      ? fetchLearnerAnalyticsData({
          executor: pool,
          range: filters.range,
          dataOrigin: filters.dataOrigin,
          cutoff,
          prevCutoff,
          now,
          uniqueExamStartersInPeriod: uniqueStarters,
          uniqueExamStartersComparison: uniqueStartersComparison,
          includeOtpRate: canViewLearnersTab,
        })
      : Promise.resolve(null),
    canViewTeacherWorkspace
      ? fetchAcademicAnalyticsData({
          executor: pool,
          range: filters.range,
          standard: filters.standard,
          skill: academicSkillFilter,
          examScope: academicScopeFilter,
          cutoff,
          prevCutoff,
          buildStandardFilterSql,
        })
      : Promise.resolve(null),
    canViewTeacherWorkspace
      ? fetchContentIntelligenceData({
          executor: pool,
          standard: filters.standard,
          dataOrigin: filters.dataOrigin,
          includeLeads: canViewLeads,
          cutoff,
          buildStandardFilterSql,
          draftPipeline,
        })
      : Promise.resolve(null),
    canViewLeads && conversion
      ? fetchGrowthAnalyticsData({
          executor: pool,
          range: filters.range,
          standard: filters.standard,
          dataOrigin: filters.dataOrigin,
          cutoff,
          prevCutoff,
          now,
          buildStandardFilterSql,
          conversion,
          newLeadsInPeriod: sharedNewLeadsInRange,
          newLeadsComparison: sharedNewLeadsComparison,
          eligibleLeadsComparison:
            eligibleLeadsComparison ??
            computePeriodComparison({
              current: conversion.eligibleForCrmCount,
              previous: null,
              range: filters.range,
              unit: 'count',
            }),
          leadTiers: sharedLeadTiers,
          lifecycleGroups: sharedLifecycleGroups,
        })
      : Promise.resolve(null),
    canViewOperationsAnalytics
      ? fetchSystemOperationsData({
          executor: pool,
          actorRole,
          range: filters.range,
          cutoff,
          prevCutoff,
          now,
          databaseLatencyMs: dbLatencyMs,
          r2Configured,
          piiKeyConfigured,
          studentWebConfiguredUrl,
          crmConfigured,
          runtimeStage: env.runtimeStage,
          isDemoMode: env.isDemoMode,
          isolatedDemoLeadsCount: demoContext?.isolatedDemoLeadsCount ?? null,
          outbox: crmOutbox ?? {
            pending: 0,
            processing: 0,
            delivered: 0,
            failed: 0,
            deadLetter: 0,
          },
          dataRequestsTotal: dpoRequestsSummaryRes.rows[0]?.total_requests ?? 0,
          dataRequestsPending: dpoRequestsSummaryRes.rows[0]?.pending_requests ?? 0,
        })
      : Promise.resolve(null),
    canViewTeacherWorkspace
      ? fetchLearningEngagementData({
          executor: pool,
          range: filters.range,
          standard: filters.standard,
          dataOrigin: filters.dataOrigin,
          cutoff,
          prevCutoff,
          now,
          buildStandardFilterSql,
        })
      : Promise.resolve(null),
    fetchExecutiveLearningActiveStats({
      executor: pool,
      dataOrigin: filters.dataOrigin,
      cutoff,
      prevCutoff,
    }),
    canViewLeads
      ? fetchExecutiveConsentAndPotential({
          executor: pool,
          standard: filters.standard,
          cutoff,
          prevCutoff,
        })
      : Promise.resolve<ExecutiveConsentAndPotentialStats | null>(null),
    fetchTopEngagingContent({
      executor: pool,
      standard: filters.standard,
      dataOrigin: filters.dataOrigin,
      cutoff,
      includeLeads: canViewLeads,
    }),
  ]);

  const uniqueVisitors = canViewLearnersTab ? (learnerAnalytics?.visitorsInPeriod ?? null) : null;
  const uniqueVisitorsComparison = canViewLearnersTab
    ? (learnerAnalytics?.visitorsComparison ?? null)
    : null;

  const currentActivityMap = new Map<string, RawExecutiveActivityDailyRow>();
  for (const row of executiveLearningActive.curDailyRows) {
    if (!row?.day_vn) continue;
    currentActivityMap.set(row.day_vn, {
      day_vn: row.day_vn,
      learning_active_users: Number(row.learning_active_users ?? 0),
      consent_net: 0,
    });
  }
  for (const row of executiveConsentPotential?.curConsentDailyRows ?? []) {
    if (!row?.day_vn) continue;
    const prev = currentActivityMap.get(row.day_vn);
    if (prev) {
      prev.consent_net = Number(row.consent_net ?? 0);
    } else {
      currentActivityMap.set(row.day_vn, {
        day_vn: row.day_vn,
        learning_active_users: 0,
        consent_net: Number(row.consent_net ?? 0),
      });
    }
  }

  const prevActivityMap = new Map<string, RawExecutiveActivityDailyRow>();
  for (const row of executiveLearningActive.prevDailyRows) {
    if (!row?.day_vn) continue;
    prevActivityMap.set(row.day_vn, {
      day_vn: row.day_vn,
      learning_active_users: Number(row.learning_active_users ?? 0),
      consent_net: 0,
    });
  }
  for (const row of executiveConsentPotential?.prevConsentDailyRows ?? []) {
    if (!row?.day_vn) continue;
    const prev = prevActivityMap.get(row.day_vn);
    if (prev) {
      prev.consent_net = Number(row.consent_net ?? 0);
    } else {
      prevActivityMap.set(row.day_vn, {
        day_vn: row.day_vn,
        learning_active_users: 0,
        consent_net: Number(row.consent_net ?? 0),
      });
    }
  }

  const learningActiveTrend = buildExecutiveActivityDailySeries({
    range: filters.range,
    currentRows: [...currentActivityMap.values()].sort((a, b) => a.day_vn.localeCompare(b.day_vn)),
    previousRows: [...prevActivityMap.values()].sort((a, b) => a.day_vn.localeCompare(b.day_vn)),
    now,
  });
  const hasPreviousLearningActiveTrendData =
    filters.range !== 'all' &&
    learningActiveTrend.some((p) => (p.previousLearningActiveUsers ?? 0) > 0);

  const learningActiveUsers = executiveLearningActive.learningActiveUsers;
  const learningActiveComparison = executiveLearningActive.viewAvailable
    ? computePeriodComparison({
        current: learningActiveUsers,
        previous: executiveLearningActive.prevLearningActiveUsers,
        range: filters.range,
        unit: 'count',
      })
    : null;

  const learnToLeadDenom = Math.max(
    learningActiveUsers ?? 0,
    conversion?.cohortUniqueStartedLearners ?? 0,
    conversion?.totalLeads ?? 0,
  );
  const learnToLeadRatePct =
    canViewLeads && conversion && learnToLeadDenom > 0
      ? toPctOrNull(conversion.totalLeads, learnToLeadDenom)
      : null;

  const consentGrantedInRange = canViewLeads
    ? (executiveConsentPotential?.consentGrantedInRange ?? 0)
    : 0;
  const consentRevokedInRange = canViewLeads
    ? (executiveConsentPotential?.consentRevokedInRange ?? 0)
    : 0;
  const netConsentAsset = consentGrantedInRange - consentRevokedInRange;
  const prevNetConsentAsset =
    canViewLeads &&
    executiveConsentPotential?.prevConsentGrantedInRange !== null &&
    executiveConsentPotential?.prevConsentGrantedInRange !== undefined &&
    executiveConsentPotential?.prevConsentRevokedInRange !== null &&
    executiveConsentPotential?.prevConsentRevokedInRange !== undefined
      ? executiveConsentPotential.prevConsentGrantedInRange -
        executiveConsentPotential.prevConsentRevokedInRange
      : null;

  const netConsentComparison = canViewLeads
    ? prevNetConsentAsset === 0 && netConsentAsset < 0
      ? {
          current: netConsentAsset,
          previous: 0,
          status: 'down' as const,
          deltaValue: netConsentAsset,
          deltaPct: null,
          displayLabel: `${netConsentAsset} vs kỳ trước`,
        }
      : computePeriodComparison({
          current: netConsentAsset,
          previous: prevNetConsentAsset,
          range: filters.range,
          unit: 'count',
        })
    : null;

  const eligiblePendingCount = conversion
    ? Math.max(0, conversion.eligibleForCrmCount - (conversion.crmConfirmedCount ?? 0))
    : 0;
  const highPotentialAusbildung18bCount = canViewLeads
    ? (executiveConsentPotential?.highPotentialAusbildung18bCount ?? 0)
    : 0;

  const buildBenchmark = (
    key: ExecutiveProposalBenchmark['key'],
    label: string,
    current: number | null,
    target: number,
  ): ExecutiveProposalBenchmark => {
    const pct = current !== null && target > 0 ? Math.min(100, Math.round((current / target) * 100)) : 0;
    const onTrack = current !== null && current >= target;
    return {
      key,
      label,
      current,
      target,
      pct,
      status: onTrack ? 'on_track' : 'needs_push',
      statusLabel: onTrack ? 'Đạt chuẩn' : 'Cần đẩy mạnh',
    };
  };

  const proposalBenchmarks: ExecutiveProposalBenchmark[] = [
    buildBenchmark('visits', 'Visits / 2.000', uniqueVisitors, 2000),
    buildBenchmark(
      'eligible_leads',
      'Lead đủ ĐK / 160',
      canViewLeads ? (conversion?.eligibleForCrmCount ?? 0) : null,
      160,
    ),
    buildBenchmark(
      'published_exams',
      'Đề xuất bản',
      publishedExamsCount,
      contentHealth.targetExamsProposal,
    ),
  ];

  // Executive Action Center:
  // - Business & compliance roles (`canViewLeads`): strictly money-making / compliance priorities (zero IT/metadata!)
  // - Academic `teacher` (!canViewLeads): strictly zero-PII academic workflow items
  const actionItems: ExecutiveActionItem[] = canViewLeads
    ? [
        {
          id: 'hot-leads-unprocessed',
          tone: hotUnprocessedLeads > 0 ? 'danger' : 'success',
          title: 'Hot Lead chưa xử lý',
          detail:
            hotUnprocessedLeads > 0
              ? `${hotUnprocessedLeads} Hot Lead cần ưu tiên liên hệ tư vấn và theo dõi đồng bộ CRM.`
              : 'Không có Hot Lead tồn đọng chưa xử lý.',
          count: hotUnprocessedLeads,
          actionType: 'link',
          actionHref: '/leads?tier=hot',
          actionLabel: 'Mở Hot Lead',
        },
        {
          id: 'under18-guardian-pending',
          tone: under18PendingGuardian > 0 ? 'warning' : 'success',
          title: 'Lead <18 chờ phụ huynh',
          detail:
            under18PendingGuardian > 0
              ? `${under18PendingGuardian} hồ sơ vị thành niên <18 tuổi đang chờ xác nhận phụ huynh hợp lệ.`
              : 'Không có hồ sơ <18 chờ xác nhận phụ huynh.',
          count: under18PendingGuardian,
          actionType: 'link',
          actionHref: '/leads?guardianStatus=pending',
          actionLabel: 'Duyệt hồ sơ <18',
        },
        {
          id: 'ausbildung-18b-potential',
          tone: highPotentialAusbildung18bCount > 0 ? 'info' : 'success',
          title: 'Học viên đạt ≥65% tiềm năng Ausbildung/§18b',
          detail:
            highPotentialAusbildung18bCount > 0
              ? `${highPotentialAusbildung18bCount} học viên đạt ngưỡng điểm ≥65% thuộc nhóm mục tiêu Du học nghề / §18b.`
              : 'Chưa có học viên đạt ngưỡng ≥65% nhóm Ausbildung/§18b trong kỳ lọc.',
          count: highPotentialAusbildung18bCount,
          actionType: 'link',
          actionHref: '/students?minScore=65&goalScope=ausbildung_18b',
          actionLabel: 'Xem học viên tiềm năng',
        },
      ]
    : [
        {
          id: 'submitted-missing-results',
          tone: 'danger',
          title: 'Bài thi thiếu kết quả',
          detail:
            openSubmittedMissingResultCount > 0
              ? `${openSubmittedMissingResultCount} lượt đã nộp chưa có bản ghi điểm để đối soát.`
              : 'Tất cả lượt nộp bài đều đã có bản ghi kết quả chấm.',
          count: openSubmittedMissingResultCount,
          actionType: 'drawer_missing_results',
          actionLabel: 'Mở danh sách đối soát',
        },
        {
          id: 'drafts-pending-approval',
          tone: 'warning',
          title: 'Đề thi chờ xử lý',
          detail:
            pendingDraftsCount > 0
              ? `${draftPipeline?.draft ?? 0} bản nháp · ${draftPipeline?.aiChecked ?? 0} chờ duyệt GV · ${draftPipeline?.approved ?? 0} chờ xuất bản${
                  contentHealth.stalePendingOver48h > 0
                    ? ` (${contentHealth.stalePendingOver48h} quá 48h)`
                    : ''
                }.`
              : 'Không có bản nháp đề thi tồn đọng.',
          count: pendingDraftsCount,
          actionType: 'link',
          actionHref: '/exams/reviews',
          actionLabel: 'Kiểm duyệt đề',
        },
        {
          id: 'audio-missing-metadata',
          tone: 'info',
          title: 'Audio cần bổ sung metadata',
          detail:
            contentHealth.audioMissingSizeCount > 0 || contentHealth.lessonsMissingAudioFkCount > 0
              ? `${contentHealth.audioMissingSizeCount} tệp audio thiếu dung lượng · ${contentHealth.lessonsMissingAudioFkCount} bài học âm thanh chưa gắn liên kết tài nguyên (trên tổng ${contentHealth.publishedLessons} bài xuất bản).`
              : 'Tất cả tài nguyên audio và bài học đã đầy đủ metadata.',
          count: contentHealth.audioMissingSizeCount,
          actionType: 'link',
          actionHref: '/media',
          actionLabel: 'Mở kho tài nguyên',
        },
      ];

  const executive: ExecutiveKpiBlock = {
    uniqueStarters,
    uniqueStartersComparison,
    uniqueVisitors,
    uniqueVisitorsComparison,
    learningActiveUsers,
    newLearningUsers: executiveLearningActive.newLearningUsers,
    returningLearningUsers: executiveLearningActive.returningLearningUsers,
    learningActiveComparison,
    learningActiveTrend,
    hasPreviousLearningActiveTrendData,
    totalLeadsComparison: canViewLeads ? sharedNewLeadsComparison : null,
    learnToLeadRatePct,
    hotUnprocessedLeads,
    eligiblePendingCount,
    highPotentialAusbildung18bCount,
    consentGrantedInRange,
    consentRevokedInRange,
    netConsentAsset,
    netConsentComparison,
    proposalBenchmarks,
    topEngagingContent,
    attemptsComparison: computePeriodComparison({
      current: totalAttempts,
      previous: prevAttempts,
      range: filters.range,
      unit: 'count',
    }),
    submittedComparison: computePeriodComparison({
      current: completedAttempts,
      previous: prevSubmitted,
      range: filters.range,
      unit: 'count',
    }),
    completionRateComparison: computePeriodComparison({
      current: completionRatePct,
      previous: prevCompletionRatePct,
      range: filters.range,
      unit: 'pct',
    }),
    gradedComparison: computePeriodComparison({
      current: gradedCount,
      previous: prevGraded,
      range: filters.range,
      unit: 'count',
    }),
    eligibleLeadsComparison,
    publishedExamsCount,
    submittedMissingResultCountInRange,
    openSubmittedMissingResultCount,
    missingResultAttempts,
    learningTrend,
    hasPreviousTrendData,
    trendGranularityNote:
      filters.range === 'all'
        ? 'Theo ngày thực tế phát sinh (GMT+7 · Asia/Ho_Chi_Minh)'
        : 'Theo ngày trong khung lọc (GMT+7 · Asia/Ho_Chi_Minh)',
    contentHealth,
    actionItems,
    cplAndPipeline:
      canViewLeads && growthAnalytics?.attributionAndCost?.cplSummary
        ? {
            totalCostVnd: growthAnalytics.attributionAndCost.cplSummary.totalCostVnd,
            mediaAdsCostVnd: growthAnalytics.attributionAndCost.cplSummary.mediaAdsCostVnd,
            blendedCostVnd:
              growthAnalytics.attributionAndCost.cplSummary.mediaAdsCostVnd +
              growthAnalytics.attributionAndCost.cplSummary.contentSeoCostVnd,
            mediaCplVnd: growthAnalytics.attributionAndCost.cplSummary.mediaCplVnd,
            mediaCpqlVnd: growthAnalytics.attributionAndCost.cplSummary.mediaCpqlVnd,
            blendedCplVnd: growthAnalytics.attributionAndCost.cplSummary.blendedCplVnd,
            fullyLoadedCplVnd: growthAnalytics.attributionAndCost.cplSummary.fullyLoadedCplVnd,
            estimatedPipelineVnd: growthAnalytics.estimatedPipeline?.totalEstimatedPipelineVnd ?? null,
            organicLeadsCount: growthAnalytics.attributionAndCost.cplSummary.organicLeadsCount,
            paidLeadsCount: growthAnalytics.attributionAndCost.cplSummary.paidLeadsCount,
          }
        : null,
    pqlOverview:
      canViewLeads && learnerAnalytics?.pqlSummary
        ? {
            hotPqlCount: learnerAnalytics.pqlSummary.hotPqlCount,
            avgRichnessPercent: learnerAnalytics.profileRichness?.avgRichnessPercent ?? null,
            full4LayerRatePct: learnerAnalytics.profileRichness?.full4LayerRatePct ?? null,
            segments: learnerAnalytics.pqlSummary.segments
              .filter((s) => s.key !== 'general_nurture')
              .map((s) => ({
                key: s.key,
                label: s.label,
                count: s.count,
                hotCount: s.hotCount,
              })),
          }
        : null,
    dataReadiness: DATA_READINESS_BREAKDOWN,
  };

  return {
    filters,
    academic: {
      totalAttempts,
      completedAttempts,
      completionRatePct,
      gradedCount,
      averageScorePct,
      passRatePct,
      fullTest,
      skillOnly,
      distribution,
      availableStandards,
      topWrongQuestions,
      hasSmallSampleWrongQuestions,
    },
    conversion,
    operations: {
      database: { status: 'connected', latencyMs: dbLatencyMs },
      r2Storage: { status: r2Configured ? 'configured' : 'not_configured' },
      studentWeb: {
        status: studentWebConfiguredUrl ? 'configured' : 'unknown',
        url: studentWebConfiguredUrl,
        note: studentWebConfiguredUrl
          ? 'Đã cấu hình đường dẫn miền tự học (kiểm tra runtime ở Phase 2+)'
          : 'Chưa khai báo địa chỉ Website học viên',
      },
      oneCenterCrm: {
        status: crmConfigured ? 'configured' : 'not_configured',
        note: crmConfigured ? 'Đã cấu hình kết nối One Center CRM' : CRM_NOT_CONFIGURED_REASON,
      },
      draftPipeline,
      crmOutbox,
      runtime: {
        stage: env.runtimeStage,
        isDemoMode: env.isDemoMode,
        piiKeyConfigured,
        asOf: nowIso,
      },
    },
    executive,
    teacherWorkspace,
    advisorWorkspace,
    dpoWorkspace,
    learnerAnalytics,
    engagementAnalytics,
    academicAnalytics,
    contentAnalytics,
    growthAnalytics,
    operationsAnalytics,
    alerts,
    demoContext,
    generatedAt: nowIso,
  };
}
