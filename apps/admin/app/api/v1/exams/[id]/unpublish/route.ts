import type { NextRequest } from 'next/server';
import { z } from 'zod';
import { requireAdminApiAccess } from '../../../../../../lib/server/auth';
import { CmsDraftError } from '../../../../../../lib/server/exam-drafts-service';
import { unpublishExamVersion } from '../../../../../../lib/server/exam-versions-service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const IdSchema = z.string().uuid('ID đề thi không hợp lệ.');
const UnpublishBodySchema = z
  .object({
    reason: z
      .string({ message: 'Bắt buộc nhập lý do gỡ xuất bản đề thi.' })
      .trim()
      .min(1, 'Bắt buộc nhập lý do gỡ xuất bản đề thi.')
      .max(1000),
  })
  .strict();

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const access = await requireAdminApiAccess(request, { permission: 'exams:publish' });
  if (!access.ok) return access.response;

  try {
    const examId = IdSchema.parse((await params).id);
    const rawBody = await request.json().catch(() => null);
    const body = UnpublishBodySchema.parse(rawBody);
    const result = await unpublishExamVersion(examId, access.user, body.reason);
    return Response.json({ unpublish: result }, { headers: { 'cache-control': 'no-store' } });
  } catch (err) {
    if (err instanceof z.ZodError) {
      return Response.json(
        {
          error: 'VALIDATION_FAILED',
          detail: err.issues[0]?.message ?? 'Dữ liệu gỡ xuất bản không hợp lệ.',
        },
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
      { error: 'INTERNAL_ERROR', detail: 'Không thể gỡ xuất bản đề thi.' },
      { status: 500, headers: { 'cache-control': 'no-store' } },
    );
  }
}
