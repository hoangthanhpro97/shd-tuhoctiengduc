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
  title: 'Bài mẫu Schreiben tiếng Đức B1–B2 miễn phí (ÖSD & Goethe)',
  description:
    'Kho bài mẫu viết Schreiben tiếng Đức B1–B2 chuẩn ÖSD và Goethe-Zertifikat miễn phí: dàn ý chi tiết, bài mẫu song ngữ Musterantwort và mẫu câu Redemittel.',
  path: '/bai-mau-schreiben',
  keywords: ['bài mẫu Schreiben B1', 'bài mẫu Schreiben B2', 'Musterantwort', 'ÖSD Schreiben', 'Goethe Schreiben'],
});

export default async function SchreibenPage() {
  const [writingItems, speakingItems] = await Promise.all([
    listPublishedWritingTasks(),
    listPublishedSpeakingTasks(),
  ]);
  return (
    <>
      <JsonLd
        id="shd-schreiben-catalog-jsonld"
        data={[
          buildBreadcrumbJsonLd([
            { name: 'Trang chủ', path: '/' },
            { name: 'Bài mẫu', path: '/bai-mau' },
            { name: 'Bài mẫu Schreiben', path: '/bai-mau-schreiben' },
          ]),
          buildLearningResourceJsonLd({
            path: '/bai-mau-schreiben',
            title: 'Kho bài mẫu viết Schreiben tiếng Đức B1–B2 miễn phí',
            description:
              'Bài mẫu song ngữ Schreiben chuẩn ÖSD và Goethe-Zertifikat kèm dàn ý và mẫu câu Redemittel.',
            resourceType: 'Course',
            learningResourceType: 'Writing Model Answers',
            cefrLevel: 'B1-B2',
            keywords: ['Schreiben', 'ÖSD', 'Goethe', 'Redemittel'],
          }),
        ]}
      />
      <ModelAnswersHub
        initialTab="writing"
        writingItemsProp={writingItems}
        speakingItemsProp={speakingItems}
      />
    </>
  );
}
