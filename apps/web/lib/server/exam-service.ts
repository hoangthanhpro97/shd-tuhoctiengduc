import 'server-only';
import { ExamPublicPayloadSchema, type ExamPublicPayload } from '@shd/contracts';
import { getExamBySlug, type PublicExamSummary } from './exam-content-loader';
import { getAppPool } from './db';
import { examSlugCandidates } from '../../data/exam-book-sets';

type ExamRow = {
  exam_id: string;
  exam_code: string;
  slug: string;
  title: string;
  provider_format: string;
  cefr_level: string;
  disclaimer: string;
  total_duration_minutes: number;
  pass_percentage: number;
  scoring_policy: Record<string, unknown>;
  source?: string | null;
  is_published?: boolean;
  is_active?: boolean;
  sections: unknown;
};

type ExamCatalogRow = {
  exam_code: string;
  slug: string;
  title: string;
  provider_format: string;
  cefr_level: ExamPublicPayload['examMetadata']['cefrLevel'];
  duration_minutes: number;
  pass_percentage: number;
  source: string | null;
  section_count: number;
  question_count: number;
  is_published?: boolean;
};

export type ExamCatalogDbSnapshot = {
  reachable: boolean;
  published: PublicExamSummary[];
  nonPublishedSlugs: Set<string>;
};

export function isStaticExamFallbackDisabled(): boolean {
  return process.env.SHD_DISABLE_STATIC_EXAM_FALLBACK?.trim().toLowerCase() === 'true';
}

const syntheticExamPattern = /synthetic|demo/i;

function isPublicExamRow(row: Pick<ExamRow, 'slug' | 'title' | 'provider_format' | 'source'>) {
  const searchable = `${row.slug} ${row.title} ${row.provider_format}`
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/gu, '')
    .toLowerCase();
  const supportedProvider =
    searchable.includes('osd') ||
    searchable.includes('oesd') ||
    searchable.includes('goethe') ||
    searchable.includes('telc') ||
    row.source === 'cms_admin';
  return supportedProvider && !syntheticExamPattern.test(searchable);
}

export async function queryExamCatalogFromDatabase(): Promise<ExamCatalogDbSnapshot> {
  try {
    const result = await getAppPool().query<ExamCatalogRow>(
      `SELECT
         e.code AS exam_code,
         e.slug,
         e.title,
         e.provider_format,
         l.code AS cefr_level,
         ROUND(e.time_limit_seconds / 60.0)::int AS duration_minutes,
         e.passing_percentage::float AS pass_percentage,
         e.benchmark_scale_config ->> 'source' AS source,
         (e.is_active = true AND ev.id IS NOT NULL) AS is_published,
         COALESCE((SELECT count(*)::int FROM sections s WHERE s.version_id = ev.id), 0) AS section_count,
         COALESCE((SELECT count(*)::int FROM questions q WHERE q.version_id = ev.id), 0) AS question_count
       FROM exams e
       JOIN levels l ON l.id = e.level_id
       LEFT JOIN exam_versions ev ON ev.exam_id = e.id AND ev.status = 'published'`,
    );

    const published: PublicExamSummary[] = [];
    const publishedSlugs = new Set<string>();
    const nonPublishedSlugs = new Set<string>();

    for (const row of result.rows) {
      if (row.is_published === false) {
        if (row.slug) nonPublishedSlugs.add(row.slug);
        continue;
      }
      if (!isPublicExamRow(row)) continue;
      publishedSlugs.add(row.slug);
      published.push({
        examId: row.exam_code,
        slug: row.slug,
        title: row.title,
        providerFormat: row.provider_format,
        cefrLevel: row.cefr_level,
        durationMinutes: Number(row.duration_minutes) || 60,
        passPercentage: Number(row.pass_percentage) || 60,
        questionCount: Number(row.question_count) || 0,
        sectionCount: Number(row.section_count) || 0,
      });
    }
    for (const slug of publishedSlugs) {
      nonPublishedSlugs.delete(slug);
    }
    return { reachable: true, published, nonPublishedSlugs };
  } catch (error) {
    console.warn('Unable to query published exam catalog from DB, falling back to static JSON:', error instanceof Error ? error.message : error);
    return { reachable: false, published: [], nonPublishedSlugs: new Set() };
  }
}

export async function listPublishedExamsFromDatabase(): Promise<PublicExamSummary[]> {
  return (await queryExamCatalogFromDatabase()).published;
}

export async function listNonPublishedExamSlugsFromDatabase(): Promise<Set<string>> {
  try {
    const result = await getAppPool().query<{ slug: string }>(
      `SELECT DISTINCT e.slug
         FROM exams e
         LEFT JOIN exam_versions ev ON ev.exam_id = e.id AND ev.status = 'published'
        WHERE e.is_active = false
           OR ev.id IS NULL`,
    );
    return new Set(result.rows.map((row) => row.slug).filter(Boolean));
  } catch (error) {
    console.warn('Unable to query non-published exam slugs from DB:', error instanceof Error ? error.message : error);
    return new Set();
  }
}

