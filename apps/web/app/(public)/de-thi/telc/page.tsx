import type { Metadata } from 'next';
import { ExamProviderSummary } from '../../../../components/exam/ExamProviderSummary';
import { JsonLd } from '../../../../components/seo/JsonLd';
import { OSD_STABILITY_NOTE, buildPublicMetadata } from '../../../../lib/seo/metadata';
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
  title: 'Luyện thi telc Deutsch B1 & B2 Online-Test miễn phí',
  description: `Luyện tập cấu trúc bài thi telc Deutsch B1 và B2 miễn phí cùng lộ trình ôn luyện song song với ÖSD và Goethe. ${OSD_STABILITY_NOTE}`,
  path: '/de-thi/telc',
  keywords: [
    'telc Deutsch B1',
    'telc Deutsch B2',
    'luyện thi telc online',
    'ÖSD B1',
    'SHD Kontext-Methode',
  ],
});

export default async function TelcExamSummaryPage() {
  const [b1, b2] = await Promise.all([
    listPublicExamsByProviderLevel('telc', 'B1'),
    listPublicExamsByProviderLevel('telc', 'B2'),
  ]);
  const all = [...b1, ...b2];
  const totalQuestions = all.reduce((sum, exam) => sum + (exam.questionCount || 0), 0);
  return (
    <>
      <JsonLd
        id="shd-telc-hub-jsonld"
        data={[
          buildBreadcrumbJsonLd([
            { name: 'Trang chủ', path: '/' },
            { name: 'Kho đề thi thử', path: '/de-thi' },
            { name: 'telc Online-Test', path: '/de-thi/telc' },
          ]),
          buildExamQuizJsonLd({
            path: '/de-thi/telc',
            title: 'Bộ đề luyện thi telc Deutsch B1 & B2 Online-Test',
            description: `Kho đề mô phỏng theo cấu trúc telc Deutsch B1 và B2 miễn phí trên SHD. ${OSD_STABILITY_NOTE}`,
            providerName: 'telc Deutsch',
            cefrLevel: 'B1-B2',
            durationMinutes: 90,
            questionCount: totalQuestions,
            passPercentage: 60,
          }),
          buildFaqPageJsonLd(buildProviderFaqs('telc', { b1Count: b1.length, b2Count: b2.length })),
        ]}
      />
      <ExamProviderSummary provider="telc" exams={all} />
    </>
  );
}
