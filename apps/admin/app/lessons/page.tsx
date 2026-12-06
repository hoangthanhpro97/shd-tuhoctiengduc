import { AdminShell } from '../../components/AdminShell';
import { ForbiddenScreen } from '../../components/ForbiddenScreen';
import { LessonsClient } from '../../components/LessonsClient';
import { requireAdminPageAccess } from '../../lib/server/auth';
import {
  listLearningLessons,
  listLessonAuditLogs,
} from '../../lib/server/lessons-service';
import { getAdminShellConfig } from '../../lib/server/shell-context';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export default async function AdminLessonsPage() {
  const { user, forbidden } = await requireAdminPageAccess('lessons');
  const shellConfig = getAdminShellConfig();

  if (forbidden) {
    return (
      <AdminShell user={user} {...shellConfig}>
        <ForbiddenScreen user={user} sectionLabel="M05 · Quản lý Bài học & Lộ trình CEFR" />
      </AdminShell>
    );
  }

  const [lessons, auditLogs] = await Promise.all([
    listLearningLessons(),
    listLessonAuditLogs(30),
  ]);

  return (
    <AdminShell user={user} {...shellConfig}>
      <LessonsClient
        initialLessons={lessons}
        initialAuditLogs={auditLogs}
        userRole={user.role}
      />
    </AdminShell>
  );
}
