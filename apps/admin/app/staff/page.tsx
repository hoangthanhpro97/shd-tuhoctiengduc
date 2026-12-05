import { AdminShell } from '../../components/AdminShell';
import { ForbiddenScreen } from '../../components/ForbiddenScreen';
import { StaffClient } from '../../components/StaffClient';
import { listAdminAuditLogs } from '../../lib/server/audit';
import { requireAdminPageAccess } from '../../lib/server/auth';
import { getAdminShellConfig } from '../../lib/server/shell-context';
import { listStaffUsers } from '../../lib/server/staff-service';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

const STAFF_AUDIT_ACTIONS = new Set([
  'ADMIN_LOGIN',
  'STAFF_LOGOUT',
  'CREATE_STAFF_USER',
  'UPDATE_STAFF_USER',
  'REVOKE_STAFF_SESSIONS',
]);

export default async function AdminStaffPage() {
  const { user, forbidden } = await requireAdminPageAccess('staff:read');
  const shellConfig = getAdminShellConfig();

  if (forbidden) {
    return (
      <AdminShell user={user} {...shellConfig}>
        <ForbiddenScreen user={user} sectionLabel="Nhân sự & Phân quyền (M13)" />
      </AdminShell>
    );
  }

  const [items, recentLogs] = await Promise.all([listStaffUsers(), listAdminAuditLogs(40)]);
  const auditLogs = recentLogs.filter((log) => STAFF_AUDIT_ACTIONS.has(log.action));

  return (
    <AdminShell user={user} {...shellConfig}>
      <StaffClient
        initialItems={items}
        initialAuditLogs={auditLogs}
        currentUser={user}
      />
    </AdminShell>
  );
}