export async function getPublicExamBySlug(slug: string) {
  let row: ExamRow | undefined;
  try {
    const resolvedSlugs = examSlugCandidates(slug);
    const result = await getAppPool().query<ExamRow>(
      `SELECT
         e.id AS exam_id,
         e.code AS exam_code,
         e.slug,
         e.title,
         e.provider_format,
         l.code AS cefr_level,
         e.description AS disclaimer,
         e.is_active,
         (e.is_active = true AND ev.id IS NOT NULL) AS is_published,
         ROUND(e.time_limit_seconds / 60.0)::int AS total_duration_minutes,
         e.passing_percentage::float AS pass_percentage,
         e.benchmark_scale_config -> 'scoringPolicy' AS scoring_policy,
         e.benchmark_scale_config ->> 'source' AS source,
         COALESCE(jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
           'sectionId', s.source_section_id,
           'skill', sk.code,
           'title', s.title,
           'durationMinutes', ROUND(s.time_limit_seconds / 60.0)::int,
           'totalQuestions', (SELECT count(*) FROM questions sq WHERE sq.section_id = s.id),
           'stimulus', CASE WHEN st.id IS NULL THEN NULL ELSE jsonb_strip_nulls(jsonb_build_object(
             'type', st.stimulus_type,
             'title', st.title,
             'content', st.content_text,
             'audioUrl', a.storage_path,
             'dialogueTranscript', st.dialogue_transcript,
             'audioIncludesRepetition', st.metadata -> 'audioIncludesRepetition',
             'tableMatrix', st.metadata -> 'tableMatrix',
             'annotations', st.metadata -> 'annotations'
           )) END,
           'tableMatrix', CASE WHEN st.id IS NULL THEN NULL ELSE st.metadata -> 'tableMatrix' END,
           'questions', (
             SELECT jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
               'id', q.source_question_id,
               'order', q.question_order,
               'part', q.part_number,
                'prompt', q.prompt_text,
                'questionType', CASE WHEN qt.code = 'single_choice' THEN 'multiple_choice' ELSE qt.code END,
                'options', COALESCE((
                  SELECT jsonb_agg(jsonb_build_object('id', qo.option_label, 'text', qo.content_text) ORDER BY qo.option_order)
                  FROM question_options qo WHERE qo.question_id = q.id
                ), '[]'::jsonb),
               'maxLength', q.metadata -> 'maxLength',
               'displayMode', q.metadata -> 'displayMode',
               'tableRowLabel', q.metadata -> 'tableRowLabel',
               'entityColumn', q.metadata -> 'entityColumn',
               'exampleAnswer', q.metadata -> 'exampleAnswer',
               'publicExplanation', CASE WHEN ex.is_public_preview THEN ex.explanation_text ELSE NULL END
             )) ORDER BY q.question_order)
              FROM questions q
              JOIN question_types qt ON qt.id = q.type_id
             LEFT JOIN explanations ex ON ex.question_id = q.id
             WHERE q.section_id = s.id
           )
         )) ORDER BY s.section_order) FILTER (WHERE s.id IS NOT NULL), '[]'::jsonb) AS sections
       FROM exams e
       JOIN levels l ON l.id = e.level_id
       LEFT JOIN exam_versions ev ON ev.exam_id = e.id AND ev.status = 'published'
       LEFT JOIN sections s ON s.version_id = ev.id
       LEFT JOIN skills sk ON sk.id = s.skill_id
       LEFT JOIN stimuli st ON st.section_id = s.id AND st.part_number = 1
       LEFT JOIN assets a ON a.id = st.asset_id
       WHERE e.slug = ANY($1::text[])
       GROUP BY e.id, e.code, e.slug, e.title, e.provider_format, l.code, e.description,
         e.is_active, ev.id, e.time_limit_seconds, e.passing_percentage, e.benchmark_scale_config
       ORDER BY (e.is_active = true AND ev.id IS NOT NULL) DESC, array_position($1::text[], e.slug) ASC
       LIMIT 1`,
      [resolvedSlugs],
    );
    row = result.rows[0];
  } catch (error) {
    if (isStaticExamFallbackDisabled()) {
      console.error(`DB query failed for ${slug} and static exam fallback is disabled:`, error instanceof Error ? error.message : error);
      return null;
    }
    console.warn(`Falling back to file exam content for ${slug}:`, error instanceof Error ? error.message : error);
    return getExamBySlug(slug);
  }

  // When the exam exists in DB, DB is authoritative: never fall back to static JSON.
  if (row) {
    if (row.is_active === false || row.is_published === false || !isPublicExamRow(row)) {
      return null;
    }
    const scoringPolicy = row.scoring_policy ?? {};
    const lesenMaxPoints = Number(scoringPolicy.lesenMaxPoints ?? 0);
    const hoerenMaxPoints = Number(scoringPolicy.hoerenMaxPoints ?? 0);
    return ExamPublicPayloadSchema.parse({
      examMetadata: {
        examId: row.exam_code,
        slug: row.slug,
        title: row.title,
        cefrLevel: row.cefr_level,
        providerFormat: row.provider_format,
        disclaimer: row.disclaimer,
        totalDurationMinutes: row.total_duration_minutes,
        passPercentage: row.pass_percentage,
        scoringPolicy: {
          lesenMaxPoints: lesenMaxPoints > 0 ? lesenMaxPoints : 1,
          hoerenMaxPoints: hoerenMaxPoints > 0 ? hoerenMaxPoints : 1,
          minPassingScorePerSkill: Number(scoringPolicy.minPassingScorePerSkill ?? 0),
        },
      },
      sections: row.sections,
    });
  }

  if (isStaticExamFallbackDisabled()) {
    return null;
  }
  return getExamBySlug(slug);
}
