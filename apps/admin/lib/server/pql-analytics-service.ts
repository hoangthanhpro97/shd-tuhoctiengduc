import 'server-only';
import type { DashboardDataOriginFilter } from '../dashboard-analytics';
import {
  PIPELINE_DISCLAIMER_LABEL,
  PIPELINE_PRODUCT_ASSUMPTIONS,
} from '../marketing-cost-contract';
import {
  evaluatePqlCandidate,
  PQL_SEGMENT_METADATA,
  type PqlEvaluationResult,
  type PqlSegmentKey,
} from '../pql-scoring';
import type { AdminQueryExecutor } from './lead-reconciliation';

export interface ProfileRichnessLayerItem {
  key: 'demographics' | 'ability' | 'goal' | 'behavior';
  label: string;
  count: number;
  pct: number | null;
}

export interface ProfileRichnessSummary {
  totalProfiles: number;
  avgRichnessPercent: number | null;
  full4LayerCount: number;
  full4LayerRatePct: number | null;
  layers: ProfileRichnessLayerItem[];
}

export interface PqlSegmentSummaryItem {
  key: PqlSegmentKey;
  label: string;
  recommendedProgram: string;
  description: string;
  count: number;
  hotCount: number;
  pct: number | null;
  estimatedValueVnd: number | null;
  drilldownStudentsHref: string;
  drilldownLeadsHref: string;
}

export interface PqlHotSampleRow {
  learnerId: string;
  leadId: string | null;
  studentCode: string;
  segment: PqlSegmentKey;
  segmentLabel: string;
  recommendedProgram: string;
  pqlScore: number;
  richnessPercent: number;
  latestLevelCode: string | null;
  latestScorePercent: number | null;
  reasons: string[];
}

export interface EstimatedPipelineBucketItem {
  key: keyof typeof PIPELINE_PRODUCT_ASSUMPTIONS;
  label: string;
  leadCount: number;
  hotPqlCount: number;
  unitTicketVnd: number;
  conversionAssumptionPct: number;
  estimatedPipelineVnd: number;
}

export interface EstimatedPipelineSummary {
  disclaimerLabel: string;
  totalEstimatedPipelineVnd: number;
  totalHotPqlValueVnd: number;
  buckets: EstimatedPipelineBucketItem[];
}

export interface PqlAndRichnessAnalyticsBundle {
  profileRichness: ProfileRichnessSummary;
  pqlSummary: {
    totalEvaluated: number;
    hotPqlCount: number;
    warmPqlCount: number;
    nurtureCount: number;
    segments: PqlSegmentSummaryItem[];
    topHotPqlSamples: PqlHotSampleRow[];
  };
  estimatedPipeline: EstimatedPipelineSummary | null;
}

function pctOrNull(num: number, den: number): number | null {
  if (den <= 0) return null;
  return Math.round((num / den) * 100);
}

function isMissing0047Error(err: unknown): boolean {
  const code = (err as { code?: string })?.code;
  return code === '42P01' || code === '42703';
}

