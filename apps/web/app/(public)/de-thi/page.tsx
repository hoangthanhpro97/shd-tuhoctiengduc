import { listPublicExams } from '../../../lib/server/catalog-service';
import { ExamCatalog } from '../../../components/exam/ExamCatalog';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

function detectProviderKey(providerFormat: string): 'osd' | 'goethe' | 'telc' {
  const lower = providerFormat.toLowerCase();
  if (lower.includes('goethe')) return 'goethe';
  if (lower.includes('telc')) return 'telc';
  return 'osd';
}

export default async function ExamCatalogPage({
  searchParams,
}: {
  searchParams?: Promise<{ q?: string | string[] }>;
}) {
  const [exams, resolvedParams] = await Promise.all([
    listPublicExams(),
    searchParams ?? Promise.resolve<{ q?: string | string[] }>({}),
  ]);
  const rawQuery = Array.isArray(resolvedParams.q) ? resolvedParams.q[0] : resolvedParams.q;
  return (
    <ExamCatalog
      initialQuery={rawQuery ?? ''}
      exams={exams.map((exam) => ({
        ...exam,
        provider: detectProviderKey(exam.providerFormat),
      }))}
    />
  );
}
