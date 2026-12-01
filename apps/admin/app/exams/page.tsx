import { AdminShell } from '../../components/AdminShell';
import { ExamsCatalogClient } from '../../components/ExamsCatalogClient';
import { ForbiddenScreen } from '../../components/ForbiddenScreen';
import { requireAdminPageAccess } from '../../lib/server/auth';
import { getAdminExamCatalog } from '../../lib/server/exams-catalog-service';
import { getAdminShellConfig } from '../../lib/server/shell-context';

export const dynamic = 'force-dynamic';

export default async function AdminExamsPage() {
  const { user, forbidden } = await requireAdminPageAccess('exams');
  const shellConfig = getAdminShellConfig();

  if (forbidden) {
    return (
      <AdminShell user={user} {...shellConfig}>
        <ForbiddenScreen user={user} sectionLabel="Ngân hàng Đề" />
      </AdminShell>
    );
  }

  const catalog = await getAdminExamCatalog();

  return (
    <AdminShell user={user} {...shellConfig}>
      <ExamsCatalogClient catalog={catalog} />
    </AdminShell>
  );
}
