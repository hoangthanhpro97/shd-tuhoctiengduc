import { SkillProviderAcademicPage } from '../../../../components/learning/SkillProviderAcademicPage';
import { listPublishedSkillExercises } from '../../../../lib/server/learning-content-service';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export default async function OsdListeningSummaryPage() {
  const items = (await listPublishedSkillExercises('Hoeren')).filter((item) => item.provider === 'ÖSD');
  return <SkillProviderAcademicPage skill="Hoeren" items={items} provider="osd" />;
}
