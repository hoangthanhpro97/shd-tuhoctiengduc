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
  const dbRes = await getAdminPool().query<{ slug: string }>(
    `SELECT e.slug
       FROM exams e
       JOIN exam_versions ev ON ev.exam_id = e.id AND ev.status = 'published'
      WHERE e.is_active = true`,
  );
  const seededSlugs = new Set(dbRes.rows.map((r) => r.slug));

  const contentDir = await findContentDir();
  const items: AdminExamCatalogItem[] = [];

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
          }>;
        };

        const meta = raw.examMetadata;
        if (!meta?.slug || !meta.title) continue;
        const sections = Array.isArray(raw.sections) ? raw.sections : [];
        const lesenCount = sections
          .filter((s) => s.skill === 'Lesen')
          .reduce((acc, s) => acc + (Array.isArray(s.questions) ? s.questions.length : 0), 0);
        const hoerenCount = sections
          .filter((s) => s.skill === 'Hoeren')
          .reduce((acc, s) => acc + (Array.isArray(s.questions) ? s.questions.length : 0), 0);

        items.push({
          slug: meta.slug,
          title: meta.title,
          providerFormat: meta.providerFormat ?? 'ÖSD',
          cefrLevel: meta.cefrLevel ?? 'B1',
          lesenCount,
          hoerenCount,
          totalQuestions: lesenCount + hoerenCount,
          durationMinutes: Number(meta.totalDurationMinutes ?? 60),
          storageStatus: seededSlugs.has(meta.slug) ? 'Seeded DB' : 'JSON Fallback',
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
