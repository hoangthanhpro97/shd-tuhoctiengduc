import { notFound } from 'next/navigation';
import { z } from 'zod';
import { AdminShell } from '../../../components/AdminShell';
import { ForbiddenScreen } from '../../../components/ForbiddenScreen';
import { StudentDetailClient, type StudentDetailTab } from '../../../components/StudentDetailClient';
import { requireAdminPageAccess } from '../../../lib/server/auth';
import { getAdminShellConfig } from '../../../lib/server/shell-context';
import { getStudentDetail } from '../../../lib/server/students-service';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

const StudentIdSchema = z.string().uuid();

function parseTab(rawTab: string | string[] | undefined): StudentDetailTab {
  const value = Array.isArray(rawTab) ? rawTab[0] : rawTab;
  if (value === 'history' || value === 'results' || value === 'goals') {
    return value;
  }
  return 'overview';
}

export default async function AdminStudentDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { user, forbidden } = await requireAdminPageAccess('students');
  const shellConfig = getAdminShellConfig();

  if (forbidden) {
    return (
      <AdminShell user={user} {...shellConfig}>
        <ForbiddenScreen user={user} sectionLabel="M07 · Chi tiết Học viên" />
      </AdminShell>
    );
  }

  const { id } = await params;
  const parsedId = StudentIdSchema.safeParse(id);
  if (!parsedId.success) {
    notFound();
  }

  const [detail, resolvedSearchParams] = await Promise.all([
    getStudentDetail(parsedId.data, user.role),
    searchParams,
  ]);
  if (!detail) {
    notFound();
  }

  return (
    <AdminShell user={user} {...shellConfig}>
      <StudentDetailClient
        initialDetail={detail}
        initialTab={parseTab(resolvedSearchParams.tab)}
        userRole={user.role}
      />
    </AdminShell>
  );
}
