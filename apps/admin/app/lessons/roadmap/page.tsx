import { AdminShell } from '../../../components/AdminShell';
import { ForbiddenScreen } from '../../../components/ForbiddenScreen';
import { LessonsClient } from '../../../components/LessonsClient';
import { requireAdminPageAccess } from '../../../lib/server/auth';
import {
  listLearningLessons,
  listLessonAuditLogs,
} from '../../../lib/server/lessons-service';
import { getAdminShellConfig } from '../../../lib/server/shell-context';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export default async function AdminLessonsRoadmapPage() {
  const { user, forbidden } = await requireAdminPageAccess('lessons');
  const shellConfig = getAdminShellConfig();

  if (forbidden) {
    return (
      <AdminShell user={user} {...shellConfig}>
        <ForbiddenScreen user={user} sectionLabel="M05.05 · Lộ trình CEFR" />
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
        defaultTab="roadmap"
      />
    </AdminShell>
  );
}
