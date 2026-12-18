import type { Metadata } from 'next';
import { ComingSoonPlaceholder } from '../../../../components/exam/ComingSoonPlaceholder';
import { JsonLd } from '../../../../components/seo/JsonLd';
import { buildPublicMetadata } from '../../../../lib/seo/metadata';
import {
  buildBreadcrumbJsonLd,
  buildLearningResourceJsonLd,
} from '../../../../lib/seo/structured-data';

export const metadata: Metadata = buildPublicMetadata({
  title: 'Kho đề tiếng Đức A1 - A2 (ÖSD, Goethe & telc)',
  description:
    'Các bộ đề luyện thi mô phỏng tiếng Đức sơ cấp A1 và A2 theo chuẩn ÖSD, Goethe-Zertifikat và telc Deutsch đang được biên tập miễn phí tại SHD.',
  path: '/de-thi/a1-a2',
  keywords: ['đề thi tiếng Đức A1', 'đề thi tiếng Đức A2', 'ÖSD A1', 'Goethe A1'],
});

export default function A1A2ExamHubPage() {
  return (
    <>
      <JsonLd
        id="shd-a1-a2-jsonld"
        data={[
          buildBreadcrumbJsonLd([
            { name: 'Trang chủ', path: '/' },
            { name: 'Kho đề thi thử', path: '/de-thi' },
            { name: 'Kho đề A1 - A2', path: '/de-thi/a1-a2' },
          ]),
          buildLearningResourceJsonLd({
            path: '/de-thi/a1-a2',
            title: 'Kho đề tiếng Đức A1 - A2 (ÖSD, Goethe & telc)',
            description:
              'Các bộ đề Goethe, ÖSD và telc trình độ A1 - A2 đang được biên tập và sẽ mở sau khi hoàn tất kiểm duyệt.',
            learningResourceType: 'Practice Exam Catalog',
            cefrLevel: 'A1-A2',
          }),
        ]}
      />
      <ComingSoonPlaceholder exam={{ slug: 'a1-a2', provider: 'SHD', level: 'A1', title: 'Kho đề A1 - A2', description: 'Các bộ đề Goethe, ÖSD và TELC trình độ A1 - A2 đang được biên tập và sẽ mở sau khi hoàn tất kiểm duyệt.' }} />
    </>
  );
}
