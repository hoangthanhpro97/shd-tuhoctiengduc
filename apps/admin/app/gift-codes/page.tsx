import { AdminShell } from '../../components/AdminShell';
import { ForbiddenScreen } from '../../components/ForbiddenScreen';
import { GiftCodesClient } from '../../components/GiftCodesClient';
import { requireAdminPageAccess } from '../../lib/server/auth';
import { listGiftCodes } from '../../lib/server/gift-codes-service';
import { getAdminShellConfig } from '../../lib/server/shell-context';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export default async function AdminGiftCodesPage() {
  const { user, forbidden } = await requireAdminPageAccess('gift-codes');
  const shellConfig = getAdminShellConfig();

  if (forbidden) {
    return (
      <AdminShell user={user} {...shellConfig}>
        <ForbiddenScreen user={user} sectionLabel="Mã quà tặng (Gift Codes)" />
      </AdminShell>
    );
  }

  const items = await listGiftCodes();

  return (
    <AdminShell user={user} {...shellConfig}>
      <GiftCodesClient initialItems={items} userRole={user.role} />
    </AdminShell>
  );
}
