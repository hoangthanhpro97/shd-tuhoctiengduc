import { AdminShell } from '../../../components/AdminShell';
import { ExamReviewsClient } from '../../../components/ExamReviewsClient';
import { ForbiddenScreen } from '../../../components/ForbiddenScreen';
import { requireAdminPageAccess } from '../../../lib/server/auth';
import { listAdminExamDrafts } from '../../../lib/server/exam-drafts-service';
import { recordAdminExamVersionAuditSummary } from '../../../lib/server/exam-versions-service';
import { getAdminShellConfig } from '../../../lib/server/shell-context';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export default async function ExamReviewsPage() {
  const { user, forbidden } = await requireAdminPageAccess('reviews');
  const shellConfig = getAdminShellConfig();

  if (forbidden) {
    return (
      <AdminShell user={user} {...shellConfig}>
        <ForbiddenScreen user={user} sectionLabel="M04 · Kiểm duyệt & Xuất bản Đề thi" />
      </AdminShell>
    );
  }

  const [drafts, auditLogs] = await Promise.all([
    listAdminExamDrafts(),
    recordAdminExamVersionAuditSummary(25),
  ]);

  return (
    <AdminShell user={user} {...shellConfig}>
      <ExamReviewsClient
        initialDrafts={drafts}
        initialAuditLogs={auditLogs}
        userRole={user.role}
      />
    </AdminShell>
  );
}
