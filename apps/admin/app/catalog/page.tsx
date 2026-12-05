import { AdminShell } from '../../components/AdminShell';
import { CatalogClient } from '../../components/CatalogClient';
import { ForbiddenScreen } from '../../components/ForbiddenScreen';
import { requireAdminPageAccess } from '../../lib/server/auth';
import { getCatalogOverview } from '../../lib/server/catalog-admin-service';
import { getAdminShellConfig } from '../../lib/server/shell-context';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export default async function AdminCatalogPage() {
  const { user, forbidden } = await requireAdminPageAccess('catalog:read');
  const shellConfig = getAdminShellConfig();

  if (forbidden) {
    return (
      <AdminShell user={user} {...shellConfig}>
        <ForbiddenScreen user={user} sectionLabel="M02 · Master Catalog Học Tập" />
      </AdminShell>
    );
  }

  const initialData = await getCatalogOverview();

  return (
    <AdminShell user={user} {...shellConfig}>
      <CatalogClient initialData={initialData} currentUser={user} />
    </AdminShell>
  );
}
