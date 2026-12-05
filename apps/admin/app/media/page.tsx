import { AdminShell } from '../../components/AdminShell';
import { ForbiddenScreen } from '../../components/ForbiddenScreen';
import { MediaVaultClient } from '../../components/MediaVaultClient';
import { requireAdminPageAccess } from '../../lib/server/auth';
import { listMediaVault } from '../../lib/server/media-service';
import { getAdminShellConfig } from '../../lib/server/shell-context';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export default async function AdminMediaPage() {
  const { user, forbidden } = await requireAdminPageAccess('media:read');
  const shellConfig = getAdminShellConfig();

  if (forbidden) {
    return (
      <AdminShell user={user} {...shellConfig}>
        <ForbiddenScreen user={user} sectionLabel="M06 · Kho Tài Nguyên Cloudflare R2" />
      </AdminShell>
    );
  }

  const initialData = await listMediaVault();

  return (
    <AdminShell user={user} {...shellConfig}>
      <MediaVaultClient initialData={initialData} currentUser={user} />
    </AdminShell>
  );
}
