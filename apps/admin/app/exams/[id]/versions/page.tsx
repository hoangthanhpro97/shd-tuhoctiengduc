import { notFound } from 'next/navigation';
import { AdminShell } from '../../../../components/AdminShell';
import { ExamVersionsClient } from '../../../../components/ExamVersionsClient';
import { ForbiddenScreen } from '../../../../components/ForbiddenScreen';
import { requireAdminPageAccess } from '../../../../lib/server/auth';
import { CmsDraftError } from '../../../../lib/server/exam-drafts-service';
import { getExamVersionsHistory } from '../../../../lib/server/exam-versions-service';
import { getAdminShellConfig } from '../../../../lib/server/shell-context';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu;

export default async function ExamVersionsPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { user, forbidden } = await requireAdminPageAccess('exams');
  const shellConfig = getAdminShellConfig();

  if (forbidden) {
    return (
      <AdminShell user={user} {...shellConfig}>
        <ForbiddenScreen user={user} sectionLabel="M03.04 · Phiên bản Đề thi" />
      </AdminShell>
    );
  }

  const { id } = await params;
  if (!UUID_PATTERN.test(id)) {
    notFound();
  }

  let history;
  try {
    history = await getExamVersionsHistory(id);
  } catch (err) {
    if (err instanceof CmsDraftError && err.status === 404) {
      notFound();
    }
    throw err;
  }

  return (
    <AdminShell user={user} {...shellConfig}>
      <ExamVersionsClient initialData={history} userRole={user.role} />
    </AdminShell>
  );
}
