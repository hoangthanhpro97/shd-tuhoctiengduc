import 'server-only';
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { getAdminPool } from './db';

export interface AdminExamCatalogItem {
  slug: string;
  title: string;
  providerFormat: string;
  cefrLevel: string;
  lesenCount: number;
  hoerenCount: number;
  totalQuestions: number;
  durationMinutes: number;
  storageStatus: 'Seeded DB' | 'JSON Fallback';
}

export interface AdminExamCatalogSummary {
  items: AdminExamCatalogItem[];
  totalExams: number;
  seededCount: number;
  jsonFallbackCount: number;
  totalQuestions: number;
}

const contentCandidates = [
  path.resolve(process.cwd(), 'content/exams'),
  path.resolve(process.cwd(), '../content/exams'),
  path.resolve(process.cwd(), '../../content/exams'),
];

async function findContentDir(): Promise<string | null> {
  for (const dir of contentCandidates) {
    try {
      const files = await readdir(dir);
      if (files.some((f) => f.endsWith('.json'))) {
        return dir;
      }
    } catch {
      // Try next workspace-relative path
    }
  }
  return null;
}

export async function getAdminExamCatalog(): Promise<AdminExamCatalogSummary> {
  const dbRes = await getAdminPool().query<{
    slug: string;
    title: string;
    provider_format: string;
    cefr_level: string;
    duration_minutes: number;
    lesen_count: number;
    hoeren_count: number;
  }>(
    `SELECT e.slug,
            e.title,
            e.provider_format,
            l.code AS cefr_level,
            ROUND(e.time_limit_seconds / 60.0)::int AS duration_minutes,
            COALESCE((
              SELECT COUNT(*)::int
                FROM questions q
                JOIN sections s ON s.id = q.section_id
                JOIN skills sk ON sk.id = s.skill_id
               WHERE q.version_id = ev.id AND sk.code = 'Lesen'
            ), 0) AS lesen_count,
            COALESCE((
              SELECT COUNT(*)::int
                FROM questions q
                JOIN sections s ON s.id = q.section_id
                JOIN skills sk ON sk.id = s.skill_id
               WHERE q.version_id = ev.id AND sk.code = 'Hoeren'
            ), 0) AS hoeren_count
       FROM exams e
       JOIN levels l ON l.id = e.level_id
       JOIN exam_versions ev ON ev.exam_id = e.id AND ev.status = 'published'
      WHERE e.is_active = true`,
  );
  const dbBySlug = new Map(dbRes.rows.map((r) => [r.slug, r]));

  const contentDir = await findContentDir();
  const items: AdminExamCatalogItem[] = [];
  const addedSlugs = new Set<string>();

  for (const row of dbRes.rows) {
    addedSlugs.add(row.slug);
    items.push({
      slug: row.slug,
      title: row.title,
      providerFormat: row.provider_format,
      cefrLevel: row.cefr_level,
      lesenCount: row.lesen_count,
      hoerenCount: row.hoeren_count,
      totalQuestions: row.lesen_count + row.hoeren_count,
      durationMinutes: row.duration_minutes,
      storageStatus: 'Seeded DB',
    });
  }

  if (contentDir) {
    const fileNames = (await readdir(contentDir))
      .filter((name) => name.endsWith('.json'))
      .sort();

    for (const fileName of fileNames) {
      try {
        const raw = JSON.parse(await readFile(path.join(contentDir, fileName), 'utf8')) as {
          examMetadata?: {
            slug?: string;
            title?: string;
            providerFormat?: string;
            cefrLevel?: string;
            totalDurationMinutes?: number;
          };
          sections?: Array<{
            skill?: string;
            questions?: unknown[];
            parts?: Array<{ questions?: unknown[] }>;
          }>;
        };

        const meta = raw.examMetadata;
        if (!meta?.slug || !meta.title) continue;
        if (dbBySlug.has(meta.slug) || addedSlugs.has(meta.slug)) continue;
        const sections = Array.isArray(raw.sections) ? raw.sections : [];
        const countSectionQuestions = (s: {
          questions?: unknown[];
          parts?: Array<{ questions?: unknown[] }>;
        }) =>
          Array.isArray(s.parts)
            ? s.parts.reduce((acc, p) => acc + (Array.isArray(p.questions) ? p.questions.length : 0), 0)
            : Array.isArray(s.questions)
              ? s.questions.length
              : 0;
        const lesenCount = sections
          .filter((s) => s.skill === 'Lesen')
          .reduce((acc, s) => acc + countSectionQuestions(s), 0);
        const hoerenCount = sections
          .filter((s) => s.skill === 'Hoeren')
          .reduce((acc, s) => acc + countSectionQuestions(s), 0);

        addedSlugs.add(meta.slug);
        items.push({
          slug: meta.slug,
          title: meta.title,
          providerFormat: meta.providerFormat ?? 'ÖSD',
          cefrLevel: meta.cefrLevel ?? 'B1',
          lesenCount,
          hoerenCount,
          totalQuestions: lesenCount + hoerenCount,
          durationMinutes: Number(meta.totalDurationMinutes ?? 60),
          storageStatus: 'JSON Fallback',
        });
      } catch {
        // Skip unreadable fixture JSON
      }
    }
  }

  items.sort(
    (a, b) =>
      a.providerFormat.localeCompare(b.providerFormat) ||
      a.cefrLevel.localeCompare(b.cefrLevel) ||
      a.slug.localeCompare(b.slug),
  );

  const seededCount = items.filter((item) => item.storageStatus === 'Seeded DB').length;
  return {
    items,
    totalExams: items.length,
    seededCount,
    jsonFallbackCount: items.length - seededCount,
    totalQuestions: items.reduce((acc, item) => acc + item.totalQuestions, 0),
  };
}
