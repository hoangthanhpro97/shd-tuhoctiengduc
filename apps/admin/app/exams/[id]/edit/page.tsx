import { notFound } from 'next/navigation';
import { AdminShell } from '../../../../components/AdminShell';
import { ForbiddenScreen } from '../../../../components/ForbiddenScreen';
import { NoCodeExamEditor } from '../../../../components/NoCodeExamEditor';
import { requireAdminPageAccess } from '../../../../lib/server/auth';
import { getAdminExamDraftById } from '../../../../lib/server/exam-drafts-service';
import { getAdminShellConfig } from '../../../../lib/server/shell-context';

export const dynamic = 'force-dynamic';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu;

export default async function EditExamDraftPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { user, forbidden } = await requireAdminPageAccess('exams');
  const shellConfig = getAdminShellConfig();

  if (forbidden) {
    return (
      <AdminShell user={user} {...shellConfig}>
        <ForbiddenScreen user={user} sectionLabel="Chỉnh sửa đề thi CMS" />
      </AdminShell>
    );
  }

  const { id } = await params;
  if (!UUID_PATTERN.test(id)) {
    notFound();
  }

  const draft = await getAdminExamDraftById(id);
  if (!draft) {
    notFound();
  }

  return (
    <AdminShell user={user} {...shellConfig}>
      <NoCodeExamEditor mode="edit" initialDraft={draft} />
    </AdminShell>
  );
}
