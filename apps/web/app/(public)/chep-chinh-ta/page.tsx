import { DiktatCatalogView } from '../../../components/diktat/DiktatCatalogView';
import { listPublishedDiktatCatalog } from '../../../lib/server/learning-content-service';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export const metadata = {
  title: 'Luyện nghe Chép Chính Tả Diktat | SHD Tự học tiếng Đức',
  description: 'Kho bài luyện nghe chép chính tả Diktat và Shadowing tiếng Đức từ A1 đến B1 miễn phí.',
};

export default async function DiktatCatalogPage() {
  const packages = await listPublishedDiktatCatalog();
  return <DiktatCatalogView packagesProp={packages} />;
}
