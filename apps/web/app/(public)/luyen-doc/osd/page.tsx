import { SkillProviderAcademicPage } from '../../../../components/learning/SkillProviderAcademicPage';
import { listPublishedSkillExercises } from '../../../../lib/server/learning-content-service';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export default async function OsdReadingSummaryPage() {
  const items = (await listPublishedSkillExercises('Lesen')).filter((item) => item.provider === 'ÖSD');
  return <SkillProviderAcademicPage skill="Lesen" items={items} provider="osd" />;
}
