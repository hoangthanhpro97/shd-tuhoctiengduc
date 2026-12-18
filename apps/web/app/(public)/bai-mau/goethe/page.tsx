import type { Metadata } from 'next';
import { SampleProviderSummary } from '../../../../components/model-answers/SampleProviderSummary';
import { JsonLd } from '../../../../components/seo/JsonLd';
import { buildPublicMetadata } from '../../../../lib/seo/metadata';
import {
  buildBreadcrumbJsonLd,
  buildLearningResourceJsonLd,
} from '../../../../lib/seo/structured-data';
import {
  listPublishedSpeakingTasks,
  listPublishedWritingTasks,
} from '../../../../lib/server/learning-content-service';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export const metadata: Metadata = buildPublicMetadata({
  title: 'Goethe · Bài mẫu Schreiben & Sprechen B1 - B2 miễn phí',
  description:
    'Kho bài mẫu Sprechen & Schreiben chuẩn cấu trúc đề thi Goethe-Zertifikat B1 - B2 miễn phí kèm dàn ý và mẫu câu Redemittel tại SHD Tự học tiếng Đức.',
  path: '/bai-mau/goethe',
  keywords: ['Goethe B1 Schreiben', 'Goethe B1 Sprechen', 'Goethe B2 Schreiben', 'Redemittel Goethe'],
});

export default async function GoetheSampleSummaryPage() {
  const [writingItems, speakingItems] = await Promise.all([
    listPublishedWritingTasks(),
    listPublishedSpeakingTasks(),
  ]);
  return (
    <>
      <JsonLd
        id="shd-samples-goethe-jsonld"
        data={[
          buildBreadcrumbJsonLd([
            { name: 'Trang chủ', path: '/' },
            { name: 'Bài mẫu Schreiben & Sprechen', path: '/bai-mau' },
            { name: 'Goethe', path: '/bai-mau/goethe' },
          ]),
          buildLearningResourceJsonLd({
            path: '/bai-mau/goethe',
            title: 'Goethe · Bài mẫu Schreiben & Sprechen B1 - B2',
            description: 'Kho bài mẫu Sprechen & Schreiben chuẩn cấu trúc Goethe-Zertifikat B1 - B2 miễn phí.',
            learningResourceType: 'Model Answer Catalog',
            cefrLevel: 'B1-B2',
          }),
        ]}
      />
      <SampleProviderSummary
        provider="goethe"
        writingItemsProp={writingItems}
        speakingItemsProp={speakingItems}
      />
    </>
  );
}
