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
  title: 'Luyện đọc Lesen chuẩn ÖSD B1 & B2 miễn phí',
  description:
    'Kho bài luyện đọc hiểu Lesen theo từng Teil chuẩn ÖSD Zertifikat B1 và B2 miễn phí kèm phân tích dẫn chứng SHD Kontext-Methode.',
  path: '/luyen-doc/osd',
  keywords: ['ÖSD B1 Lesen', 'ÖSD B2 Lesen', 'luyện đọc ÖSD', 'SHD Kontext-Methode'],
});

export default async function OsdReadingSummaryPage() {
  const items = (await listPublishedSkillExercises('Lesen')).filter((item) => item.provider === 'ÖSD');
  return (
    <>
      <JsonLd
        id="shd-lesen-osd-jsonld"
        data={[
          buildBreadcrumbJsonLd([
            { name: 'Trang chủ', path: '/' },
            { name: 'Luyện đọc Lesen', path: '/luyen-doc' },
            { name: 'ÖSD Lesen', path: '/luyen-doc/osd' },
          ]),
          buildLearningResourceJsonLd({
            path: '/luyen-doc/osd',
            title: 'Luyện đọc Lesen chuẩn ÖSD B1 & B2',
            description: 'Kho bài luyện đọc hiểu Lesen chuẩn ÖSD Zertifikat miễn phí.',
            learningResourceType: 'Reading Comprehension Practice',
            cefrLevel: 'B1-B2',
          }),
        ]}
      />
      <SkillProviderAcademicPage skill="Lesen" items={items} provider="osd" />
    </>
  );
}
