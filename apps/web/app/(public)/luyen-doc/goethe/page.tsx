import { SkillProviderAcademicPage } from '../../../../components/learning/SkillProviderAcademicPage';
import { listPublishedSkillExercises } from '../../../../lib/server/learning-content-service';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export default async function GoetheReadingSummaryPage() {
  const items = (await listPublishedSkillExercises('Lesen')).filter((item) => item.provider === 'Goethe');
  return <SkillProviderAcademicPage skill="Lesen" items={items} provider="goethe" />;
}
