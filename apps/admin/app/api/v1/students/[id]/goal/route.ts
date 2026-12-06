import type { NextRequest } from 'next/server';
import { z } from 'zod';
import { requireAdminApiAccess } from '../../../../../../lib/server/auth';
import { StudentServiceError, updateStudentGoal } from '../../../../../../lib/server/students-service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const StudentIdSchema = z.string().uuid('ID học viên không hợp lệ.');

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const access = await requireAdminApiAccess(request, { permission: 'students:manage' });
  if (!access.ok) return access.response;

  try {
    const id = StudentIdSchema.parse((await params).id);
    const body = await request.json().catch(() => null);
    const updated = await updateStudentGoal(id, body, access.user);
    return Response.json(updated, { headers: { 'cache-control': 'no-store' } });
  } catch (err) {
    if (err instanceof z.ZodError) {
      return Response.json(
        { error: 'VALIDATION_FAILED', detail: err.issues[0]?.message ?? 'ID học viên không hợp lệ.' },
        { status: 400, headers: { 'cache-control': 'no-store' } },
      );
    }
    if (err instanceof StudentServiceError) {
      return Response.json(
        { error: err.code, detail: err.message },
        { status: err.status, headers: { 'cache-control': 'no-store' } },
      );
    }
    return Response.json(
      { error: 'INTERNAL_ERROR', detail: 'Không thể cập nhật mục tiêu học tập.' },
      { status: 500, headers: { 'cache-control': 'no-store' } },
    );
  }
}
