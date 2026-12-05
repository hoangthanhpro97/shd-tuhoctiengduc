import { AdminShell } from '../components/AdminShell';
import { DashboardClient } from '../components/DashboardClient';
import { ForbiddenScreen } from '../components/ForbiddenScreen';
import { requireAdminPageAccess } from '../lib/server/auth';
import { getDashboardKpiData } from '../lib/server/kpi-service';
import { getAdminShellConfig } from '../lib/server/shell-context';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export default async function AdminDashboardPage({
  searchParams,
}: {
  searchParams?: Promise<{ range?: string; standard?: string }>;
}) {
  const { user, forbidden } = await requireAdminPageAccess('dashboard');
  const shellConfig = getAdminShellConfig();

  if (forbidden) {
    return (
      <AdminShell user={user} {...shellConfig}>
        <ForbiddenScreen user={user} sectionLabel="Dashboard KPI" />
      </AdminShell>
    );
  }

  const resolvedParams = searchParams ? await searchParams : {};
  const data = await getDashboardKpiData({
    range: resolvedParams.range ?? null,
    standard: resolvedParams.standard ?? null,
    actorRole: user.role,
  });

  return (
    <AdminShell user={user} {...shellConfig}>
      <DashboardClient data={data} user={user} />
    </AdminShell>
  );
}
