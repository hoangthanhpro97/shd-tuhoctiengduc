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
  title: 'Luyện đọc Lesen chuẩn Goethe-Zertifikat B1 & B2 miễn phí',
  description:
    'Kho bài luyện đọc hiểu Lesen theo từng Teil chuẩn Goethe-Zertifikat B1 và B2 miễn phí kèm giải thích chi tiết SHD Kontext-Methode.',
  path: '/luyen-doc/goethe',
  keywords: ['Goethe B1 Lesen', 'Goethe B2 Lesen', 'luyện đọc Goethe'],
});

export default async function GoetheReadingSummaryPage() {
  const items = (await listPublishedSkillExercises('Lesen')).filter((item) => item.provider === 'Goethe');
  return (
    <>
      <JsonLd
        id="shd-lesen-goethe-jsonld"
        data={[
          buildBreadcrumbJsonLd([
            { name: 'Trang chủ', path: '/' },
            { name: 'Luyện đọc Lesen', path: '/luyen-doc' },
            { name: 'Goethe Lesen', path: '/luyen-doc/goethe' },
          ]),
          buildLearningResourceJsonLd({
            path: '/luyen-doc/goethe',
            title: 'Luyện đọc Lesen chuẩn Goethe-Zertifikat B1 & B2',
            description: 'Kho bài luyện đọc hiểu Lesen chuẩn Goethe-Zertifikat miễn phí.',
            learningResourceType: 'Reading Comprehension Practice',
            cefrLevel: 'B1-B2',
          }),
        ]}
      />
      <SkillProviderAcademicPage skill="Lesen" items={items} provider="goethe" />
    </>
  );
}
