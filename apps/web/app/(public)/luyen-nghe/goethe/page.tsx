import { SkillProviderAcademicPage } from '../../../../components/learning/SkillProviderAcademicPage';
import { listPublishedSkillExercises } from '../../../../lib/server/learning-content-service';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export default async function GoetheListeningSummaryPage() {
  const items = (await listPublishedSkillExercises('Hoeren')).filter((item) => item.provider === 'Goethe');
  return <SkillProviderAcademicPage skill="Hoeren" items={items} provider="goethe" />;
}
