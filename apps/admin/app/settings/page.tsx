import { AdminShell } from '../../components/AdminShell';
import { ForbiddenScreen } from '../../components/ForbiddenScreen';
import { SettingsClient } from '../../components/SettingsClient';
import { requireAdminPageAccess } from '../../lib/server/auth';
import { getAdminSiteSettings } from '../../lib/server/settings-service';
import { getAdminShellConfig } from '../../lib/server/shell-context';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export default async function AdminSettingsPage() {
  const { user, forbidden } = await requireAdminPageAccess('settings');
  const shellConfig = getAdminShellConfig();

  if (forbidden) {
    return (
      <AdminShell user={user} {...shellConfig}>
        <ForbiddenScreen user={user} sectionLabel="Cấu hình Banner & Giao diện" />
      </AdminShell>
    );
  }

  const initialSettings = await getAdminSiteSettings();

  return (
    <AdminShell user={user} {...shellConfig}>
      <SettingsClient initialSettings={initialSettings} userRole={user.role} />
    </AdminShell>
  );
}
