import type { NextRequest } from 'next/server';
import { requireAdminApiAccess } from '../../../../../lib/server/auth';
import {
  createStandard,
  getCatalogOverview,
  handleCatalogRouteError,
} from '../../../../../lib/server/catalog-admin-service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const access = await requireAdminApiAccess(request, { permission: 'catalog:read' });
  if (!access.ok) return access.response;

  try {
    const data = await getCatalogOverview();
    return Response.json(
      { items: data.standards, tracks: data.tracks },
      { headers: { 'cache-control': 'no-store' } },
    );
  } catch (err) {
    return handleCatalogRouteError(err, 'Không thể tải danh sách chuẩn khảo thí.');
  }
}

export async function POST(request: NextRequest) {
  const access = await requireAdminApiAccess(request, { permission: 'catalog:manage' });
  if (!access.ok) return access.response;

  try {
    const body = await request.json().catch(() => null);
    const item = await createStandard(body, access.user);
    return Response.json({ item }, { status: 201, headers: { 'cache-control': 'no-store' } });
  } catch (err) {
    return handleCatalogRouteError(err, 'Không thể tạo chuẩn khảo thí.');
  }
}
