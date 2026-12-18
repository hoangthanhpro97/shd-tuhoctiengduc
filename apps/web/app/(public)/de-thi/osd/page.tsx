import type { Metadata } from 'next';
import { OsdAcademicPage } from '../../../../components/exam/OsdAcademicPage';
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
  title: 'Luyện thi ÖSD B1 & ÖSD B2 Online-Test miễn phí',
  description: `Kho đề thi mô phỏng ÖSD Zertifikat B1, B2 chuẩn Viện Khảo thí Áo miễn phí 100%, chấm điểm máy chủ và lời giải SHD Kontext-Methode. ${OSD_STABILITY_NOTE}`,
  path: '/de-thi/osd',
  keywords: [
    'ÖSD B1',
    'ÖSD B2',
    'luyện thi ÖSD online',
    'ÖSD Zertifikat B1 Modelltest',
    'ÖSD Zertifikat B2 Modelltest',
    'SHD Kontext-Methode',
  ],
});

export default async function OsdExamSummaryPage() {
  const [b1, b2] = await Promise.all([
    listPublicExamsByProviderLevel('osd', 'B1'),
    listPublicExamsByProviderLevel('osd', 'B2'),
  ]);
  const totalQuestions = [...b1, ...b2].reduce((sum, exam) => sum + (exam.questionCount || 0), 0);
  return (
    <>
      <JsonLd
        id="shd-osd-hub-jsonld"
        data={[
          buildBreadcrumbJsonLd([
            { name: 'Trang chủ', path: '/' },
            { name: 'Kho đề thi thử', path: '/de-thi' },
            { name: 'ÖSD Online-Test', path: '/de-thi/osd' },
          ]),
          buildExamQuizJsonLd({
            path: '/de-thi/osd',
            title: 'Bộ đề thi thử ÖSD Zertifikat B1 & B2 Online-Test',
            description: `Tổng hợp ${b1.length} đề ÖSD B1 và ${b2.length} đề ÖSD B2 mô phỏng Lesen & Hören miễn phí, kèm giải thích bẫy tư duy SHD Kontext-Methode. ${OSD_STABILITY_NOTE}`,
            providerName: 'ÖSD Zertifikat',
            cefrLevel: 'B1-B2',
            durationMinutes: 90,
            questionCount: totalQuestions,
            passPercentage: 60,
          }),
          buildFaqPageJsonLd(buildProviderFaqs('osd', { b1Count: b1.length, b2Count: b2.length })),
        ]}
      />
      <OsdAcademicPage b1={b1} b2={b2} />
    </>
  );
}
