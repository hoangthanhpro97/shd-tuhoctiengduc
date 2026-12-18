import type { Metadata } from 'next';
import { ResultClient } from '../../../../components/results/ResultClient';
import { NOINDEX_ROBOTS } from '../../../../lib/seo/metadata';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Kết quả bài thi',
  robots: NOINDEX_ROBOTS,
};

export default async function ResultPage({ params }: { params: Promise<{ attemptId: string }> }) {
  const { attemptId } = await params;
  return <ResultClient attemptId={attemptId} />;
}
