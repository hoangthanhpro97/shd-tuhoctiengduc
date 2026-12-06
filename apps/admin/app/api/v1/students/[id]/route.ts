import type { NextRequest } from 'next/server';
import { z } from 'zod';
import { requireAdminApiAccess } from '../../../../../lib/server/auth';
import { getStudentDetail } from '../../../../../lib/server/students-service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const StudentIdSchema = z.string().uuid('ID học viên không hợp lệ.');

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const access = await requireAdminApiAccess(request, { permission: 'students:read' });
  if (!access.ok) return access.response;

  try {
    const id = StudentIdSchema.parse((await params).id);
    const detail = await getStudentDetail(id, access.user.role);
    if (!detail) {
      return Response.json(
        { error: 'NOT_FOUND', detail: 'Không tìm thấy hồ sơ học viên.' },
        { status: 404, headers: { 'cache-control': 'no-store' } },
      );
    }

    return Response.json(detail, { headers: { 'cache-control': 'no-store' } });
  } catch (err) {
    if (err instanceof z.ZodError) {
      return Response.json(
        { error: 'VALIDATION_FAILED', detail: err.issues[0]?.message ?? 'ID học viên không hợp lệ.' },
        { status: 400, headers: { 'cache-control': 'no-store' } },
      );
    }
    return Response.json(
      { error: 'INTERNAL_ERROR', detail: 'Không thể tải chi tiết học viên.' },
      { status: 500, headers: { 'cache-control': 'no-store' } },
    );
  }
}
