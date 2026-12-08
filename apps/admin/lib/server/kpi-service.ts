import 'server-only';
import { hasAnyPermission, hasPermission, type AdminPermission } from '../permissions';
import type { AnyAdminRole } from '../roles';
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

export type DashboardDateRange = '7d' | '30d' | 'all';
export type DashboardExamStandard = string;

export interface DashboardFilters {
  range: DashboardDateRange;
  standard: DashboardExamStandard;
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
  // Unique cohort base & 6 separated Q01/Q02 compliance & CRM metrics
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
  // Backward-compatible summary aliases cleanly scoped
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
  };
  r2Storage: {
    status: 'configured' | 'not_configured';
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
}): DashboardFilters {
  const range: DashboardDateRange =
    raw?.range === '7d' || raw?.range === '30d' || raw?.range === 'all' ? raw.range : 'all';
  const rawStandard = raw?.standard?.trim().toLowerCase() ?? 'all';
  let standard = 'all';
  if (rawStandard && rawStandard !== 'all' && /^[a-z0-9_-]{1,32}$/.test(rawStandard)) {
    standard = rawStandard === 'oesd' ? 'osd' : rawStandard;
  }
  return { range, standard };
}

function resolveRangeCutoff(range: DashboardDateRange): Date | null {
  if (range === '7d') return new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
  if (range === '30d') return new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
  return null;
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

export async function getDashboardKpiData(options?: {
  range?: string | null;
  standard?: string | null;
  actorRole?: AnyAdminRole;
  executor?: AdminQueryExecutor;
}): Promise<DashboardKpiData> {
  const pool = options?.executor ?? getAdminPool();
  const env = getAdminEnv();
  const filters = normalizeDashboardFilters({
    range: options?.range,
    standard: options?.standard,
  });
  const actorRole: AnyAdminRole = options?.actorRole ?? 'admin';
  const cutoff = resolveRangeCutoff(filters.range);
  const crmConfigured = isRealOneCenterCrmConfigured();

  const canViewLeads = hasPermission(actorRole, 'leads:read');
  const canViewAcademicOps = hasAnyPermission(actorRole, [
    'exams:read',
    'exams:approve',
    'exams:publish',
    'system:read',
  ]);
  const canViewCrmOps = hasAnyPermission(actorRole, ['leads:read', 'leads:sync_crm', 'system:read']);

  const standardFilterSql = buildStandardFilterSql(2, 'es', 'e');
  const activeEducationConsentSql = buildActiveEducationConsentSql('lr');
  const activeCareerConsentSql = buildActiveCareerConsentSql('ld', 'lr');
  const verifiedAdultOrGuardianSql = buildGuardianVerifiedOrAdultSql('lr', 'g');
  const isCrmEligibleSql = buildCrmEligibleSql('ld', 'lr', 'g');
  const confirmedRealCrmSql = buildConfirmedRealCrmDeliverySql('ld', 'lr', 'cl');

  const [
    attemptStatsRes,
    dynamicDistRes,
    standardsRes,
    wrongQuestionsRes,
    cohortFunnelRes,
    leadComplianceRes,
    draftStatsRes,
    outboxStatsRes,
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
         AND ${standardFilterSql}`,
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
       WHERE ${standardFilterSql}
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
         AND ${standardFilterSql}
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
               AND ${standardFilterSql}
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
               OR (es.id IS NOT NULL AND ${standardFilterSql})
             )`,
          [cutoff, filters.standard, crmConfigured],
        )
      : Promise.resolve({ rows: [] }),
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
  ]);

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

  // Headline average & pass rate strictly represent Full Tests (never diluted by single-skill practice attempts).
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

  // M01.04 Actionable Alerts — strictly filtered by RBAC permissions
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

  const nowIso = new Date().toISOString();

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
      database: { status: 'connected' },
      r2Storage: { status: r2Configured ? 'configured' : 'not_configured' },
      draftPipeline,
      crmOutbox,
      runtime: {
        stage: env.runtimeStage,
        isDemoMode: env.isDemoMode,
        piiKeyConfigured,
        asOf: nowIso,
      },
    },
    alerts,
    demoContext,
    generatedAt: nowIso,
  };
}
