import type { NextRequest } from 'next/server';
import { z } from 'zod';
import { requireAdminApiAccess } from '../../../../../lib/server/auth';
import { StaffServiceError, updateStaffUser } from '../../../../../lib/server/staff-service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const IdSchema = z.string().uuid('ID nhân sự không hợp lệ.');

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const access = await requireAdminApiAccess(request, { permission: 'staff:manage' });
  if (!access.ok) return access.response;

  try {
    const id = IdSchema.parse((await params).id);
    const rawBody = await request.json().catch(() => null);
    const item = await updateStaffUser(id, rawBody, access.user);
    return Response.json({ item }, { headers: { 'cache-control': 'no-store' } });
  } catch (err) {
    if (err instanceof z.ZodError) {
      return Response.json(
        { error: 'VALIDATION_FAILED', detail: err.issues[0]?.message ?? 'Dữ liệu cập nhật không hợp lệ.' },
        { status: 400, headers: { 'cache-control': 'no-store' } },
      );
    }
    if (err instanceof StaffServiceError) {
      return Response.json(
        { error: err.code, detail: err.message },
        { status: err.status, headers: { 'cache-control': 'no-store' } },
      );
    }
    return Response.json(
      { error: 'INTERNAL_ERROR', detail: 'Không thể cập nhật thông tin nhân sự.' },
      { status: 500, headers: { 'cache-control': 'no-store' } },
    );
  }
}
