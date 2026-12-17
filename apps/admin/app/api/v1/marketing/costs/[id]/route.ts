import type { NextRequest } from 'next/server';
import { z } from 'zod';
import { requireAdminApiAccess } from '../../../../../../lib/server/auth';
import {
  deleteMarketingCostEntry,
  MarketingCostServiceError,
  updateMarketingCostEntry,
} from '../../../../../../lib/server/marketing-cost-service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const UuidSchema = z.string().uuid('ID khoản chi không đúng định dạng UUID.');

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const access = await requireAdminApiAccess(request, { permission: 'marketing:manage' });
  if (!access.ok) return access.response;

  const { id } = await context.params;
  if (!UuidSchema.safeParse(id).success) {
    return Response.json(
      { error: 'VALIDATION_FAILED', detail: 'ID khoản chi không hợp lệ.' },
      { status: 400, headers: { 'cache-control': 'no-store' } },
    );
  }

  try {
    const body = await request.json().catch(() => null);
    const item = await updateMarketingCostEntry(id, body, access.user);
    return Response.json({ item }, { headers: { 'cache-control': 'no-store' } });
  } catch (err) {
    if (err instanceof z.ZodError) {
      return Response.json(
        { error: 'VALIDATION_FAILED', detail: err.issues[0]?.message ?? 'Dữ liệu cập nhật không hợp lệ.' },
        { status: 400, headers: { 'cache-control': 'no-store' } },
      );
    }
    if (err instanceof MarketingCostServiceError) {
      return Response.json(
        { error: err.code, detail: err.message },
        { status: err.status, headers: { 'cache-control': 'no-store' } },
      );
    }
    return Response.json(
      { error: 'INTERNAL_ERROR', detail: 'Không thể cập nhật khoản chi.' },
      { status: 500, headers: { 'cache-control': 'no-store' } },
    );
  }
}

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const access = await requireAdminApiAccess(request, { permission: 'marketing:manage' });
  if (!access.ok) return access.response;

  const { id } = await context.params;
  if (!UuidSchema.safeParse(id).success) {
    return Response.json(
      { error: 'VALIDATION_FAILED', detail: 'ID khoản chi không hợp lệ.' },
      { status: 400, headers: { 'cache-control': 'no-store' } },
    );
  }

  try {
    await deleteMarketingCostEntry(id, access.user);
    return Response.json({ ok: true, id }, { headers: { 'cache-control': 'no-store' } });
  } catch (err) {
    if (err instanceof MarketingCostServiceError) {
      return Response.json(
        { error: err.code, detail: err.message },
        { status: err.status, headers: { 'cache-control': 'no-store' } },
      );
    }
    return Response.json(
      { error: 'INTERNAL_ERROR', detail: 'Không thể xóa khoản chi.' },
      { status: 500, headers: { 'cache-control': 'no-store' } },
    );
  }
}
