import { AdminShell } from '../../components/AdminShell';
import { ForbiddenScreen } from '../../components/ForbiddenScreen';
import { LeadsClient } from '../../components/LeadsClient';
import { requireAdminPageAccess } from '../../lib/server/auth';
import { listAdminLeads } from '../../lib/server/leads-service';
import { getAdminShellConfig } from '../../lib/server/shell-context';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export default async function AdminLeadsPage() {
  const { user, forbidden } = await requireAdminPageAccess('leads');
  const shellConfig = getAdminShellConfig();

  if (forbidden) {
    return (
      <AdminShell user={user} {...shellConfig}>
        <ForbiddenScreen user={user} sectionLabel="M08 · Lead Lifecycle" />
      </AdminShell>
    );
  }

  const leadsData = await listAdminLeads(user, { page: 1, pageSize: 20, source: 'live' });

  return (
    <AdminShell user={user} {...shellConfig}>
      <LeadsClient initialData={leadsData} user={user} />
    </AdminShell>
  );
}
