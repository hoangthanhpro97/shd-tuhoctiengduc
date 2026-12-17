import 'server-only';
import type { DashboardDataOriginFilter, DashboardExamStandard } from '../dashboard-analytics';
import type { AdminQueryExecutor } from './lead-reconciliation';

export type ContentFormatKey = 'online_test' | 'diktat' | 'model_answer';

export interface ContentFormatKpiItem {
  key: ContentFormatKey;
  label: string;
  catalogCount: number;
  interactionsCount: number;
  completionsCount: number;
  completionRatePct: number | null;
  leadsCount: number | null;
  eligibleLeadsCount: number | null;
  leadConversionPct: number | null;
}

export interface ContentToLeadLeaderboardRow {
  slug: string;
  title: string;
  format: ContentFormatKey;
  formatLabel: string;
  levelCode: string | null;
  interactionsCount: number;
  completionsCount: number;
  completionRatePct: number | null;
  leadsCount: number | null;
  eligibleLeadsCount: number | null;
  hotPqlCount: number | null;
  leadConversionPct: number | null;
}

export interface ContentFormatAndLeadBundle {
  includeLeadAttribution: boolean;
  formatBreakdown: ContentFormatKpiItem[];
  contentToLeadLeaderboard: ContentToLeadLeaderboardRow[];
}

const FORMAT_LABELS: Record<ContentFormatKey, string> = {
  online_test: 'Thi Online',
  diktat: 'Diktat (Chép chính tả)',
  model_answer: 'Bài mẫu (Viết / Nói / Tự học)',
};

function pctOrNull(num: number, den: number): number | null {
  if (den <= 0) return null;
  return Math.min(100, Math.round((num / den) * 100));
}

function classifyLessonFormat(lessonType: string | null | undefined): ContentFormatKey {
  if (lessonType === 'diktat') return 'diktat';
  return 'model_answer';
}

function isMissingAnalyticsSchemaError(err: unknown): boolean {
  const code = (err as { code?: string })?.code;
  return code === '42P01' || code === '42703';
}

