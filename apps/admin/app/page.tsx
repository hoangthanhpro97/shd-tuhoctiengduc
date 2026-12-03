import { AdminShell } from '../components/AdminShell';
import { DashboardClient } from '../components/DashboardClient';
import { ForbiddenScreen } from '../components/ForbiddenScreen';
import { requireAdminPageAccess } from '../lib/server/auth';
import { getDashboardKpiData } from '../lib/server/kpi-service';
import { getAdminShellConfig } from '../lib/server/shell-context';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export default async function AdminDashboardPage() {
  const { user, forbidden } = await requireAdminPageAccess('dashboard');
  const shellConfig = getAdminShellConfig();

  if (forbidden) {
    return (
      <AdminShell user={user} {...shellConfig}>
        <ForbiddenScreen user={user} sectionLabel="Dashboard KPI" />
      </AdminShell>
    );
  }

  const data = await getDashboardKpiData();

  return (
    <AdminShell user={user} {...shellConfig}>
      <DashboardClient data={data} user={user} />
    </AdminShell>
  );
}
