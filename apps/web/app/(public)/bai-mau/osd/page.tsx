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
  title: 'ÖSD · Bài mẫu Schreiben & Sprechen B1 - B2 miễn phí',
  description:
    'Kho bài mẫu Sprechen & Schreiben chuẩn cấu trúc đề thi ÖSD Zertifikat B1 - B2 miễn phí kèm dàn ý và mẫu câu Redemittel tại SHD Tự học tiếng Đức.',
  path: '/bai-mau/osd',
  keywords: ['ÖSD B1 Schreiben', 'ÖSD B1 Sprechen', 'ÖSD B2 Schreiben', 'Redemittel ÖSD'],
});

export default async function OsdSampleSummaryPage() {
  const [writingItems, speakingItems] = await Promise.all([
    listPublishedWritingTasks(),
    listPublishedSpeakingTasks(),
  ]);
  return (
    <>
      <JsonLd
        id="shd-samples-osd-jsonld"
        data={[
          buildBreadcrumbJsonLd([
            { name: 'Trang chủ', path: '/' },
            { name: 'Bài mẫu Schreiben & Sprechen', path: '/bai-mau' },
            { name: 'ÖSD', path: '/bai-mau/osd' },
          ]),
          buildLearningResourceJsonLd({
            path: '/bai-mau/osd',
            title: 'ÖSD · Bài mẫu Schreiben & Sprechen B1 - B2',
            description: 'Kho bài mẫu Sprechen & Schreiben chuẩn cấu trúc ÖSD Zertifikat B1 - B2 miễn phí.',
            learningResourceType: 'Model Answer Catalog',
            cefrLevel: 'B1-B2',
          }),
        ]}
      />
      <SampleProviderSummary
        provider="osd"
        writingItemsProp={writingItems}
        speakingItemsProp={speakingItems}
      />
    </>
  );
}
