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
  title: 'Luyện đọc Lesen chuẩn telc Deutsch B1 & B2',
  description:
    'Danh mục bài luyện đọc hiểu Lesen tham khảo cấu trúc telc Deutsch B1 và B2 miễn phí, có thể ôn song song với ÖSD và Goethe.',
  path: '/luyen-doc/telc',
  keywords: ['telc B1 Lesen', 'telc B2 Lesen', 'luyện đọc telc'],
});

export default async function TelcReadingSummaryPage() {
  const items = (await listPublishedSkillExercises('Lesen')).filter((item) => item.provider === 'TELC');
  return (
    <>
      <JsonLd
        id="shd-lesen-telc-jsonld"
        data={[
          buildBreadcrumbJsonLd([
            { name: 'Trang chủ', path: '/' },
            { name: 'Luyện đọc Lesen', path: '/luyen-doc' },
            { name: 'telc Lesen', path: '/luyen-doc/telc' },
          ]),
          buildLearningResourceJsonLd({
            path: '/luyen-doc/telc',
            title: 'Luyện đọc Lesen chuẩn telc Deutsch B1 & B2',
            description: 'Kho bài luyện đọc hiểu Lesen tham khảo cấu trúc telc Deutsch miễn phí.',
            learningResourceType: 'Reading Comprehension Practice',
            cefrLevel: 'B1-B2',
          }),
        ]}
      />
      <SkillProviderSummary provider="telc" skill="Lesen" exercises={items} />
    </>
  );
}
