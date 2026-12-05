import type { NextRequest } from 'next/server';
import { z } from 'zod';
import { UpdateGiftCodeSchema } from '../../../../../lib/gift-codes';
import { requireAdminApiAccess } from '../../../../../lib/server/auth';
import {
  GiftCodeServiceError,
  updateGiftCode,
} from '../../../../../lib/server/gift-codes-service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ code: string }> },
) {
  const access = await requireAdminApiAccess(request, { permission: 'gift_codes:write' });
  if (!access.ok) return access.response;

  try {
    const { code } = await params;
    const body = UpdateGiftCodeSchema.parse(await request.json().catch(() => null));
    const item = await updateGiftCode(code, body, access.user);
    return Response.json({ item }, { headers: { 'cache-control': 'no-store' } });
  } catch (err) {
    if (err instanceof z.ZodError) {
      return Response.json(
        { error: 'VALIDATION_FAILED', detail: err.issues[0]?.message ?? 'Dữ liệu cập nhật không hợp lệ.' },
        { status: 400, headers: { 'cache-control': 'no-store' } },
      );
    }
    if (err instanceof GiftCodeServiceError) {
      return Response.json(
        { error: err.code, detail: err.message },
        { status: err.status, headers: { 'cache-control': 'no-store' } },
      );
    }
    return Response.json(
      { error: 'INTERNAL_ERROR', detail: 'Không thể cập nhật Gift Code.' },
      { status: 500, headers: { 'cache-control': 'no-store' } },
    );
  }
}
