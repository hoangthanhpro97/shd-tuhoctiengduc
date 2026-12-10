import 'server-only';
import {
  buildAcademicScoreTrendPoints,
  buildLearnerDailyTrendSeries,
  computePeriodComparison,
  SCORE_HISTOGRAM_BUCKET_SPECS,
  type AcademicScoreTrendPoint,
  type DashboardAcademicScopeFilter,
  type DashboardAcademicSkillFilter,
  type DashboardDateRange,
  type DashboardExamStandard,
  type LearnerTrendPoint,
  type PeriodComparisonDelta,
  type RawAcademicDailyRow,
  type RawLearnerDailyRow,
  type ScoreHistogramBucketValue,
} from '../dashboard-analytics';
import type { AdminQueryExecutor } from './lead-reconciliation';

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
  pendingPhase3Metrics: PendingPhase3Metric[];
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

function toPctOrNull(numerator: number, denominator: number): number | null {
  if (denominator <= 0) return null;
  return Math.min(100, Math.round((numerator / denominator) * 100));
}

function isMissingRelationError(err: unknown): boolean {
  return (
    typeof err === 'object' &&
    err !== null &&
    'code' in err &&
    (err as { code?: string }).code === '42P01'
  );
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
    const [vSumRes, vCurDailyRes, vPrevDailyRes] = await Promise.all([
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
         FROM v_staff_visitor_analytics`,
        [cutoff, prevCutoff],
      ),
      executor.query<{ day_vn: string; visitors: number }>(
        `SELECT
           to_char(first_seen_day_vn, 'YYYY-MM-DD') AS day_vn,
           COUNT(*)::int AS visitors
         FROM v_staff_visitor_analytics
         WHERE ($1::timestamptz IS NULL OR first_seen_at >= $1)
         GROUP BY 1
         ORDER BY 1 ASC`,
        [cutoff],
      ),
      cutoff && prevCutoff
        ? executor.query<{ day_vn: string; visitors: number }>(
            `SELECT
               to_char(first_seen_day_vn, 'YYYY-MM-DD') AS day_vn,
               COUNT(*)::int AS visitors
             FROM v_staff_visitor_analytics
             WHERE first_seen_at >= $1
               AND first_seen_at < $2
             GROUP BY 1
             ORDER BY 1 ASC`,
            [prevCutoff, cutoff],
          )
        : Promise.resolve({ rows: [] as Array<{ day_vn: string; visitors: number }> }),
    ]);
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
    pendingPhase3Metrics: [
      {
        key: 'retention_cohort',
        label: 'Tỷ lệ quay lại Cohort (D1 / D7 / D30)',
        valueLabel: 'N/A',
        note: 'Chờ Phase 3 · Event Tracking',
        formulaTooltip:
          'Công thức chuẩn Cohort: % visitor khởi đầu ở ngày D0 quay lại phát sinh sự kiện học tập vào đúng ngày D0+1, D0+7 hoặc D0+30.',
      },
      {
        key: 'weekly_frequency',
        label: 'Tần suất học mỗi tuần (Sessions / WAU)',
        valueLabel: 'N/A',
        note: 'Chờ Phase 3 · Event Tracking',
        formulaTooltip:
          'Số phiên học trung bình trên mỗi học viên hoạt động 7 ngày (bao gồm luyện Nghe, Đọc, Diktat, Shadowing, Viết, Nói).',
      },
      {
        key: 'platform_activation',
        label: 'Tỷ lệ kích hoạt toàn nền tảng (7 chế độ học)',
        valueLabel: 'N/A',
        note: 'Chờ Phase 3 · Event Tracking',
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
