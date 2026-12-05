import type { NextRequest } from 'next/server';
import { requireAdminApiAccess } from '../../../../lib/server/auth';
import { getAdminExamCatalog } from '../../../../lib/server/exams-catalog-service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const access = await requireAdminApiAccess(request, { permission: 'exams:read' });
  if (!access.ok) return access.response;
  try {
    return Response.json(await getAdminExamCatalog(), {
      headers: { 'cache-control': 'no-store' },
    });
  } catch {
    return Response.json(
      { error: 'INTERNAL_ERROR', detail: 'Không thể tải danh sách Ngân hàng Đề.' },
      { status: 500, headers: { 'cache-control': 'no-store' } },
    );
  }
}
