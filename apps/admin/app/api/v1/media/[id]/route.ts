import type { NextRequest } from 'next/server';
import { z } from 'zod';
import { requireAdminApiAccess } from '../../../../../lib/server/auth';
import { deleteMediaAsset, MediaServiceError } from '../../../../../lib/server/media-service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const IdSchema = z.string().uuid('ID tài nguyên Media không hợp lệ.');

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const access = await requireAdminApiAccess(request, { permission: 'media:manage' });
  if (!access.ok) return access.response;

  try {
    const id = IdSchema.parse((await params).id);
    const result = await deleteMediaAsset(id, access.user);
    return Response.json(result, { headers: { 'cache-control': 'no-store' } });
  } catch (error) {
    if (error instanceof MediaServiceError) {
      return Response.json(
        { error: error.code, detail: error.message, ...(error.details ?? {}) },
        { status: error.status, headers: { 'cache-control': 'no-store' } },
      );
    }
    if (error instanceof z.ZodError) {
      return Response.json(
        { error: 'VALIDATION_FAILED', detail: error.issues[0]?.message ?? 'ID tài nguyên không hợp lệ.' },
        { status: 400, headers: { 'cache-control': 'no-store' } },
      );
    }
    return Response.json(
      { error: 'INTERNAL_ERROR', detail: 'Không thể xóa tài nguyên Media.' },
      { status: 500, headers: { 'cache-control': 'no-store' } },
    );
  }
}
