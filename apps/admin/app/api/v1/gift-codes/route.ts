import type { NextRequest } from 'next/server';
import { z } from 'zod';
import { CreateGiftCodeSchema } from '../../../../lib/gift-codes';
import { requireAdminApiAccess } from '../../../../lib/server/auth';
import {
  createGiftCode,
  GiftCodeServiceError,
  listGiftCodes,
} from '../../../../lib/server/gift-codes-service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const access = await requireAdminApiAccess(request, { permission: 'gift_codes:read' });
  if (!access.ok) return access.response;

  try {
    const items = await listGiftCodes();
    return Response.json({ items }, { headers: { 'cache-control': 'no-store' } });
  } catch {
    return Response.json(
      { error: 'INTERNAL_ERROR', detail: 'Không thể tải danh sách Gift Code.' },
      { status: 500, headers: { 'cache-control': 'no-store' } },
    );
  }
}

export async function POST(request: NextRequest) {
  const access = await requireAdminApiAccess(request, { permission: 'gift_codes:write' });
  if (!access.ok) return access.response;

  try {
    const body = CreateGiftCodeSchema.parse(await request.json().catch(() => null));
    const item = await createGiftCode(body, access.user);
    return Response.json({ item }, { status: 201, headers: { 'cache-control': 'no-store' } });
  } catch (err) {
    if (err instanceof z.ZodError) {
      return Response.json(
        { error: 'VALIDATION_FAILED', detail: err.issues[0]?.message ?? 'Thông tin mã không hợp lệ.' },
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
      { error: 'INTERNAL_ERROR', detail: 'Không thể tạo Gift Code mới.' },
      { status: 500, headers: { 'cache-control': 'no-store' } },
    );
  }
}
