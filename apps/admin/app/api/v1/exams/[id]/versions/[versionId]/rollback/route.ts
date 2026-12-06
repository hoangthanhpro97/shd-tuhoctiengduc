import type { NextRequest } from 'next/server';
import { z } from 'zod';
import { requireAdminApiAccess } from '../../../../../../../../lib/server/auth';
import { CmsDraftError } from '../../../../../../../../lib/server/exam-drafts-service';
import { rollbackExamVersion } from '../../../../../../../../lib/server/exam-versions-service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const UuidSchema = z.string().uuid('ID không hợp lệ.');
const RollbackBodySchema = z
  .object({
    reason: z.string().trim().max(1000).optional(),
  })
  .strict();

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string; versionId: string }> },
) {
  const access = await requireAdminApiAccess(request, { permission: 'exams:publish' });
  if (!access.ok) return access.response;

  try {
    const resolved = await params;
    const examId = UuidSchema.parse(resolved.id);
    const versionId = UuidSchema.parse(resolved.versionId);
    const rawBody = await request.json().catch(() => ({}));
    const body = RollbackBodySchema.parse(rawBody ?? {});
    const result = await rollbackExamVersion(examId, versionId, access.user, body.reason);
    return Response.json({ rollback: result }, { headers: { 'cache-control': 'no-store' } });
  } catch (err) {
    if (err instanceof z.ZodError) {
      return Response.json(
        { error: 'VALIDATION_FAILED', detail: err.issues[0]?.message ?? 'Tham số rollback không hợp lệ.' },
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
      { error: 'INTERNAL_ERROR', detail: 'Không thể rollback phiên bản đề thi.' },
      { status: 500, headers: { 'cache-control': 'no-store' } },
    );
  }
}
