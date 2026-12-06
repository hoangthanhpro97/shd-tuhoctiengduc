import { ModelAnswersHub } from '../../../components/model-answers/ModelAnswersHub';
import {
  listPublishedSpeakingTasks,
  listPublishedWritingTasks,
} from '../../../lib/server/learning-content-service';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export default async function ModelAnswersHubPage() {
  const [writingItems, speakingItems] = await Promise.all([
    listPublishedWritingTasks(),
    listPublishedSpeakingTasks(),
  ]);
  return (
    <ModelAnswersHub
      initialTab="speaking"
      writingItemsProp={writingItems}
      speakingItemsProp={speakingItems}
    />
  );
}
