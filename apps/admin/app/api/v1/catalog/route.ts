import type { NextRequest } from 'next/server';
import { requireAdminApiAccess } from '../../../../lib/server/auth';
import {
  getCatalogOverview,
  handleCatalogRouteError,
} from '../../../../lib/server/catalog-admin-service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const access = await requireAdminApiAccess(request, { permission: 'catalog:read' });
  if (!access.ok) return access.response;

  try {
    return Response.json(await getCatalogOverview(), {
      headers: { 'cache-control': 'no-store' },
    });
  } catch (err) {
    return handleCatalogRouteError(err, 'Không thể tải danh mục học tập.');
  }
}
