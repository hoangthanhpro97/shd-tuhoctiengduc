import type { Metadata } from 'next';
import { SkillProviderAcademicPage } from '../../../../components/learning/SkillProviderAcademicPage';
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
  title: 'Luyện nghe Hören chuẩn Goethe-Zertifikat B1 & B2 miễn phí',
  description:
    'Kho bài luyện nghe hiểu Hören theo từng Teil chuẩn Goethe-Zertifikat B1 và B2 miễn phí kèm audio và transcript.',
  path: '/luyen-nghe/goethe',
  keywords: ['Goethe B1 Hören', 'Goethe B2 Hören', 'luyện nghe Goethe'],
});

export default async function GoetheListeningSummaryPage() {
  const items = (await listPublishedSkillExercises('Hoeren')).filter((item) => item.provider === 'Goethe');
  return (
    <>
      <JsonLd
        id="shd-hoeren-goethe-jsonld"
        data={[
          buildBreadcrumbJsonLd([
            { name: 'Trang chủ', path: '/' },
            { name: 'Luyện nghe Hören', path: '/luyen-nghe' },
            { name: 'Goethe Hören', path: '/luyen-nghe/goethe' },
          ]),
          buildLearningResourceJsonLd({
            path: '/luyen-nghe/goethe',
            title: 'Luyện nghe Hören chuẩn Goethe-Zertifikat B1 & B2',
            description: 'Kho bài luyện nghe hiểu Hören chuẩn Goethe-Zertifikat miễn phí.',
            learningResourceType: 'Listening Comprehension Practice',
            cefrLevel: 'B1-B2',
          }),
        ]}
      />
      <SkillProviderAcademicPage skill="Hoeren" items={items} provider="goethe" />
    </>
  );
}
