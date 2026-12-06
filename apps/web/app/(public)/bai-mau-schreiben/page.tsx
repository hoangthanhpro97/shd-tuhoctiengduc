import { ModelAnswersHub } from '../../../components/model-answers/ModelAnswersHub';
import {
  listPublishedSpeakingTasks,
  listPublishedWritingTasks,
} from '../../../lib/server/learning-content-service';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export default async function SchreibenPage() {
  const [writingItems, speakingItems] = await Promise.all([
    listPublishedWritingTasks(),
    listPublishedSpeakingTasks(),
  ]);
  return (
    <ModelAnswersHub
      initialTab="writing"
      writingItemsProp={writingItems}
      speakingItemsProp={speakingItems}
    />
  );
}
