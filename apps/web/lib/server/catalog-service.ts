import 'server-only';
import type { ExamPublicPayload } from '@shd/contracts';
import { getAllPublicExams, type PublicExamSummary } from './exam-content-loader';
import {
  isStaticExamFallbackDisabled,
  queryExamCatalogFromDatabase,
} from './exam-service';

function providerSortRank(providerFormat: string) {
  const lower = providerFormat.normalize('NFKD').replace(/[\u0300-\u036f]/gu, '').toLowerCase();
  if (lower.includes('goethe')) return 1;
  if (lower.includes('telc')) return 2;
  return 0;
}

function normalizeText(value: string) {
  return value.normalize('NFKD').replace(/[\u0300-\u036f]/gu, '').toLowerCase();
}

export async function listPublicExams(): Promise<PublicExamSummary[]> {
  const snapshot = await queryExamCatalogFromDatabase();
  const bySlug = new Map<string, PublicExamSummary>();

  if (!isStaticExamFallbackDisabled()) {
    const staticExams = await getAllPublicExams();
    for (const exam of staticExams) {
      // Never resurrect an exam from static JSON if DB explicitly tracks it as inactive/unpublished.
      if (snapshot.reachable && snapshot.nonPublishedSlugs.has(exam.slug)) {
        continue;
      }
      bySlug.set(exam.slug, exam);
    }
  }

  for (const dbExam of snapshot.published) {
    bySlug.set(dbExam.slug, dbExam);
  }

  return [...bySlug.values()].sort(
    (a, b) =>
      a.cefrLevel.localeCompare(b.cefrLevel) ||
      providerSortRank(a.providerFormat) - providerSortRank(b.providerFormat) ||
      Number(a.slug.match(/(\d+)$/)?.[1] ?? 0) - Number(b.slug.match(/(\d+)$/)?.[1] ?? 0) ||
      a.slug.localeCompare(b.slug),
  );
}

export async function listPublicExamsByProviderLevel(
  provider: string,
  level: ExamPublicPayload['examMetadata']['cefrLevel'],
): Promise<PublicExamSummary[]> {
  const needle = normalizeText(provider);
  const all = await listPublicExams();
  return all.filter((exam) => {
    const providerText = normalizeText(`${exam.providerFormat} ${exam.slug}`);
    const matchesProvider =
      needle === 'osd'
        ? providerText.includes('osd') || providerText.includes('oesd')
        : providerText.includes(needle);
    return matchesProvider && exam.cefrLevel === level;
  });
}
