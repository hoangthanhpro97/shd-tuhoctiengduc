import 'server-only';
import type { ExamPublicPayload } from '@shd/contracts';
import { getAllPublicExams, type PublicExamSummary } from './exam-content-loader';
import { listPublishedExamsFromDatabase } from './exam-service';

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
  const [dbExams, staticExams] = await Promise.all([
    listPublishedExamsFromDatabase(),
    getAllPublicExams(),
  ]);

  const bySlug = new Map<string, PublicExamSummary>();
  for (const exam of staticExams) {
    bySlug.set(exam.slug, exam);
  }
  for (const dbExam of dbExams) {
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
