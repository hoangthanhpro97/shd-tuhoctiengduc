import 'server-only';
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { getAdminPool } from './db';

export interface AdminExamCatalogItem {
  id: string | null;
  examCode: string;
  slug: string;
  title: string;
  providerFormat: string;
  cefrLevel: string;
  lesenCount: number;
  hoerenCount: number;
  totalQuestions: number;
  durationMinutes: number;
  publishedVersionNumber: number | null;
  versionCount: number;
  workflowStatus: 'published' | 'archived_only' | 'json_fallback';
  storageStatus: 'Seeded DB' | 'JSON Fallback';
  updatedAt: string | null;
}

export interface AdminExamCatalogQueryOptions {
  q?: string;
  provider?: string;
  level?: string;
  storage?: string;
  status?: string;
  page?: number;
  pageSize?: number;
}

export interface AdminExamCatalogSummary {
  items: AdminExamCatalogItem[];
  totalFiltered: number;
  page: number;
  pageSize: number;
  totalPages: number;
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

function matchesProvider(providerFormat: string, filter: string): boolean {
  if (!filter || filter === 'all') return true;
  const norm = providerFormat.normalize('NFKD').replace(/[\u0300-\u036f]/gu, '').toLowerCase();
  if (filter === 'ÖSD' || filter === 'osd' || filter === 'oesd') {
    return norm.includes('osd') || norm.includes('oesd');
  }
  if (filter === 'Goethe' || filter === 'goethe') {
    return norm.includes('goethe');
  }
  if (filter === 'TELC' || filter === 'telc') {
    return norm.includes('telc');
  }
  return norm.includes(filter.toLowerCase());
}

export async function queryAdminExamCatalog(
  options: AdminExamCatalogQueryOptions = {},
): Promise<AdminExamCatalogSummary> {
  const dbRes = await getAdminPool().query<{
    id: string;
    code: string;
    slug: string;
    title: string;
    provider_format: string;
    cefr_level: string;
    duration_minutes: number;
    published_version_id: string | null;
    published_version_number: number | null;
    latest_version_id: string | null;
    latest_version_number: number | null;
    version_count: number;
    published_at: Date | string | null;
    created_at: Date | string;
    lesen_count: number;
    hoeren_count: number;
  }>(
    `SELECT e.id,
            e.code,
            e.slug,
            e.title,
            e.provider_format,
            l.code AS cefr_level,
            ROUND(e.time_limit_seconds / 60.0)::int AS duration_minutes,
            pub.id AS published_version_id,
            pub.version_number AS published_version_number,
            lat.id AS latest_version_id,
            lat.version_number AS latest_version_number,
            COALESCE(vc.version_count, 0)::int AS version_count,
            COALESCE(pub.published_at, lat.created_at, e.created_at) AS published_at,
            e.created_at,
            COALESCE((
              SELECT COUNT(*)::int
                FROM questions q
                JOIN sections s ON s.id = q.section_id
                JOIN skills sk ON sk.id = s.skill_id
               WHERE q.version_id = COALESCE(pub.id, lat.id) AND sk.code = 'Lesen'
            ), 0) AS lesen_count,
            COALESCE((
              SELECT COUNT(*)::int
                FROM questions q
                JOIN sections s ON s.id = q.section_id
                JOIN skills sk ON sk.id = s.skill_id
               WHERE q.version_id = COALESCE(pub.id, lat.id) AND sk.code = 'Hoeren'
            ), 0) AS hoeren_count
       FROM exams e
       JOIN levels l ON l.id = e.level_id
       LEFT JOIN LATERAL (
         SELECT id, version_number, published_at
           FROM exam_versions
          WHERE exam_id = e.id AND status = 'published'
          ORDER BY version_number DESC
          LIMIT 1
       ) pub ON true
       LEFT JOIN LATERAL (
         SELECT id, version_number, created_at
           FROM exam_versions
          WHERE exam_id = e.id
          ORDER BY version_number DESC
          LIMIT 1
       ) lat ON true
       LEFT JOIN LATERAL (
         SELECT COUNT(*)::int AS version_count
           FROM exam_versions
          WHERE exam_id = e.id
       ) vc ON true
      WHERE e.is_active = true`,
  );

  const dbBySlug = new Map(dbRes.rows.map((r) => [r.slug, r]));
  const allItems: AdminExamCatalogItem[] = [];
  const addedSlugs = new Set<string>();

  for (const row of dbRes.rows) {
    addedSlugs.add(row.slug);
    const hasPublished = Boolean(row.published_version_id);
    allItems.push({
      id: row.id,
      examCode: row.code,
      slug: row.slug,
      title: row.title,
      providerFormat: row.provider_format,
      cefrLevel: row.cefr_level,
      lesenCount: row.lesen_count,
      hoerenCount: row.hoeren_count,
      totalQuestions: row.lesen_count + row.hoeren_count,
      durationMinutes: row.duration_minutes,
      publishedVersionNumber: row.published_version_number ?? row.latest_version_number ?? null,
      versionCount: row.version_count,
      workflowStatus: hasPublished ? 'published' : 'archived_only',
      storageStatus: 'Seeded DB',
      updatedAt: row.published_at ? new Date(row.published_at).toISOString() : null,
    });
  }

  const contentDir = await findContentDir();
  if (contentDir) {
    const fileNames = (await readdir(contentDir))
      .filter((name) => name.endsWith('.json'))
      .sort();

    for (const fileName of fileNames) {
      try {
        const raw = JSON.parse(await readFile(path.join(contentDir, fileName), 'utf8')) as {
          examMetadata?: {
            examId?: string;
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
        allItems.push({
          id: null,
          examCode: meta.examId ?? meta.slug,
          slug: meta.slug,
          title: meta.title,
          providerFormat: meta.providerFormat ?? 'ÖSD',
          cefrLevel: meta.cefrLevel ?? 'B1',
          lesenCount,
          hoerenCount,
          totalQuestions: lesenCount + hoerenCount,
          durationMinutes: Number(meta.totalDurationMinutes ?? 60),
          publishedVersionNumber: null,
          versionCount: 0,
          workflowStatus: 'json_fallback',
          storageStatus: 'JSON Fallback',
          updatedAt: null,
        });
      } catch {
        // Skip unreadable fixture JSON
      }
    }
  }

  allItems.sort(
    (a, b) =>
      a.providerFormat.localeCompare(b.providerFormat) ||
      a.cefrLevel.localeCompare(b.cefrLevel) ||
      a.slug.localeCompare(b.slug),
  );

  const qNeedle = options.q?.trim().toLowerCase() ?? '';
  const levelFilter = options.level?.trim() ?? 'all';
  const providerFilter = options.provider?.trim() ?? 'all';
  const storageFilter = options.storage?.trim() ?? 'all';
  const statusFilter = options.status?.trim() ?? 'all';

  const filtered = allItems.filter((item) => {
    if (storageFilter !== 'all' && item.storageStatus !== storageFilter) return false;
    if (statusFilter !== 'all' && item.workflowStatus !== statusFilter) return false;
    if (levelFilter !== 'all' && item.cefrLevel !== levelFilter) return false;
    if (!matchesProvider(item.providerFormat, providerFilter)) return false;
    if (qNeedle) {
      return (
        item.slug.toLowerCase().includes(qNeedle) ||
        item.examCode.toLowerCase().includes(qNeedle) ||
        item.title.toLowerCase().includes(qNeedle) ||
        item.providerFormat.toLowerCase().includes(qNeedle)
      );
    }
    return true;
  });

  const pageSize = Math.min(200, Math.max(1, Math.floor(options.pageSize ?? 20)));
  const totalFiltered = filtered.length;
  const totalPages = Math.max(1, Math.ceil(totalFiltered / pageSize));
  const page = Math.min(totalPages, Math.max(1, Math.floor(options.page ?? 1)));
  const offset = (page - 1) * pageSize;

  const seededCount = allItems.filter((item) => item.storageStatus === 'Seeded DB').length;
  return {
    items: filtered.slice(offset, offset + pageSize),
    totalFiltered,
    page,
    pageSize,
    totalPages,
    totalExams: allItems.length,
    seededCount,
    jsonFallbackCount: allItems.length - seededCount,
    totalQuestions: allItems.reduce((acc, item) => acc + item.totalQuestions, 0),
  };
}

export async function getAdminExamCatalog(): Promise<AdminExamCatalogSummary> {
  return queryAdminExamCatalog({ page: 1, pageSize: 200 });
}
