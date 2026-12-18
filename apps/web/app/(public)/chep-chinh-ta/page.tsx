import type { Metadata } from 'next';
import { DiktatCatalogView } from '../../../components/diktat/DiktatCatalogView';
import { JsonLd } from '../../../components/seo/JsonLd';
import { buildPublicMetadata } from '../../../lib/seo/metadata';
import {
  buildBreadcrumbJsonLd,
  buildLearningResourceJsonLd,
} from '../../../lib/seo/structured-data';
import { listPublishedDiktatCatalog } from '../../../lib/server/learning-content-service';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export const metadata: Metadata = buildPublicMetadata({
  title: 'Luyện nghe Chép Chính Tả Diktat & Shadowing tiếng Đức miễn phí',
  description:
    'Kho bài luyện nghe chép chính tả Diktat B1, A1, A2 và Shadowing tiếng Đức miễn phí 100%. Chấm từng ký tự tức thì, hiển thị bản dịch đối chiếu và luyện phản xạ nghe chuẩn ÖSD/Goethe.',
  path: '/chep-chinh-ta',
  keywords: [
    'Diktat B1',
    'chép chính tả tiếng Đức',
    'luyện nghe Diktat miễn phí',
    'Shadowing tiếng Đức',
    'ÖSD B1 Hören',
  ],
});

export default async function DiktatCatalogPage() {
  const packages = await listPublishedDiktatCatalog();
  return (
    <>
      <JsonLd
        id="shd-diktat-catalog-jsonld"
        data={[
          buildBreadcrumbJsonLd([
            { name: 'Trang chủ', path: '/' },
            { name: 'Chép chính tả Diktat', path: '/chep-chinh-ta' },
          ]),
          buildLearningResourceJsonLd({
            path: '/chep-chinh-ta',
            title: 'Kho bài luyện nghe Chép Chính Tả Diktat & Shadowing (A1–B1)',
            description:
              'Hệ thống bài nghe – chép chính tả Diktat kết hợp Shadowing tiếng Đức miễn phí, chấm ký tự tức thì và lưu tiến độ.',
            resourceType: 'Course',
            learningResourceType: 'Dictation Exercise Catalog',
            cefrLevel: 'A1-B1',
            keywords: ['Diktat B1', 'Shadowing', 'chép chính tả tiếng Đức'],
            about: ['Diktat', 'Shadowing', 'German Listening'],
          }),
        ]}
      />
      <DiktatCatalogView packagesProp={packages} />
    </>
  );
}
