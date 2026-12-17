import { AdminShell } from '../../components/AdminShell';
import { ForbiddenScreen } from '../../components/ForbiddenScreen';
import { StudentsClient } from '../../components/StudentsClient';
import { requireAdminPageAccess } from '../../lib/server/auth';
import { getAdminShellConfig } from '../../lib/server/shell-context';
import { listStudents } from '../../lib/server/students-service';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export default async function AdminStudentsPage({
  searchParams,
}: {
  searchParams?: Promise<{
    q?: string;
    goal?: string;
    level?: string;
    hasAttempts?: string;
    minScore?: string;
    goalScope?: string;
    pqlSegment?: string;
    page?: string;
  }>;
}) {
  const { user, forbidden } = await requireAdminPageAccess('students');
  const shellConfig = getAdminShellConfig();

  if (forbidden) {
    return (
      <AdminShell user={user} {...shellConfig}>
        <ForbiddenScreen user={user} sectionLabel="M07 · Quản lý Học viên" />
      </AdminShell>
    );
  }

  const sp = searchParams ? await searchParams : {};
  const hasAttempts: 'all' | 'with_attempts' | 'no_attempts' =
    sp.hasAttempts === 'with_attempts' || sp.hasAttempts === 'no_attempts'
      ? sp.hasAttempts
      : 'all';
  const q = sp.q?.trim() ?? '';
  const goal = sp.goal?.trim() || 'all';
  const level = sp.level?.trim() || 'all';
  const parsedMinScore = sp.minScore ? Number(sp.minScore) : undefined;
  const minScore =
    parsedMinScore !== undefined && Number.isFinite(parsedMinScore) && parsedMinScore > 0
      ? Math.min(100, Math.max(0, parsedMinScore))
      : undefined;
  const goalScope: 'all' | 'ausbildung_18b' =
    sp.goalScope === 'ausbildung_18b' ? 'ausbildung_18b' : 'all';
  const pqlSegment = sp.pqlSegment?.trim() || 'all';
  const page = Math.max(1, Number.parseInt(sp.page ?? '1', 10) || 1);

  const initialData = await listStudents(
    {
      page,
      pageSize: 20,
      ...(q ? { q } : {}),
      ...(goal !== 'all' ? { goal } : {}),
      ...(level !== 'all' ? { level } : {}),
      hasAttempts,
      ...(minScore !== undefined ? { minScore } : {}),
      ...(goalScope !== 'all' ? { goalScope } : {}),
      ...(pqlSegment !== 'all' ? { pqlSegment } : {}),
    },
    user.role,
  );

  return (
    <AdminShell user={user} {...shellConfig}>
      <StudentsClient
        initialData={initialData}
        userRole={user.role}
        initialFilters={{ q, goal, level, hasAttempts, minScore, goalScope, pqlSegment }}
      />
    </AdminShell>
  );
}
