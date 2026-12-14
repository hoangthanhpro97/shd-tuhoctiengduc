import { AdminShell } from '../components/AdminShell';
import { DashboardClient } from '../components/DashboardClient';
import { ForbiddenScreen } from '../components/ForbiddenScreen';
import { resolveVisibleDashboardTab } from '../lib/dashboard-analytics';
import { requireAdminPageAccess } from '../lib/server/auth';
import { getDashboardKpiData } from '../lib/server/kpi-service';
import { getAdminShellConfig } from '../lib/server/shell-context';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export default async function AdminDashboardPage({
  searchParams,
}: {
  searchParams?: Promise<{
    range?: string;
    standard?: string;
    skill?: string;
    examScope?: string;
    dataOrigin?: string;
    tab?: string;
  }>;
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
  const [data] = await Promise.all([
    getDashboardKpiData({
      range: resolvedParams.range ?? null,
      standard: resolvedParams.standard ?? null,
      skill: resolvedParams.skill ?? null,
      examScope: resolvedParams.examScope ?? null,
      dataOrigin: resolvedParams.dataOrigin ?? null,
      actorRole: user.role,
    }),
  ]);
  const initialTab = resolveVisibleDashboardTab(resolvedParams.tab ?? null, user.role);

  return (
    <AdminShell user={user} {...shellConfig}>
      <DashboardClient data={data} user={user} initialTab={initialTab} />
    </AdminShell>
  );
}
