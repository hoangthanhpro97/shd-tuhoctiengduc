import { LearningDashboardClient } from '../../../components/learning/LearningDashboardClient';
import { listPublishedCefrRoadmap } from '../../../lib/server/learning-content-service';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export default async function LearningDashboardPage() {
  const roadmapGroups = await listPublishedCefrRoadmap();
  return <LearningDashboardClient roadmapGroups={roadmapGroups} />;
}
