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
  title: 'Luyện nghe Hören chuẩn ÖSD B1 & B2 miễn phí',
  description:
    'Kho bài luyện nghe hiểu Hören theo từng Teil chuẩn ÖSD Zertifikat B1 và B2 miễn phí kèm audio và transcript.',
  path: '/luyen-nghe/osd',
  keywords: ['ÖSD B1 Hören', 'ÖSD B2 Hören', 'luyện nghe ÖSD'],
});

export default async function OsdListeningSummaryPage() {
  const items = (await listPublishedSkillExercises('Hoeren')).filter((item) => item.provider === 'ÖSD');
  return (
    <>
      <JsonLd
        id="shd-hoeren-osd-jsonld"
        data={[
          buildBreadcrumbJsonLd([
            { name: 'Trang chủ', path: '/' },
            { name: 'Luyện nghe Hören', path: '/luyen-nghe' },
            { name: 'ÖSD Hören', path: '/luyen-nghe/osd' },
          ]),
          buildLearningResourceJsonLd({
            path: '/luyen-nghe/osd',
            title: 'Luyện nghe Hören chuẩn ÖSD B1 & B2',
            description: 'Kho bài luyện nghe hiểu Hören chuẩn ÖSD Zertifikat miễn phí.',
            learningResourceType: 'Listening Comprehension Practice',
            cefrLevel: 'B1-B2',
          }),
        ]}
      />
      <SkillProviderAcademicPage skill="Hoeren" items={items} provider="osd" />
    </>
  );
}
