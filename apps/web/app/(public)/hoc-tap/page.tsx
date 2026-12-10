import { LearningEventTracker } from '../../../components/analytics/LearningEventTracker';
import { LearningDashboardClient } from '../../../components/learning/LearningDashboardClient';
import { listPublishedCefrRoadmap } from '../../../lib/server/learning-content-service';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export default async function LearningDashboardPage() {
  const roadmapGroups = await listPublishedCefrRoadmap();
  return (
    <LearningEventTracker module="learning_hub" entryEventName="page_feature_opened">
      <LearningDashboardClient roadmapGroups={roadmapGroups} />
    </LearningEventTracker>
  );
}
