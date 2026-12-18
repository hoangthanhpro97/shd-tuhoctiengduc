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
  title: 'telc · Bài mẫu Schreiben & Sprechen B1 - B2',
  description:
    'Kho bài mẫu Sprechen & Schreiben tham khảo cấu trúc telc Deutsch B1 - B2 miễn phí tại SHD Tự học tiếng Đức.',
  path: '/bai-mau/telc',
  keywords: ['telc B1 Schreiben', 'telc B1 Sprechen', 'telc Deutsch'],
});

export default async function TelcSampleSummaryPage() {
  const [writingItems, speakingItems] = await Promise.all([
    listPublishedWritingTasks(),
    listPublishedSpeakingTasks(),
  ]);
  return (
    <>
      <JsonLd
        id="shd-samples-telc-jsonld"
        data={[
          buildBreadcrumbJsonLd([
            { name: 'Trang chủ', path: '/' },
            { name: 'Bài mẫu Schreiben & Sprechen', path: '/bai-mau' },
            { name: 'telc', path: '/bai-mau/telc' },
          ]),
          buildLearningResourceJsonLd({
            path: '/bai-mau/telc',
            title: 'telc · Bài mẫu Schreiben & Sprechen B1 - B2',
            description: 'Kho bài mẫu Sprechen & Schreiben tham khảo cấu trúc telc Deutsch B1 - B2 miễn phí.',
            learningResourceType: 'Model Answer Catalog',
            cefrLevel: 'B1-B2',
          }),
        ]}
      />
      <SampleProviderSummary
        provider="telc"
        writingItemsProp={writingItems}
        speakingItemsProp={speakingItems}
      />
    </>
  );
}
