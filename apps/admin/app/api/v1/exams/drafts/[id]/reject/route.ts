import type { NextRequest } from 'next/server';
import { z } from 'zod';
import { requireAdminApiAccess } from '../../../../../../../lib/server/auth';
import {
  CmsDraftError,
  rejectAdminExamDraft,
} from '../../../../../../../lib/server/exam-drafts-service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const IdSchema = z.string().uuid('ID bản nháp không hợp lệ.');
const RejectBodySchema = z
  .object({
    reason: z
      .string({ message: 'Bắt buộc nhập lý do từ chối duyệt bản nháp.' })
      .trim()
      .min(1, 'Bắt buộc nhập lý do từ chối duyệt bản nháp.')
      .max(1000, 'Lý do từ chối tối đa 1000 ký tự.'),
  })
  .strict();

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const access = await requireAdminApiAccess(request, { permission: 'exams:approve' });
  if (!access.ok) return access.response;

  try {
    const id = IdSchema.parse((await params).id);
    const rawBody = await request.json().catch(() => null);
    const body = RejectBodySchema.parse(rawBody);
    const draft = await rejectAdminExamDraft(id, body.reason, access.user);
    return Response.json({ draft }, { headers: { 'cache-control': 'no-store' } });
  } catch (err) {
    if (err instanceof z.ZodError) {
      return Response.json(
        {
          error: 'VALIDATION_FAILED',
          detail: err.issues[0]?.message ?? 'Bắt buộc nhập lý do từ chối duyệt bản nháp.',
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
      { error: 'INTERNAL_ERROR', detail: 'Không thể từ chối bản nháp.' },
      { status: 500, headers: { 'cache-control': 'no-store' } },
    );
  }
}
