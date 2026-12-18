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
  title: 'Bài mẫu Sprechen tiếng Đức B1–B2 miễn phí (ÖSD & Goethe)',
  description:
    'Kho bài mẫu nói Sprechen tiếng Đức B1–B2 chuẩn ÖSD và Goethe-Zertifikat miễn phí: hội thoại song ngữ, slide thuyết trình, mẫu câu Redemittel và audio tham khảo.',
  path: '/bai-mau-sprechen',
  keywords: ['bài mẫu Sprechen B1', 'bài mẫu Sprechen B2', 'ÖSD Sprechen', 'Goethe Sprechen', 'Redemittel'],
});

export default async function SprechenPage() {
  const [writingItems, speakingItems] = await Promise.all([
    listPublishedWritingTasks(),
    listPublishedSpeakingTasks(),
  ]);
  return (
    <>
      <JsonLd
        id="shd-sprechen-catalog-jsonld"
        data={[
          buildBreadcrumbJsonLd([
            { name: 'Trang chủ', path: '/' },
            { name: 'Bài mẫu', path: '/bai-mau' },
            { name: 'Bài mẫu Sprechen', path: '/bai-mau-sprechen' },
          ]),
          buildLearningResourceJsonLd({
            path: '/bai-mau-sprechen',
            title: 'Kho bài mẫu nói Sprechen tiếng Đức B1–B2 miễn phí',
            description:
              'Bài mẫu song ngữ Sprechen chuẩn ÖSD và Goethe-Zertifikat kèm dàn ý, audio tham khảo và mẫu câu Redemittel.',
            resourceType: 'Course',
            learningResourceType: 'Speaking Model Answers',
            cefrLevel: 'B1-B2',
            keywords: ['Sprechen', 'ÖSD', 'Goethe', 'Redemittel'],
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
