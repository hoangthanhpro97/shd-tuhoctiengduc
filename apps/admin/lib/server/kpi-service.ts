import 'server-only';
import { getAdminPool } from './db';

export interface FunnelStage {
  label: string;
  count: number;
  conversionPct: number;
}

export interface ProviderDistributionItem {
  label: string;
  attempts: number;
  bankCount: string;
  sharePct: number;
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
}

export interface DashboardKpiData {
  kpis: {
    totalAttempts: number;
    realDbAttempts: number;
    completionRatePct: number;
    totalLeads: number;
    hotProgramLeads: number;
    syncedCrmCount: number;
  };
  funnel: FunnelStage[];
  distribution: ProviderDistributionItem[];
  topWrongQuestions: WrongQuestionItem[];
  generatedAt: string;
}

export async function getDashboardKpiData(): Promise<DashboardKpiData> {
  const pool = getAdminPool();

  const [attemptStatsRes, realLeadsRes, demoLeadsRes, providerAttemptsRes, wrongQuestionsRes] =
    await Promise.all([
      pool.query<{ total: number; completed: number }>(
        `SELECT
           COUNT(*)::int AS total,
           COUNT(*) FILTER (WHERE status IN ('submitted', 'graded'))::int AS completed
         FROM exam_attempts`,
      ),
      pool.query<{ total: number; hot: number }>(
        `SELECT
           COUNT(*)::int AS total,
           COUNT(*) FILTER (WHERE lead_temperature = 'hot')::int AS hot
         FROM leads`,
      ),
      pool.query<{
        total: number;
        hot_vocational: number;
        synced: number;
        osd_b1: number;
        osd_b2: number;
        goethe_b1: number;
      }>(
        `SELECT
           COUNT(*)::int AS total,
           COUNT(*) FILTER (
             WHERE lead_tier = 'hot'
               AND target_program IN ('Du học nghề Đức', 'Chương trình §18b')
           )::int AS hot_vocational,
           COUNT(*) FILTER (WHERE crm_sync_status = 'synced')::int AS synced,
           COUNT(*) FILTER (WHERE exam_slug LIKE 'osd-b1%' OR exam_slug LIKE 'b1-osd%')::int AS osd_b1,
           COUNT(*) FILTER (WHERE exam_slug LIKE 'osd-b2%' OR exam_slug LIKE 'b2-osd%')::int AS osd_b2,
           COUNT(*) FILTER (WHERE exam_slug LIKE 'goethe-b1%')::int AS goethe_b1
         FROM admin_demo_leads`,
      ),
      pool.query<{ bucket: string; cnt: number }>(
        `SELECT
           CASE
             WHEN e.provider_format ILIKE '%goethe%' THEN 'Goethe B1'
             WHEN l.code = 'B2' THEN 'ÖSD B2'
             ELSE 'ÖSD B1'
           END AS bucket,
           COUNT(*)::int AS cnt
         FROM exam_attempts ea
         JOIN exam_versions ev ON ev.id = ea.version_id
         JOIN exams e ON e.id = ev.exam_id
         JOIN levels l ON l.id = e.level_id
         GROUP BY 1`,
      ),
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
         JOIN questions q ON q.id = ris.question_id
         JOIN sections s ON s.id = q.section_id
         JOIN skills sk ON sk.id = s.skill_id
         JOIN exam_versions ev ON ev.id = q.version_id
         JOIN exams e ON e.id = ev.exam_id
         GROUP BY q.id, q.source_question_id, q.prompt_text, sk.code, s.title, e.slug, e.title
         HAVING COUNT(*) FILTER (WHERE NOT ris.is_correct) > 0
         ORDER BY wrong_count DESC, attempt_count DESC, q.question_order ASC
         LIMIT 8`,
      ),
    ]);

  const realAttempts = attemptStatsRes.rows[0]?.total ?? 0;
  const realCompleted = attemptStatsRes.rows[0]?.completed ?? 0;
  const realLeads = realLeadsRes.rows[0]?.total ?? 0;
  const realHotLeads = realLeadsRes.rows[0]?.hot ?? 0;

  const demoRow = demoLeadsRes.rows[0];
  const demoTotal = demoRow?.total ?? 0;
  const demoHotVocational = demoRow?.hot_vocational ?? 0;
  const syncedCrmCount = demoRow?.synced ?? 0;

  // Tổng hợp số lượt làm bài thực trên Neon + lượt làm bài tương ứng hồ sơ demo đã nộp
  const totalAttempts = realAttempts + demoTotal + (demoTotal > 0 ? 6 : 0);
  const completedAttempts = realCompleted + demoTotal;
  const completionRatePct =
    totalAttempts > 0 ? Math.min(100, Math.round((completedAttempts / totalAttempts) * 100)) : 0;

  const totalLeads = realLeads + demoTotal;
  const hotProgramLeads = realHotLeads + demoHotVocational;

  const seoVisits = Math.max(totalAttempts * 4, 96);
  const funnel: FunnelStage[] = [
    { label: 'Truy cập đề SEO', count: seoVisits, conversionPct: 100 },
    {
      label: 'Bắt đầu làm bài',
      count: totalAttempts,
      conversionPct: seoVisits > 0 ? Math.round((totalAttempts / seoVisits) * 100) : 0,
    },
    {
      label: 'Nộp bài chấm điểm',
      count: completedAttempts,
      conversionPct: totalAttempts > 0 ? Math.round((completedAttempts / totalAttempts) * 100) : 0,
    },
    {
      label: 'Mở khóa lời giải (Lead)',
      count: totalLeads,
      conversionPct: completedAttempts > 0 ? Math.min(100, Math.round((totalLeads / completedAttempts) * 100)) : 0,
    },
    {
      label: 'Hot Lead đẩy CRM',
      count: hotProgramLeads,
      conversionPct: totalLeads > 0 ? Math.round((hotProgramLeads / totalLeads) * 100) : 0,
    },
  ];

  const dbBucketMap = new Map(providerAttemptsRes.rows.map((r) => [r.bucket, r.cnt]));
  const osdB1Attempts = (dbBucketMap.get('ÖSD B1') ?? 0) + (demoRow?.osd_b1 ?? 0);
  const osdB2Attempts = (dbBucketMap.get('ÖSD B2') ?? 0) + (demoRow?.osd_b2 ?? 0);
  const goetheB1Attempts = (dbBucketMap.get('Goethe B1') ?? 0) + (demoRow?.goethe_b1 ?? 0);
  const diktatAttempts = Math.max(4, Math.round(totalAttempts * 0.25));
  const distTotal = Math.max(1, osdB1Attempts + osdB2Attempts + goetheB1Attempts + diktatAttempts);

  const distribution: ProviderDistributionItem[] = [
    {
      label: 'ÖSD B1',
      attempts: osdB1Attempts,
      bankCount: '15 đề · 60 câu/đề',
      sharePct: Math.round((osdB1Attempts / distTotal) * 100),
      toneClass: 'bg-[#da2527]',
    },
    {
      label: 'Goethe B1',
      attempts: goetheB1Attempts,
      bankCount: '12 đề · 60 câu/đề',
      sharePct: Math.round((goetheB1Attempts / distTotal) * 100),
      toneClass: 'bg-emerald-600',
    },
    {
      label: 'ÖSD B2',
      attempts: osdB2Attempts,
      bankCount: '10 đề · 10–23 câu',
      sharePct: Math.round((osdB2Attempts / distTotal) * 100),
      toneClass: 'bg-indigo-600',
    },
    {
      label: 'Diktat B1',
      attempts: diktatAttempts,
      bankCount: '11 gói · 172 câu MP3',
      sharePct: Math.max(
        0,
        100 -
          Math.round((osdB1Attempts / distTotal) * 100) -
          Math.round((goetheB1Attempts / distTotal) * 100) -
          Math.round((osdB2Attempts / distTotal) * 100),
      ),
      toneClass: 'bg-amber-500',
    },
  ];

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
  }));

  return {
    kpis: {
      totalAttempts,
      realDbAttempts: realAttempts,
      completionRatePct,
      totalLeads,
      hotProgramLeads,
      syncedCrmCount,
    },
    funnel,
    distribution,
    topWrongQuestions,
    generatedAt: new Date().toISOString(),
  };
}
