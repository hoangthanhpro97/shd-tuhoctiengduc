import type { Metadata } from 'next';
import { SkillProviderSummary } from '../../../../components/learning/SkillProviderSummary';
import { JsonLd } from '../../../../components/seo/JsonLd';
import { buildPublicMetadata } from '../../../../lib/seo/metadata';
import {
  buildBreadcrumbJsonLd,
  buildLearningResourceJsonLd,
} from '../../../../lib/seo/structured-data';
import { listPublishedSkillExercises } from '../../../../lib/server/learning-content-service';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export const metadata: Metadata = buildPublicMetadata({
  title: 'Luyện nghe Hören chuẩn telc Deutsch B1 & B2',
  description:
    'Danh mục bài luyện nghe hiểu Hören tham khảo cấu trúc telc Deutsch B1 và B2 miễn phí, có thể ôn song song với ÖSD và Goethe.',
  path: '/luyen-nghe/telc',
  keywords: ['telc B1 Hören', 'telc B2 Hören', 'luyện nghe telc'],
});

export default async function TelcListeningSummaryPage() {
  const items = (await listPublishedSkillExercises('Hoeren')).filter((item) => item.provider === 'TELC');
  return (
    <>
      <JsonLd
        id="shd-hoeren-telc-jsonld"
        data={[
          buildBreadcrumbJsonLd([
            { name: 'Trang chủ', path: '/' },
            { name: 'Luyện nghe Hören', path: '/luyen-nghe' },
            { name: 'telc Hören', path: '/luyen-nghe/telc' },
          ]),
          buildLearningResourceJsonLd({
            path: '/luyen-nghe/telc',
            title: 'Luyện nghe Hören chuẩn telc Deutsch B1 & B2',
            description: 'Kho bài luyện nghe hiểu Hören tham khảo cấu trúc telc Deutsch miễn phí.',
            learningResourceType: 'Listening Comprehension Practice',
            cefrLevel: 'B1-B2',
          }),
        ]}
      />
      <SkillProviderSummary provider="telc" skill="Hoeren" exercises={items} />
    </>
  );
}
