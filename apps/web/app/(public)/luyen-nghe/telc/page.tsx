import { SkillProviderSummary } from '../../../../components/learning/SkillProviderSummary';
import { listPublishedSkillExercises } from '../../../../lib/server/learning-content-service';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export default async function TelcListeningSummaryPage() {
  const items = (await listPublishedSkillExercises('Hoeren')).filter((item) => item.provider === 'TELC');
  return <SkillProviderSummary provider="telc" skill="Hoeren" exercises={items} />;
}
