import { AdminShell } from '../../components/AdminShell';
import { ForbiddenScreen } from '../../components/ForbiddenScreen';
import { StudentsClient } from '../../components/StudentsClient';
import { requireAdminPageAccess } from '../../lib/server/auth';
import { getAdminShellConfig } from '../../lib/server/shell-context';
import { listStudents } from '../../lib/server/students-service';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export default async function AdminStudentsPage() {
  const { user, forbidden } = await requireAdminPageAccess('students');
  const shellConfig = getAdminShellConfig();

  if (forbidden) {
    return (
      <AdminShell user={user} {...shellConfig}>
        <ForbiddenScreen user={user} sectionLabel="M07 · Quản lý Học viên" />
      </AdminShell>
    );
  }

  const initialData = await listStudents({ page: 1, pageSize: 20 }, user.role);

  return (
    <AdminShell user={user} {...shellConfig}>
      <StudentsClient initialData={initialData} userRole={user.role} />
    </AdminShell>
  );
}
