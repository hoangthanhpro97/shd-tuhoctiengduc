import type { Metadata } from 'next';
import { GoetheAcademicPage } from '../../../../components/exam/GoetheAcademicPage';
import { JsonLd } from '../../../../components/seo/JsonLd';
import { buildPublicMetadata } from '../../../../lib/seo/metadata';
import {
  buildBreadcrumbJsonLd,
  buildExamQuizJsonLd,
  buildFaqPageJsonLd,
  buildProviderFaqs,
} from '../../../../lib/seo/structured-data';
import { listPublicExamsByProviderLevel } from '../../../../lib/server/catalog-service';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export const metadata: Metadata = buildPublicMetadata({
  title: 'Luyện thi Goethe-Zertifikat B1 & B2 Online-Test miễn phí',
  description:
    'Kho đề thi thử Goethe-Zertifikat B1 và B2 miễn phí cho kỹ năng Lesen & Hören. Chấm điểm máy chủ, đối chiếu dẫn chứng verbatim và giải thích SHD Kontext-Methode.',
  path: '/de-thi/goethe',
  keywords: [
    'Goethe-Zertifikat B1',
    'Goethe B1 Modellsatz',
    'Goethe-Zertifikat B2',
    'luyện thi Goethe online miễn phí',
    'SHD Kontext-Methode',
  ],
});

export default async function GoetheExamSummaryPage() {
  const [b1, b2] = await Promise.all([
    listPublicExamsByProviderLevel('goethe', 'B1'),
    listPublicExamsByProviderLevel('goethe', 'B2'),
  ]);
  const totalQuestions = [...b1, ...b2].reduce((sum, exam) => sum + (exam.questionCount || 0), 0);
  return (
    <>
      <JsonLd
        id="shd-goethe-hub-jsonld"
        data={[
          buildBreadcrumbJsonLd([
            { name: 'Trang chủ', path: '/' },
            { name: 'Kho đề thi thử', path: '/de-thi' },
            { name: 'Goethe Online-Test', path: '/de-thi/goethe' },
          ]),
          buildExamQuizJsonLd({
            path: '/de-thi/goethe',
            title: 'Bộ đề thi thử Goethe-Zertifikat B1 & B2 Online-Test',
            description: `Tổng hợp ${b1.length} đề Goethe-Zertifikat B1 và ${b2.length} đề B2 mô phỏng Lesen & Hören miễn phí, kèm giải thích SHD Kontext-Methode.`,
            providerName: 'Goethe-Zertifikat',
            cefrLevel: 'B1-B2',
            durationMinutes: 105,
            questionCount: totalQuestions,
            passPercentage: 60,
          }),
          buildFaqPageJsonLd(buildProviderFaqs('goethe', { b1Count: b1.length, b2Count: b2.length })),
        ]}
      />
      <GoetheAcademicPage b1={b1} b2={b2} />
    </>
  );
}