export async function fetchPqlAndRichnessAnalytics(input: {
  executor: AdminQueryExecutor;
  dataOrigin: DashboardDataOriginFilter;
  cutoff: Date | null;
  includeLeadsAndPipeline: boolean;
}): Promise<PqlAndRichnessAnalyticsBundle> {
  const { executor, dataOrigin, cutoff, includeLeadsAndPipeline } = input;
  const learnerView = 'v_staff_learners';

  // Truy vấn qua Security Barrier View v_masked_learners / v_staff_learners — ZERO truy cập bảng PII gốc
  const rows = await executor
    .query<{
      learner_id: string;
      lead_id: string | null;
      age_group: string;
      is_under_18: boolean;
      has_verified_phone: boolean;
      lifecycle_group: string | null;
      lead_temperature: string | null;
      learning_goal_code: string | null;
      exam_timeline: string | null;
      expected_graduation_year: number | null;
      has_relatives_in_germany: boolean | null;
      guardian_status: string | null;
      marketing_opt_in: boolean;
      total_attempts_count: number;
      completed_attempts_count: number;
      dropoff_attempts_count: number;
      recent_7d_attempts_count: number;
      learning_events_count: number;
      latest_level_code: string | null;
      latest_score_pct: string | null;
      lesen_score_pct: string | null;
      hoeren_score_pct: string | null;
      days_since_last_active: number | null;
    }>(
      `WITH attempt_rollup AS (
         SELECT
           ea.learner_id,
           COUNT(*)::int AS total_attempts,
           COUNT(*) FILTER (WHERE ea.status IN ('submitted', 'graded'))::int AS completed_attempts,
           COUNT(*) FILTER (WHERE ea.status = 'in_progress' AND ea.started_at < clock_timestamp() - interval '24 hours')::int AS dropoff_attempts,
           COUNT(*) FILTER (WHERE ea.started_at >= clock_timestamp() - interval '7 days')::int AS recent_7d_attempts,
           GREATEST(0, EXTRACT(DAY FROM (clock_timestamp() - MAX(ea.started_at)))::int) AS days_since_last_active,
           MAX(v.data_origin) AS visitor_data_origin
         FROM exam_attempts ea
         LEFT JOIN v_staff_visitor_analytics v ON v.visitor_id = ea.visitor_id
         WHERE ea.learner_id IS NOT NULL
         GROUP BY ea.learner_id
       ),
       latest_scored AS (
         SELECT DISTINCT ON (ea.learner_id)
           ea.learner_id,
           ea.id AS attempt_id,
           lv.code AS level_code,
           r.percentage::text AS score_pct
         FROM exam_attempts ea
         JOIN results r ON r.attempt_id = ea.id
         JOIN exam_versions ev ON ev.id = ea.version_id
         JOIN exams e ON e.id = ev.exam_id
         JOIN levels lv ON lv.id = e.level_id
         WHERE ea.learner_id IS NOT NULL
         ORDER BY ea.learner_id, COALESCE(r.graded_at, ea.submitted_at, ea.started_at) DESC
       ),
       skill_rollup AS (
         SELECT
           ea.learner_id,
           MAX(CASE WHEN lower(sk.code) = 'lesen' AND rss.max_score > 0 THEN ROUND((rss.score::numeric / rss.max_score) * 100, 1) END)::text AS lesen_pct,
           MAX(CASE WHEN lower(sk.code) = 'hoeren' AND rss.max_score > 0 THEN ROUND((rss.score::numeric / rss.max_score) * 100, 1) END)::text AS hoeren_pct
         FROM exam_attempts ea
         JOIN results r ON r.attempt_id = ea.id
         JOIN result_section_scores rss ON rss.result_id = r.id
         JOIN sections sec ON sec.id = rss.section_id
         JOIN skills sk ON sk.id = sec.skill_id
         WHERE ea.learner_id IS NOT NULL
         GROUP BY ea.learner_id
       ),
       event_counts AS (
         SELECT
           ea.learner_id,
           COUNT(DISTINCT le.id)::int AS events_cnt
         FROM v_staff_learning_event_analytics le
         JOIN exam_attempts ea ON (ea.id = le.attempt_id OR ea.visitor_id = le.visitor_id)
         WHERE ea.learner_id IS NOT NULL
           AND le.data_origin = $1
         GROUP BY ea.learner_id
       )
       SELECT
         lr.id AS learner_id,
         ${includeLeadsAndPipeline ? 'ld.id AS lead_id,' : 'NULL::uuid AS lead_id,'}
         lr.age_group,
         lr.is_under_18,
         (lr.phone_verified_at IS NOT NULL) AS has_verified_phone,
         ${includeLeadsAndPipeline ? 'ld.lifecycle_group,' : 'NULL::varchar AS lifecycle_group,'}
         ${includeLeadsAndPipeline ? 'ld.lead_temperature,' : 'NULL::varchar AS lead_temperature,'}
         COALESCE(${includeLeadsAndPipeline ? 'lg.code, ' : ''}lr.learning_goal_code) AS learning_goal_code,
         ${includeLeadsAndPipeline ? 'ld.exam_timeline' : 'NULL::varchar'} AS exam_timeline,
         ${includeLeadsAndPipeline ? 'ld.expected_graduation_year,' : 'NULL::int AS expected_graduation_year,'}
         ${includeLeadsAndPipeline ? 'ld.has_relatives_in_germany,' : 'NULL::boolean AS has_relatives_in_germany,'}
         ${includeLeadsAndPipeline ? 'gd.verification_status AS guardian_status,' : 'NULL::varchar AS guardian_status,'}
         ${includeLeadsAndPipeline ? '(ld.marketing_opt_out_at IS NULL) AS marketing_opt_in,' : 'false AS marketing_opt_in,'}
         COALESCE(ar.total_attempts, 0)::int AS total_attempts_count,
         COALESCE(ar.completed_attempts, 0)::int AS completed_attempts_count,
         COALESCE(ar.dropoff_attempts, 0)::int AS dropoff_attempts_count,
         COALESCE(ar.recent_7d_attempts, 0)::int AS recent_7d_attempts_count,
         COALESCE(ec.events_cnt, 0)::int AS learning_events_count,
         ls.level_code AS latest_level_code,
         ls.score_pct AS latest_score_pct,
         sr.lesen_pct AS lesen_score_pct,
         sr.hoeren_pct AS hoeren_score_pct,
         ar.days_since_last_active
       FROM ${learnerView} lr
       ${
         includeLeadsAndPipeline
           ? `LEFT JOIN leads ld ON ld.learner_id = lr.id
              LEFT JOIN v_masked_guardians gd ON gd.learner_id = lr.id
              LEFT JOIN learning_goals lg ON lg.id = ld.learning_goal_id`
           : ''
       }
       LEFT JOIN attempt_rollup ar ON ar.learner_id = lr.id
       LEFT JOIN latest_scored ls ON ls.learner_id = lr.id
       LEFT JOIN skill_rollup sr ON sr.learner_id = lr.id
       LEFT JOIN event_counts ec ON ec.learner_id = lr.id
       WHERE lr.anonymized_at IS NULL
         AND COALESCE(${includeLeadsAndPipeline ? 'ld.data_origin, ' : ''}ar.visitor_data_origin, 'legacy_unclassified') = $1
         AND ($2::timestamptz IS NULL OR lr.created_at >= $2)`,
      [dataOrigin, cutoff],
    )
    .then((res) => res.rows)
    .catch((err) => {
      if (isMissing0047Error(err)) return [];
      throw err;
    });

  const evaluated: Array<{
    evalResult: PqlEvaluationResult;
    leadId: string | null;
    latestLevelCode: string | null;
    latestScorePercent: number | null;
  }> = [];

  for (const r of rows) {
    if (!r?.learner_id || typeof r.learner_id !== 'string') continue;
    const latestScore = r.latest_score_pct != null ? Number(r.latest_score_pct) : null;
    const res = evaluatePqlCandidate({
      learnerId: r.learner_id,
      ageGroup: r.age_group,
      isUnder18: r.is_under_18,
      hasVerifiedPhone: r.has_verified_phone,
      lifecycleGroup: r.lifecycle_group,
      leadTemperature: r.lead_temperature,
      learningGoalCode: r.learning_goal_code,
      examTimeline: r.exam_timeline,
      expectedGraduationYear: r.expected_graduation_year,
      hasRelativesInGermany: r.has_relatives_in_germany,
      guardianStatus: r.guardian_status,
      marketingOptIn: r.marketing_opt_in,
      totalAttemptsCount: Number(r.total_attempts_count ?? 0),
      completedAttemptsCount: Number(r.completed_attempts_count ?? 0),
      dropoffAttemptsCount: Number(r.dropoff_attempts_count ?? 0),
      recent7dAttemptsCount: Number(r.recent_7d_attempts_count ?? 0),
      learningEventsCount: Number(r.learning_events_count ?? 0),
      latestLevelCode: r.latest_level_code,
      latestScorePercent: latestScore,
      lesenScorePercent: r.lesen_score_pct != null ? Number(r.lesen_score_pct) : null,
      hoerenScorePercent: r.hoeren_score_pct != null ? Number(r.hoeren_score_pct) : null,
      daysSinceLastActive: r.days_since_last_active,
    });
    evaluated.push({
      evalResult: res,
      leadId: r.lead_id,
      latestLevelCode: r.latest_level_code,
      latestScorePercent: latestScore,
    });
  }

  const totalProfiles = evaluated.length;
  let demographicsCount = 0;
  let abilityCount = 0;
  let goalCount = 0;
  let behaviorCount = 0;
  let full4LayerCount = 0;
  let totalRichnessSum = 0;

  let hotPqlCount = 0;
  let warmPqlCount = 0;
  let nurtureCount = 0;

  const segmentAgg = new Map<
    PqlSegmentKey,
    { count: number; hotCount: number; estValueVnd: number }
  >([
    ['skill_gap_intensive', { count: 0, hotCount: 0, estValueVnd: 0 }],
    ['urgent_sprint_prep', { count: 0, hotCount: 0, estValueVnd: 0 }],
    ['b1_ready_ausbildung_18b', { count: 0, hotCount: 0, estValueVnd: 0 }],
    ['dropoff_teacher_guided', { count: 0, hotCount: 0, estValueVnd: 0 }],
    ['general_nurture', { count: 0, hotCount: 0, estValueVnd: 0 }],
  ]);

  const bucketAgg = new Map<
    keyof typeof PIPELINE_PRODUCT_ASSUMPTIONS,
    { leadCount: number; hotPqlCount: number; estVnd: number }
  >([
    ['vang_lai', { leadCount: 0, hotPqlCount: 0, estVnd: 0 }],
    ['online_a1_a2', { leadCount: 0, hotPqlCount: 0, estVnd: 0 }],
    ['ausbildung', { leadCount: 0, hotPqlCount: 0, estVnd: 0 }],
    ['section_18b', { leadCount: 0, hotPqlCount: 0, estVnd: 0 }],
  ]);

  for (const item of evaluated) {
    const e = item.evalResult;
    if (e.richness.demographics) demographicsCount += 1;
    if (e.richness.ability) abilityCount += 1;
    if (e.richness.goal) goalCount += 1;
    if (e.richness.behavior) behaviorCount += 1;
    if (e.richness.filledLayers === 4) full4LayerCount += 1;
    totalRichnessSum += e.richness.richnessPercent;

    if (e.pqlTier === 'hot') hotPqlCount += 1;
    else if (e.pqlTier === 'warm') warmPqlCount += 1;
    else nurtureCount += 1;

    const seg = segmentAgg.get(e.segment)!;
    seg.count += 1;
    if (e.isHotPql) seg.hotCount += 1;
    seg.estValueVnd += e.estimatedValueVnd;

    if (includeLeadsAndPipeline && item.leadId) {
      const b = bucketAgg.get(e.productBucket)!;
      b.leadCount += 1;
      if (e.isHotPql) b.hotPqlCount += 1;
      b.estVnd += e.estimatedValueVnd;
    }
  }

  const profileRichness: ProfileRichnessSummary = {
    totalProfiles,
    avgRichnessPercent: totalProfiles > 0 ? Math.round(totalRichnessSum / totalProfiles) : null,
    full4LayerCount,
    full4LayerRatePct: pctOrNull(full4LayerCount, totalProfiles),
    layers: [
      { key: 'demographics', label: 'Nhân khẩu học', count: demographicsCount, pct: pctOrNull(demographicsCount, totalProfiles) },
      { key: 'ability', label: 'Năng lực điểm thi', count: abilityCount, pct: pctOrNull(abilityCount, totalProfiles) },
      { key: 'goal', label: 'Mục tiêu lộ trình', count: goalCount, pct: pctOrNull(goalCount, totalProfiles) },
      { key: 'behavior', label: 'Hành vi học tập', count: behaviorCount, pct: pctOrNull(behaviorCount, totalProfiles) },
    ],
  };

  const segments: PqlSegmentSummaryItem[] = (
    [
      'b1_ready_ausbildung_18b',
      'skill_gap_intensive',
      'urgent_sprint_prep',
      'dropoff_teacher_guided',
      'general_nurture',
    ] as const
  ).map((segKey) => {
    const meta = PQL_SEGMENT_METADATA[segKey];
    const stat = segmentAgg.get(segKey)!;
    return {
      key: segKey,
      label: meta.label,
      recommendedProgram: meta.recommendedProgram,
      description: meta.description,
      count: stat.count,
      hotCount: stat.hotCount,
      pct: pctOrNull(stat.count, totalProfiles),
      estimatedValueVnd: includeLeadsAndPipeline ? stat.estValueVnd : null,
      drilldownStudentsHref: `/students?pqlSegment=${segKey}`,
      drilldownLeadsHref: `/leads?pqlSegment=${segKey}`,
    };
  });

  const topHotPqlSamples: PqlHotSampleRow[] = includeLeadsAndPipeline
    ? evaluated
        .filter((x) => x.evalResult.isHotPql || x.evalResult.pqlScore >= 60)
        .sort((a, b) => b.evalResult.pqlScore - a.evalResult.pqlScore)
        .slice(0, 8)
        .map((x) => ({
          learnerId: x.evalResult.learnerId,
          leadId: x.leadId,
          studentCode: `HV-${x.evalResult.learnerId.replace(/-/g, '').slice(0, 8).toUpperCase()}`,
          segment: x.evalResult.segment,
          segmentLabel: x.evalResult.segmentLabel,
          recommendedProgram: x.evalResult.recommendedProgram,
          pqlScore: x.evalResult.pqlScore,
          richnessPercent: x.evalResult.richness.richnessPercent,
          latestLevelCode: x.latestLevelCode,
          latestScorePercent: x.latestScorePercent,
          reasons: x.evalResult.reasons,
        }))
    : [];

  let estimatedPipeline: EstimatedPipelineSummary | null = null;
  if (includeLeadsAndPipeline) {
    const buckets: EstimatedPipelineBucketItem[] = (
      ['ausbildung', 'section_18b', 'online_a1_a2', 'vang_lai'] as const
    ).map((key) => {
      const def = PIPELINE_PRODUCT_ASSUMPTIONS[key];
      const agg = bucketAgg.get(key)!;
      return {
        key,
        label: def.label,
        leadCount: agg.leadCount,
        hotPqlCount: agg.hotPqlCount,
        unitTicketVnd: def.unitTicketVnd,
        conversionAssumptionPct: Math.round(def.conversionRate * 100),
        estimatedPipelineVnd: agg.estVnd,
      };
    });
    const totalEstimatedPipelineVnd = buckets.reduce((s, b) => s + b.estimatedPipelineVnd, 0);
    const totalHotPqlValueVnd = evaluated
      .filter((x) => x.evalResult.isHotPql && x.leadId)
      .reduce((s, x) => s + x.evalResult.estimatedValueVnd, 0);

    estimatedPipeline = {
      disclaimerLabel: PIPELINE_DISCLAIMER_LABEL,
      totalEstimatedPipelineVnd,
      totalHotPqlValueVnd,
      buckets,
    };
  }

  return {
    profileRichness,
    pqlSummary: {
      totalEvaluated: totalProfiles,
      hotPqlCount,
      warmPqlCount,
      nurtureCount,
      segments,
      topHotPqlSamples,
    },
    estimatedPipeline,
  };
}
