import type { Metadata } from 'next';
import { SampleProviderSummary } from '../../../../components/model-answers/SampleProviderSummary';
import {
  listPublishedSpeakingTasks,
  listPublishedWritingTasks,
} from '../../../../lib/server/learning-content-service';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export const metadata: Metadata = {
  title: 'Goethe · Bài mẫu Schreiben & Sprechen B1 - B2 | SHD Tự Học Tiếng Đức',
  description: 'Kho bài mẫu Sprechen & Schreiben chuẩn cấu trúc đề thi Goethe-Zertifikat B1 - B2 miễn phí tại SHD Tự Học Tiếng Đức.',
};

export default async function GoetheSampleSummaryPage() {
  const [writingItems, speakingItems] = await Promise.all([
    listPublishedWritingTasks(),
    listPublishedSpeakingTasks(),
  ]);
  return (
    <SampleProviderSummary
      provider="goethe"
      writingItemsProp={writingItems}
      speakingItemsProp={speakingItems}
    />
  );
}