export async function fetchContentFormatAndLeadAnalytics(input: {
  executor: AdminQueryExecutor;
  standard: DashboardExamStandard;
  dataOrigin: DashboardDataOriginFilter;
  cutoff: Date | null;
  includeLeads: boolean;
  buildStandardFilterSql: (paramIndex: number, standardAlias?: string, examAlias?: string) => string;
}): Promise<ContentFormatAndLeadBundle> {
  const { executor, standard, dataOrigin, cutoff, includeLeads, buildStandardFilterSql } = input;
  const standardFilter1 = buildStandardFilterSql(1, 'es', 'e');
  const standardFilter2 = buildStandardFilterSql(2, 'es', 'e');

  const [examStatsRes, lessonCatalogRes, lessonEventStatsRes, triggerLeadStatsRes] = await Promise.all([
    executor
      .query<{
        slug: string;
        title: string;
        level_code: string | null;
        interactions_cnt: number;
        completions_cnt: number;
      }>(
        `SELECT
           e.slug,
           e.title,
           lv.code AS level_code,
           COUNT(DISTINCT ea.id)::int AS interactions_cnt,
           COUNT(DISTINCT ea.id) FILTER (WHERE ea.status IN ('submitted', 'graded'))::int AS completions_cnt
         FROM exams e
         JOIN exam_standards es ON es.id = e.standard_id
         JOIN levels lv ON lv.id = e.level_id
         JOIN exam_versions ev ON ev.exam_id = e.id AND ev.status = 'published'
         LEFT JOIN exam_attempts ea
           ON ea.version_id = ev.id
           AND ($2::timestamptz IS NULL OR ea.started_at >= $2)
         WHERE e.is_active = true
           AND ${standardFilter1}
         GROUP BY e.id, e.slug, e.title, lv.code`,
        [standard, cutoff],
      )
      .catch(() => ({ rows: [] })),
    executor
      .query<{
        slug: string;
        title: string;
        lesson_type: string;
        level_code: string | null;
      }>(
        `SELECT
           slug,
           title,
           lesson_type,
           level_code
         FROM learning_lessons
         WHERE status = 'published'`,
      )
      .catch(() => ({ rows: [] })),
    executor
      .query<{
        slug: string;
        lesson_type: string | null;
        module_key: string | null;
        starts_cnt: number;
        completions_cnt: number;
      }>(
        `SELECT
           COALESCE(NULLIF(exam_slug, ''), NULLIF(trigger_content_slug, '')) AS slug,
           MAX(lesson_type) AS lesson_type,
           MAX(module_key) AS module_key,
           COUNT(*) FILTER (WHERE event_name IN ('lesson_started', 'page_feature_opened', 'audio_played', 'explanation_viewed'))::int AS starts_cnt,
           COUNT(*) FILTER (WHERE event_name IN ('lesson_completed', 'diktat_completed'))::int AS completions_cnt
         FROM v_staff_learning_event_analytics
         WHERE data_origin = $1
           AND COALESCE(NULLIF(exam_slug, ''), NULLIF(trigger_content_slug, '')) IS NOT NULL
           AND ($2::timestamptz IS NULL OR created_at >= $2)
         GROUP BY 1`,
        [dataOrigin, cutoff],
      )
      .catch((err) => {
        if (isMissingAnalyticsSchemaError(err)) return { rows: [] };
        throw err;
      }),
    includeLeads
      ? executor
          .query<{
            slug: string;
            leads_cnt: number;
            eligible_cnt: number;
            hot_cnt: number;
          }>(
            `SELECT
               COALESCE(NULLIF(ld.trigger_content_slug, ''), e.slug) AS slug,
               COUNT(DISTINCT ld.id)::int AS leads_cnt,
               COUNT(DISTINCT ld.id) FILTER (
                 WHERE lr.phone_verified_at IS NOT NULL
                   AND ld.marketing_opt_out_at IS NULL
                   AND (lr.is_under_18 = false OR gd.verification_status = 'approved')
               )::int AS eligible_cnt,
               COUNT(DISTINCT ld.id) FILTER (
                 WHERE COALESCE(ld.lifecycle_tier, ld.lead_temperature) = 'hot'
               )::int AS hot_cnt
             FROM leads ld
             JOIN v_masked_learners lr ON lr.id = ld.learner_id
             LEFT JOIN v_masked_guardians gd ON gd.learner_id = lr.id
             LEFT JOIN exam_attempts ea ON ea.id = ld.latest_attempt_id
             LEFT JOIN exam_versions ev ON ev.id = ea.version_id
             LEFT JOIN exams e ON e.id = ev.exam_id
             LEFT JOIN exam_standards es ON es.id = e.standard_id
             WHERE ld.data_origin = $1
               AND COALESCE(NULLIF(ld.trigger_content_slug, ''), e.slug) IS NOT NULL
               AND ($2::text = 'all' OR es.id IS NULL OR ${standardFilter2})
               AND ($3::timestamptz IS NULL OR COALESCE(ea.started_at, ld.created_at) >= $3)
             GROUP BY 1`,
            [dataOrigin, standard, cutoff],
          )
          .catch((err) => {
            if (isMissingAnalyticsSchemaError(err)) return { rows: [] };
            throw err;
          })
      : Promise.resolve({ rows: [] }),
  ]);

  const itemMap = new Map<
    string,
    {
      slug: string;
      title: string;
      format: ContentFormatKey;
      levelCode: string | null;
      interactionsCount: number;
      completionsCount: number;
      leadsCount: number;
      eligibleLeadsCount: number;
      hotPqlCount: number;
    }
  >();

  const formatAgg = new Map<
    ContentFormatKey,
    { catalogCount: number; interactionsCount: number; completionsCount: number; leadsCount: number; eligibleLeadsCount: number }
  >([
    ['online_test', { catalogCount: 0, interactionsCount: 0, completionsCount: 0, leadsCount: 0, eligibleLeadsCount: 0 }],
    ['diktat', { catalogCount: 0, interactionsCount: 0, completionsCount: 0, leadsCount: 0, eligibleLeadsCount: 0 }],
    ['model_answer', { catalogCount: 0, interactionsCount: 0, completionsCount: 0, leadsCount: 0, eligibleLeadsCount: 0 }],
  ]);

  for (const row of examStatsRes.rows) {
    if (!row?.slug) continue;
    const interactionsCount = Number(row.interactions_cnt ?? 0);
    const completionsCount = Number(row.completions_cnt ?? 0);
    itemMap.set(row.slug, {
      slug: row.slug,
      title: row.title,
      format: 'online_test',
      levelCode: row.level_code,
      interactionsCount,
      completionsCount,
      leadsCount: 0,
      eligibleLeadsCount: 0,
      hotPqlCount: 0,
    });
    const agg = formatAgg.get('online_test')!;
    agg.catalogCount += 1;
    agg.interactionsCount += interactionsCount;
    agg.completionsCount += completionsCount;
  }

  for (const lesson of lessonCatalogRes.rows) {
    if (!lesson?.slug) continue;
    const fmt = classifyLessonFormat(lesson.lesson_type);
    if (!itemMap.has(lesson.slug)) {
      itemMap.set(lesson.slug, {
        slug: lesson.slug,
        title: lesson.title,
        format: fmt,
        levelCode: lesson.level_code,
        interactionsCount: 0,
        completionsCount: 0,
        leadsCount: 0,
        eligibleLeadsCount: 0,
        hotPqlCount: 0,
      });
    }
    formatAgg.get(fmt)!.catalogCount += 1;
  }

  for (const ev of lessonEventStatsRes.rows) {
    if (!ev?.slug) continue;
    const existing = itemMap.get(ev.slug);
    const starts = Number(ev.starts_cnt ?? 0);
    const completions = Number(ev.completions_cnt ?? 0);
    const guessedFormat: ContentFormatKey =
      existing?.format ??
      (ev.lesson_type === 'diktat' || ev.module_key === 'diktat'
        ? 'diktat'
        : ev.module_key === 'online_test'
          ? 'online_test'
          : 'model_answer');

    if (existing) {
      // Với bài tự học (diktat/model_answer), cộng thêm starts từ learning_events
      if (existing.format !== 'online_test') {
        existing.interactionsCount += starts;
        existing.completionsCount += completions;
      }
    } else {
      itemMap.set(ev.slug, {
        slug: ev.slug,
        title: ev.slug,
        format: guessedFormat,
        levelCode: null,
        interactionsCount: starts,
        completionsCount: completions,
        leadsCount: 0,
        eligibleLeadsCount: 0,
        hotPqlCount: 0,
      });
    }

    if (!existing || existing.format !== 'online_test') {
      const agg = formatAgg.get(guessedFormat)!;
      agg.interactionsCount += starts;
      agg.completionsCount += completions;
    }
  }

  if (includeLeads) {
    for (const ld of triggerLeadStatsRes.rows) {
      if (!ld?.slug) continue;
      const leadsCnt = Number(ld.leads_cnt ?? 0);
      const eligibleCnt = Number(ld.eligible_cnt ?? 0);
      const hotCnt = Number(ld.hot_cnt ?? 0);

      let entry = itemMap.get(ld.slug);
      if (!entry) {
        const guessedFmt: ContentFormatKey = ld.slug.includes('diktat')
          ? 'diktat'
          : ld.slug.includes('bai-mau') || ld.slug.includes('schreiben') || ld.slug.includes('sprechen')
            ? 'model_answer'
            : 'online_test';
        entry = {
          slug: ld.slug,
          title: ld.slug,
          format: guessedFmt,
          levelCode: null,
          interactionsCount: Math.max(leadsCnt, 1),
          completionsCount: 0,
          leadsCount: 0,
          eligibleLeadsCount: 0,
          hotPqlCount: 0,
        };
        itemMap.set(ld.slug, entry);
      }

      entry.leadsCount += leadsCnt;
      entry.eligibleLeadsCount += eligibleCnt;
      entry.hotPqlCount += hotCnt;

      const agg = formatAgg.get(entry.format)!;
      agg.leadsCount += leadsCnt;
      agg.eligibleLeadsCount += eligibleCnt;
    }
  }

  const formatBreakdown: ContentFormatKpiItem[] = (
    ['online_test', 'diktat', 'model_answer'] as const
  ).map((key) => {
    const agg = formatAgg.get(key)!;
    return {
      key,
      label: FORMAT_LABELS[key],
      catalogCount: agg.catalogCount,
      interactionsCount: agg.interactionsCount,
      completionsCount: agg.completionsCount,
      completionRatePct: pctOrNull(agg.completionsCount, agg.interactionsCount),
      leadsCount: includeLeads ? agg.leadsCount : null,
      eligibleLeadsCount: includeLeads ? agg.eligibleLeadsCount : null,
      leadConversionPct: includeLeads ? pctOrNull(agg.leadsCount, agg.interactionsCount) : null,
    };
  });

  const contentToLeadLeaderboard: ContentToLeadLeaderboardRow[] = [...itemMap.values()]
    .filter((item) => item.interactionsCount > 0 || (includeLeads && item.leadsCount > 0))
    .sort((a, b) => {
      if (includeLeads && b.leadsCount !== a.leadsCount) {
        return b.leadsCount - a.leadsCount;
      }
      if (b.interactionsCount !== a.interactionsCount) {
        return b.interactionsCount - a.interactionsCount;
      }
      return a.title.localeCompare(b.title);
    })
    .slice(0, 12)
    .map((item) => ({
      slug: item.slug,
      title: item.title,
      format: item.format,
      formatLabel: FORMAT_LABELS[item.format],
      levelCode: item.levelCode,
      interactionsCount: item.interactionsCount,
      completionsCount: item.completionsCount,
      completionRatePct: pctOrNull(item.completionsCount, item.interactionsCount),
      leadsCount: includeLeads ? item.leadsCount : null,
      eligibleLeadsCount: includeLeads ? item.eligibleLeadsCount : null,
      hotPqlCount: includeLeads ? item.hotPqlCount : null,
      leadConversionPct: includeLeads ? pctOrNull(item.leadsCount, item.interactionsCount) : null,
    }));

  return {
    includeLeadAttribution: includeLeads,
    formatBreakdown,
    contentToLeadLeaderboard,
  };
}
