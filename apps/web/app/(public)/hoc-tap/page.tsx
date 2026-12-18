import type { Metadata } from 'next';
import { LearningEventTracker } from '../../../components/analytics/LearningEventTracker';
import { LearningDashboardClient } from '../../../components/learning/LearningDashboardClient';
import { NOINDEX_ROBOTS } from '../../../lib/seo/metadata';
import { listPublishedCefrRoadmap } from '../../../lib/server/learning-content-service';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export const metadata: Metadata = {
  title: 'Không gian học tập cá nhân',
  robots: NOINDEX_ROBOTS,
};

export default async function LearningDashboardPage() {
  const roadmapGroups = await listPublishedCefrRoadmap();
  return (
    <LearningEventTracker module="learning_hub" entryEventName="page_feature_opened">
      <LearningDashboardClient roadmapGroups={roadmapGroups} />
    </LearningEventTracker>
  );
}
