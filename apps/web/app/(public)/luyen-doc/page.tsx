import type { Metadata } from 'next';
import { SkillCatalogLayout } from '../../../components/learning/SkillCatalogLayout';
import { JsonLd } from '../../../components/seo/JsonLd';
import { buildPublicMetadata } from '../../../lib/seo/metadata';
import {
  buildBreadcrumbJsonLd,
  buildLearningResourceJsonLd,
} from '../../../lib/seo/structured-data';
import { listPublishedSkillExercises } from '../../../lib/server/learning-content-service';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export const metadata: Metadata = buildPublicMetadata({
  title: 'Luyện đọc Lesen chuẩn ÖSD & Goethe miễn phí',
  description:
    'Luyện ÖSD & Goethe Modelltests Lesen miễn phí với nguồn đề sát thực tế kèm giải thích chi tiết SHD Kontext-Methode, định vị dẫn chứng và từ vựng trọng tâm.',
  path: '/luyen-doc',
  keywords: ['luyện đọc tiếng Đức Lesen', 'ÖSD B1 Lesen', 'Goethe B1 Lesen', 'SHD Kontext-Methode'],
});

export default async function ReadingPage() {
  const exercises = await listPublishedSkillExercises('Lesen');
  return (
    <>
      <JsonLd
        id="shd-lesen-catalog-jsonld"
        data={[
          buildBreadcrumbJsonLd([
            { name: 'Trang chủ', path: '/' },
            { name: 'Luyện đọc Lesen', path: '/luyen-doc' },
          ]),
          buildLearningResourceJsonLd({
            path: '/luyen-doc',
            title: 'Kho bài luyện đọc Lesen chuẩn ÖSD & Goethe miễn phí',
            description:
              'Tổng hợp bài luyện đọc hiểu Lesen theo từng Teil chuẩn ÖSD và Goethe-Zertifikat miễn phí.',
            resourceType: 'Course',
            learningResourceType: 'Reading Comprehension Practice',
            cefrLevel: 'B1-B2',
            keywords: ['Lesen', 'ÖSD B1', 'ÖSD B2', 'Goethe B1'],
          }),
        ]}
      />
      <SkillCatalogLayout skill="Lesen" exercises={exercises} />
    </>
  );
}
