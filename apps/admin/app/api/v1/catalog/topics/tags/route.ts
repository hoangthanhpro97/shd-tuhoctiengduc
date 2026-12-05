import type { NextRequest } from 'next/server';
import { requireAdminApiAccess } from '../../../../../../lib/server/auth';
import {
  handleCatalogRouteError,
  setExamTopicTags,
} from '../../../../../../lib/server/catalog-admin-service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function PUT(request: NextRequest) {
  const access = await requireAdminApiAccess(request, { permission: 'catalog:manage' });
  if (!access.ok) return access.response;

  try {
    const body = await request.json().catch(() => null);
    const result = await setExamTopicTags(body, access.user);
    return Response.json(result, { headers: { 'cache-control': 'no-store' } });
  } catch (err) {
    return handleCatalogRouteError(err, 'Không thể cập nhật gắn thẻ chủ đề cho đề thi.');
  }
}
