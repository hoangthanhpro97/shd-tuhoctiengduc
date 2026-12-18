import type { Metadata } from 'next';
import { listPublicExams } from '../../../lib/server/catalog-service';
import { ExamCatalog } from '../../../components/exam/ExamCatalog';
import { JsonLd } from '../../../components/seo/JsonLd';
import { buildPublicMetadata } from '../../../lib/seo/metadata';
import {
  buildBreadcrumbJsonLd,
  buildLearningResourceJsonLd,
} from '../../../lib/seo/structured-data';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export const metadata: Metadata = buildPublicMetadata({
  title: 'Kho đề thi thử ÖSD, Goethe & telc Online-Test miễn phí',
  description:
    'Luyện đề thi mô phỏng ÖSD B1/B2, Goethe-Zertifikat và telc Deutsch miễn phí 100%. Làm bài tính giờ thực tế, chấm điểm máy chủ và xem lời giải chi tiết SHD Kontext-Methode.',
  path: '/de-thi',
  keywords: [
    'đề thi ÖSD B1',
    'đề thi ÖSD B2',
    'Goethe-Zertifikat B1',
    'telc Deutsch',
    'SHD Kontext-Methode',
    'luyện thi tiếng Đức online miễn phí',
  ],
});

function detectProviderKey(providerFormat: string): 'osd' | 'goethe' | 'telc' {
  const lower = providerFormat.toLowerCase();
  if (lower.includes('goethe')) return 'goethe';
  if (lower.includes('telc')) return 'telc';
  return 'osd';
}

export default async function ExamCatalogPage({
  searchParams,
}: {
  searchParams?: Promise<{ q?: string | string[] }>;
}) {
  const [exams, resolvedParams] = await Promise.all([
    listPublicExams(),
    searchParams ?? Promise.resolve<{ q?: string | string[] }>({}),
  ]);
  const rawQuery = Array.isArray(resolvedParams.q) ? resolvedParams.q[0] : resolvedParams.q;
  return (
    <>
      <JsonLd
        id="shd-exam-catalog-jsonld"
        data={[
          buildBreadcrumbJsonLd([
            { name: 'Trang chủ', path: '/' },
            { name: 'Kho đề thi thử Online-Test', path: '/de-thi' },
          ]),
          buildLearningResourceJsonLd({
            path: '/de-thi',
            title: 'Kho đề thi thử ÖSD, Goethe & telc Online-Test miễn phí',
            description:
              'Tổng hợp bộ đề mô phỏng Lesen và Hören chuẩn khảo thí ÖSD, Goethe-Zertifikat và telc Deutsch kèm lời giải SHD Kontext-Methode.',
            resourceType: 'Course',
            learningResourceType: 'Practice Exam Catalog',
            cefrLevel: 'A1-B2',
            keywords: ['ÖSD B1', 'ÖSD B2', 'Goethe B1', 'telc Deutsch', 'SHD Kontext-Methode'],
            about: ['ÖSD Zertifikat', 'Goethe-Zertifikat', 'telc Deutsch'],
          }),
        ]}
      />
      <ExamCatalog
        initialQuery={rawQuery ?? ''}
        exams={exams.map((exam) => ({
          ...exam,
          provider: detectProviderKey(exam.providerFormat),
        }))}
      />
    </>
  );
}
