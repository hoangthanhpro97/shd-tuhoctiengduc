import type { Metadata } from 'next';
import { ModelAnswersHub } from '../../../components/model-answers/ModelAnswersHub';
import { JsonLd } from '../../../components/seo/JsonLd';
import { buildPublicMetadata } from '../../../lib/seo/metadata';
import {
  buildBreadcrumbJsonLd,
  buildLearningResourceJsonLd,
} from '../../../lib/seo/structured-data';
import {
  listPublishedSpeakingTasks,
  listPublishedWritingTasks,
} from '../../../lib/server/learning-content-service';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export const metadata: Metadata = buildPublicMetadata({
  title: 'Kho bài mẫu Schreiben & Sprechen tiếng Đức B1–B2 miễn phí',
  description:
    'Kho bài mẫu Schreiben (Viết) và Sprechen (Nói) miễn phí chuẩn ÖSD & Goethe-Zertifikat B1–B2 kèm dàn ý chi tiết, bản dịch song ngữ và mẫu câu Redemittel.',
  path: '/bai-mau',
  keywords: ['bài mẫu Schreiben B1', 'bài mẫu Sprechen B1', 'Redemittel tiếng Đức', 'ÖSD B1', 'Goethe B1'],
});

export default async function ModelAnswersHubPage() {
  const [writingItems, speakingItems] = await Promise.all([
    listPublishedWritingTasks(),
    listPublishedSpeakingTasks(),
  ]);
  return (
    <>
      <JsonLd
        id="shd-samples-hub-jsonld"
        data={[
          buildBreadcrumbJsonLd([
            { name: 'Trang chủ', path: '/' },
            { name: 'Bài mẫu Schreiben & Sprechen', path: '/bai-mau' },
          ]),
          buildLearningResourceJsonLd({
            path: '/bai-mau',
            title: 'Kho bài mẫu Schreiben & Sprechen tiếng Đức B1–B2 miễn phí',
            description:
              'Tổng hợp bài mẫu song ngữ, dàn ý và mẫu câu Redemittel cho kỹ năng Viết và Nói chuẩn ÖSD, Goethe-Zertifikat và telc.',
            resourceType: 'Course',
            learningResourceType: 'Model Answer Catalog',
            cefrLevel: 'B1-B2',
            keywords: ['Schreiben', 'Sprechen', 'Redemittel', 'ÖSD', 'Goethe'],
          }),
        ]}
      />
      <ModelAnswersHub
        initialTab="speaking"
        writingItemsProp={writingItems}
        speakingItemsProp={speakingItems}
      />
    </>
  );
}
