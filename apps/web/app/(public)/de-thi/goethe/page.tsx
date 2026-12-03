import { GoetheAcademicPage } from '../../../../components/exam/GoetheAcademicPage';
import { listPublicExamsByProviderLevel } from '../../../../lib/server/catalog-service';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export default async function GoetheExamSummaryPage() {
  const [b1, b2] = await Promise.all([
    listPublicExamsByProviderLevel('goethe', 'B1'),
    listPublicExamsByProviderLevel('goethe', 'B2'),
  ]);
  return <GoetheAcademicPage b1={b1} b2={b2} />;
}
