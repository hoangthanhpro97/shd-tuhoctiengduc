import type { NextRequest } from 'next/server';
import { requireAdminApiAccess } from '../../../../lib/server/auth';
import { listStudents } from '../../../../lib/server/students-service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const access = await requireAdminApiAccess(request, { permission: 'students:read' });
  if (!access.ok) return access.response;

  try {
    const sp = request.nextUrl.searchParams;
    const rawPage = Number(sp.get('page') ?? 1);
    const rawPageSize = Number(sp.get('pageSize') ?? 20);
    const rawHasAttempts = sp.get('hasAttempts');
    const hasAttempts =
      rawHasAttempts === 'with_attempts' || rawHasAttempts === 'no_attempts'
        ? rawHasAttempts
        : 'all';
    const rawMinScore = sp.get('minScore');
    const parsedMinScore =
      rawMinScore !== null && rawMinScore.trim() !== '' ? Number(rawMinScore) : undefined;
    const minScore =
      parsedMinScore !== undefined && Number.isFinite(parsedMinScore) && parsedMinScore > 0
        ? Math.min(100, Math.max(0, parsedMinScore))
        : undefined;
    const rawGoalScope = sp.get('goalScope');
    const goalScope: 'all' | 'ausbildung_18b' =
      rawGoalScope === 'ausbildung_18b' ? 'ausbildung_18b' : 'all';

    const rawPqlSegment = sp.get('pqlSegment')?.trim();
    const result = await listStudents(
      {
        q: sp.get('q') ?? undefined,
        goal: sp.get('goal') ?? 'all',
        level: sp.get('level') ?? 'all',
        hasAttempts,
        ...(minScore !== undefined ? { minScore } : {}),
        ...(goalScope !== 'all' ? { goalScope } : {}),
        ...(rawPqlSegment && rawPqlSegment !== 'all' ? { pqlSegment: rawPqlSegment } : {}),
        page: Number.isFinite(rawPage) ? rawPage : 1,
        pageSize: Number.isFinite(rawPageSize) ? rawPageSize : 20,
      },
      access.user.role,
    );

    return Response.json(result, { headers: { 'cache-control': 'no-store' } });
  } catch {
    return Response.json(
      { error: 'INTERNAL_ERROR', detail: 'Không thể tải danh sách hồ sơ học viên.' },
      { status: 500, headers: { 'cache-control': 'no-store' } },
    );
  }
}
