import type { MetadataRoute } from 'next';
import { normalizePathname, toAbsoluteUrl } from './metadata';

export type SitemapSlugItem = {
  slug: string;
  status?: string | null;
  isActive?: boolean | null;
  updatedAt?: Date | string | null;
};

export type SitemapBookSetItem = {
  slug: string;
  examSlugs: readonly string[];
};

export type SitemapSources = {
  exams: readonly SitemapSlugItem[];
  bookSets?: readonly SitemapBookSetItem[];
  diktat: readonly SitemapSlugItem[];
  writing: readonly SitemapSlugItem[];
  speaking: readonly SitemapSlugItem[];
  reading: readonly SitemapSlugItem[];
  listening: readonly SitemapSlugItem[];
  excludedExamSlugs?: ReadonlySet<string>;
  excludedLearningSlugs?: ReadonlySet<string>;
  now?: Date;
};

const SYNTHETIC_SLUG_PATTERN = /synthetic|demo/i;
const DISALLOWED_PREFIXES = ['/api/', '/lam-bai/', '/ket-qua/', '/tai-khoan', '/hoc-tap'] as const;

const STATIC_PUBLIC_ROUTES: ReadonlyArray<{
  path: string;
  changeFrequency: NonNullable<MetadataRoute.Sitemap[number]['changeFrequency']>;
  priority: number;
}> = [
  { path: '/', changeFrequency: 'daily', priority: 1.0 },
  { path: '/de-thi', changeFrequency: 'daily', priority: 0.95 },
  { path: '/de-thi/osd', changeFrequency: 'weekly', priority: 0.9 },
  { path: '/de-thi/goethe', changeFrequency: 'weekly', priority: 0.9 },
  { path: '/de-thi/telc', changeFrequency: 'weekly', priority: 0.8 },
  { path: '/de-thi/a1-a2', changeFrequency: 'weekly', priority: 0.7 },
  { path: '/chep-chinh-ta', changeFrequency: 'weekly', priority: 0.9 },
  { path: '/luyen-doc', changeFrequency: 'weekly', priority: 0.85 },
  { path: '/luyen-doc/osd', changeFrequency: 'weekly', priority: 0.8 },
  { path: '/luyen-doc/goethe', changeFrequency: 'weekly', priority: 0.8 },
  { path: '/luyen-doc/telc', changeFrequency: 'weekly', priority: 0.7 },
  { path: '/luyen-nghe', changeFrequency: 'weekly', priority: 0.85 },
  { path: '/luyen-nghe/osd', changeFrequency: 'weekly', priority: 0.8 },
  { path: '/luyen-nghe/goethe', changeFrequency: 'weekly', priority: 0.8 },
  { path: '/luyen-nghe/telc', changeFrequency: 'weekly', priority: 0.7 },
  { path: '/bai-mau', changeFrequency: 'weekly', priority: 0.85 },
  { path: '/bai-mau/osd', changeFrequency: 'weekly', priority: 0.8 },
  { path: '/bai-mau/goethe', changeFrequency: 'weekly', priority: 0.8 },
  { path: '/bai-mau/telc', changeFrequency: 'weekly', priority: 0.7 },
  { path: '/bai-mau-schreiben', changeFrequency: 'weekly', priority: 0.85 },
  { path: '/bai-mau-sprechen', changeFrequency: 'weekly', priority: 0.85 },
];

function isPublishedSitemapItem(
  item: SitemapSlugItem,
  excludedSlugs?: ReadonlySet<string>,
): boolean {
  const slug = item.slug?.trim();
  if (!slug || SYNTHETIC_SLUG_PATTERN.test(slug)) return false;
  if (excludedSlugs?.has(slug)) return false;
  if (item.isActive === false) return false;
  if (item.status && item.status.toLowerCase() !== 'published') return false;
  return true;
}

function isAllowedSitemapPath(pathname: string): boolean {
  const normalized = normalizePathname(pathname);
  if (DISALLOWED_PREFIXES.some((prefix) => normalized.startsWith(prefix))) return false;
  if (normalized.endsWith('/de-va-dap-an') || normalized.endsWith('/giai-thich') || normalized.endsWith('/lam-bai')) {
    return false;
  }
  return true;
}

function toLastModified(value: Date | string | null | undefined, fallback: Date): Date {
  if (!value) return fallback;
  const parsed = value instanceof Date ? value : new Date(value);
  return Number.isNaN(parsed.getTime()) ? fallback : parsed;
}

export function buildSitemapEntries(sources: SitemapSources): MetadataRoute.Sitemap {
  const fallbackDate = sources.now ?? new Date();
  const entries = new Map<string, MetadataRoute.Sitemap[number]>();

  const addEntry = (
    path: string,
    changeFrequency: NonNullable<MetadataRoute.Sitemap[number]['changeFrequency']>,
    priority: number,
    lastModified: Date = fallbackDate,
  ) => {
    const normalized = normalizePathname(path);
    if (!isAllowedSitemapPath(normalized)) return;
    const url = toAbsoluteUrl(normalized);
    if (entries.has(url)) return;
    entries.set(url, {
      url,
      lastModified,
      changeFrequency,
      priority,
    });
  };

  for (const route of STATIC_PUBLIC_ROUTES) {
    addEntry(route.path, route.changeFrequency, route.priority, fallbackDate);
  }

  const publishedExamSlugs = new Set<string>();
  for (const exam of sources.exams) {
    if (!isPublishedSitemapItem(exam, sources.excludedExamSlugs)) continue;
    const slug = exam.slug.trim();
    publishedExamSlugs.add(slug);
    addEntry(
      `/de-thi/${encodeURIComponent(slug)}`,
      'weekly',
      0.85,
      toLastModified(exam.updatedAt, fallbackDate),
    );
  }

  for (const bookSet of sources.bookSets ?? []) {
    const slug = bookSet.slug?.trim();
    if (!slug || sources.excludedExamSlugs?.has(slug)) continue;
    const hasPublishedExam = bookSet.examSlugs.some((examSlug) => publishedExamSlugs.has(examSlug));
    if (!hasPublishedExam) continue;
    addEntry(`/de-thi/${encodeURIComponent(slug)}`, 'weekly', 0.85, fallbackDate);
  }

  const addLearningGroup = (
    items: readonly SitemapSlugItem[],
    basePath: string,
    priority: number,
  ) => {
    for (const item of items) {
      if (!isPublishedSitemapItem(item, sources.excludedLearningSlugs)) continue;
      const slug = item.slug.trim();
      addEntry(
        `${basePath}/${encodeURIComponent(slug)}`,
        'weekly',
        priority,
        toLastModified(item.updatedAt, fallbackDate),
      );
    }
  };

  addLearningGroup(sources.diktat, '/chep-chinh-ta', 0.8);
  addLearningGroup(sources.writing, '/bai-mau-schreiben', 0.8);
  addLearningGroup(sources.speaking, '/bai-mau-sprechen', 0.8);
  addLearningGroup(sources.reading, '/luyen-doc', 0.75);
  addLearningGroup(sources.listening, '/luyen-nghe', 0.75);

  return [...entries.values()];
}
