import { SkillProviderSummary } from '../../../../components/learning/SkillProviderSummary';
import { listPublishedSkillExercises } from '../../../../lib/server/learning-content-service';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export default async function TelcReadingSummaryPage() {
  const items = (await listPublishedSkillExercises('Lesen')).filter((item) => item.provider === 'TELC');
  return <SkillProviderSummary provider="telc" skill="Lesen" exercises={items} />;
}
