import type { NextRequest } from 'next/server';
import { z } from 'zod';
import { requireAdminApiAccess } from '../../../../../lib/server/auth';
import { confirmMediaUpload, MediaServiceError } from '../../../../../lib/server/media-service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  const access = await requireAdminApiAccess(request, { permission: 'media:presign' });
  if (!access.ok) return access.response;

  try {
    const rawBody = await request.json().catch(() => null);
    const asset = await confirmMediaUpload(rawBody, access.user);
    return Response.json({ asset }, { headers: { 'cache-control': 'no-store' } });
  } catch (error) {
    if (error instanceof MediaServiceError) {
      return Response.json(
        { error: error.code, detail: error.message, ...(error.details ?? {}) },
        { status: error.status, headers: { 'cache-control': 'no-store' } },
      );
    }
    if (error instanceof z.ZodError) {
      return Response.json(
        { error: 'VALIDATION_FAILED', detail: error.issues[0]?.message ?? 'Dữ liệu xác minh R2 không hợp lệ.' },
        { status: 400, headers: { 'cache-control': 'no-store' } },
      );
    }
    return Response.json(
      { error: 'INTERNAL_ERROR', detail: 'Không thể xác minh HeadObject trên Cloudflare R2.' },
      { status: 500, headers: { 'cache-control': 'no-store' } },
    );
  }
}
