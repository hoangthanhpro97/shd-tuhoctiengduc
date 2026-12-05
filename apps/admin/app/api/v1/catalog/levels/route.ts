import type { NextRequest } from 'next/server';
import { requireAdminApiAccess } from '../../../../../lib/server/auth';
import {
  createLevel,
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
    return Response.json({ items: data.levels }, { headers: { 'cache-control': 'no-store' } });
  } catch (err) {
    return handleCatalogRouteError(err, 'Không thể tải danh sách trình độ CEFR.');
  }
}

export async function POST(request: NextRequest) {
  const access = await requireAdminApiAccess(request, { permission: 'catalog:manage' });
  if (!access.ok) return access.response;

  try {
    const body = await request.json().catch(() => null);
    const item = await createLevel(body, access.user);
    return Response.json({ item }, { status: 201, headers: { 'cache-control': 'no-store' } });
  } catch (err) {
    return handleCatalogRouteError(err, 'Không thể tạo trình độ CEFR.');
  }
}
