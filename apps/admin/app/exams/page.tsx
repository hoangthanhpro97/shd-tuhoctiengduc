import { AdminShell } from '../../components/AdminShell';
import { ExamsCatalogClient } from '../../components/ExamsCatalogClient';
import { ForbiddenScreen } from '../../components/ForbiddenScreen';
import { requireAdminPageAccess } from '../../lib/server/auth';
import { listAdminExamDrafts } from '../../lib/server/exam-drafts-service';
import { getAdminExamCatalog } from '../../lib/server/exams-catalog-service';
import { getAdminShellConfig } from '../../lib/server/shell-context';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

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

  const [catalog, drafts] = await Promise.all([getAdminExamCatalog(), listAdminExamDrafts()]);

  return (
    <AdminShell user={user} {...shellConfig}>
      <ExamsCatalogClient
        catalog={catalog}
        initialDrafts={drafts}
        userRole={user.role}
      />
    </AdminShell>
  );
}
