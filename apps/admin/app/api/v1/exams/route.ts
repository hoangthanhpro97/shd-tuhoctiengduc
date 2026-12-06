import type { NextRequest } from 'next/server';
import { requireAdminApiAccess } from '../../../../lib/server/auth';
import { queryAdminExamCatalog } from '../../../../lib/server/exams-catalog-service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const access = await requireAdminApiAccess(request, { permission: 'exams:read' });
  if (!access.ok) return access.response;
  try {
    const sp = request.nextUrl.searchParams;
    const rawPage = Number(sp.get('page') ?? '1');
    const rawPageSize = Number(sp.get('pageSize') ?? '200');
    const data = await queryAdminExamCatalog({
      q: sp.get('q') ?? undefined,
      provider: sp.get('provider') ?? undefined,
      level: sp.get('level') ?? undefined,
      storage: sp.get('storage') ?? undefined,
      status: sp.get('status') ?? undefined,
      page: Number.isFinite(rawPage) && rawPage > 0 ? rawPage : 1,
      pageSize: Number.isFinite(rawPageSize) && rawPageSize > 0 ? rawPageSize : 200,
    });
    return Response.json(data, {
      headers: { 'cache-control': 'no-store' },
    });
  } catch {
    return Response.json(
      { error: 'INTERNAL_ERROR', detail: 'Không thể tải danh sách Ngân hàng Đề.' },
      { status: 500, headers: { 'cache-control': 'no-store' } },
    );
  }
}
