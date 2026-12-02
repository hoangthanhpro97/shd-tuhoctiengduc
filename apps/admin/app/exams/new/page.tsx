import { AdminShell } from '../../../components/AdminShell';
import { ForbiddenScreen } from '../../../components/ForbiddenScreen';
import { NoCodeExamEditor } from '../../../components/NoCodeExamEditor';
import { requireAdminPageAccess } from '../../../lib/server/auth';
import { getAdminShellConfig } from '../../../lib/server/shell-context';

export const dynamic = 'force-dynamic';

export default async function NewExamDraftPage() {
  const { user, forbidden } = await requireAdminPageAccess('exams');
  const shellConfig = getAdminShellConfig();

  if (forbidden) {
    return (
      <AdminShell user={user} {...shellConfig}>
        <ForbiddenScreen user={user} sectionLabel="Tạo đề thi No-Code" />
      </AdminShell>
    );
  }

  return (
    <AdminShell user={user} {...shellConfig}>
      <NoCodeExamEditor mode="create" />
    </AdminShell>
  );
}
