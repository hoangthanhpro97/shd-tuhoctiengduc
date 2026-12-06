import type { NextRequest } from 'next/server';
import { z } from 'zod';
import { requireAdminApiAccess } from '../../../../../../lib/server/auth';
import { CmsDraftError } from '../../../../../../lib/server/exam-drafts-service';
import { getExamVersionsHistory } from '../../../../../../lib/server/exam-versions-service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const IdSchema = z.string().uuid('ID đề thi không hợp lệ.');

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const access = await requireAdminApiAccess(request, { permission: 'exams:read' });
  if (!access.ok) return access.response;

  try {
    const examId = IdSchema.parse((await params).id);
    const payload = await getExamVersionsHistory(examId);
    return Response.json(payload, { headers: { 'cache-control': 'no-store' } });
  } catch (err) {
    if (err instanceof z.ZodError) {
      return Response.json(
        { error: 'VALIDATION_FAILED', detail: err.issues[0]?.message ?? 'ID đề thi không hợp lệ.' },
        { status: 400, headers: { 'cache-control': 'no-store' } },
      );
    }
    if (err instanceof CmsDraftError) {
      return Response.json(
        { error: err.code, detail: err.message },
        { status: err.status, headers: { 'cache-control': 'no-store' } },
      );
    }
    return Response.json(
      { error: 'INTERNAL_ERROR', detail: 'Không thể tải lịch sử phiên bản đề thi.' },
      { status: 500, headers: { 'cache-control': 'no-store' } },
    );
  }
}
