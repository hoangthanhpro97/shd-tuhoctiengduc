import { OsdAcademicPage } from '../../../../components/exam/OsdAcademicPage';
import { listPublicExamsByProviderLevel } from '../../../../lib/server/catalog-service';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export default async function OsdExamSummaryPage() {
  const [b1, b2] = await Promise.all([
    listPublicExamsByProviderLevel('osd', 'B1'),
    listPublicExamsByProviderLevel('osd', 'B2'),
  ]);
  return <OsdAcademicPage b1={b1} b2={b2} />;
}
