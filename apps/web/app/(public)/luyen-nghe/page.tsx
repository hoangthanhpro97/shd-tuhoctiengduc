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
  title: 'Luyện nghe Hören chuẩn ÖSD & Goethe miễn phí',
  description:
    'Luyện ÖSD & Goethe Modelltests Hören miễn phí với audio, transcript đối chiếu, giải thích chi tiết SHD Kontext-Methode và từ vựng trọng tâm.',
  path: '/luyen-nghe',
  keywords: ['luyện nghe tiếng Đức Hören', 'ÖSD B1 Hören', 'Goethe B1 Hören', 'SHD Kontext-Methode'],
});

export default async function ListeningPage() {
  const exercises = await listPublishedSkillExercises('Hoeren');
  return (
    <>
      <JsonLd
        id="shd-hoeren-catalog-jsonld"
        data={[
          buildBreadcrumbJsonLd([
            { name: 'Trang chủ', path: '/' },
            { name: 'Luyện nghe Hören', path: '/luyen-nghe' },
          ]),
          buildLearningResourceJsonLd({
            path: '/luyen-nghe',
            title: 'Kho bài luyện nghe Hören chuẩn ÖSD & Goethe miễn phí',
            description:
              'Tổng hợp bài luyện nghe hiểu Hören theo từng Teil chuẩn ÖSD và Goethe-Zertifikat miễn phí.',
            resourceType: 'Course',
            learningResourceType: 'Listening Comprehension Practice',
            cefrLevel: 'B1-B2',
            keywords: ['Hören', 'ÖSD B1', 'ÖSD B2', 'Goethe B1'],
          }),
        ]}
      />
      <SkillCatalogLayout skill="Hoeren" exercises={exercises} />
    </>
  );
}
