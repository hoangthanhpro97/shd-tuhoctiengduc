import type { NextRequest } from 'next/server';
import { z } from 'zod';
import { requireAdminApiAccess } from '../../../../../../lib/server/auth';
import {
  deleteTopic,
  handleCatalogRouteError,
  updateTopic,
} from '../../../../../../lib/server/catalog-admin-service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const IdSchema = z.string().uuid('ID chủ đề không hợp lệ.');

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const access = await requireAdminApiAccess(request, { permission: 'catalog:manage' });
  if (!access.ok) return access.response;

  try {
    const id = IdSchema.parse((await params).id);
    const body = await request.json().catch(() => null);
    const item = await updateTopic(id, body, access.user);
    return Response.json({ item }, { headers: { 'cache-control': 'no-store' } });
  } catch (err) {
    return handleCatalogRouteError(err, 'Không thể cập nhật chủ đề học tập.');
  }
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const access = await requireAdminApiAccess(request, { permission: 'catalog:manage' });
  if (!access.ok) return access.response;

  try {
    const id = IdSchema.parse((await params).id);
    const removed = await deleteTopic(id, access.user);
    return Response.json({ ok: true, removed }, { headers: { 'cache-control': 'no-store' } });
  } catch (err) {
    return handleCatalogRouteError(err, 'Không thể xóa chủ đề học tập.');
  }
}
