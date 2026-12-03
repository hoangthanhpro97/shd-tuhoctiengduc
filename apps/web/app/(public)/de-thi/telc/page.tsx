import { ExamProviderSummary } from '../../../../components/exam/ExamProviderSummary';
import { listPublicExamsByProviderLevel } from '../../../../lib/server/catalog-service';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export default async function TelcExamSummaryPage() {
  const [b1, b2] = await Promise.all([
    listPublicExamsByProviderLevel('telc', 'B1'),
    listPublicExamsByProviderLevel('telc', 'B2'),
  ]);
  return <ExamProviderSummary provider="telc" exams={[...b1, ...b2]} />;
}
