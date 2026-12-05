import type { NextRequest } from 'next/server';
import { z } from 'zod';
import { requireAdminApiAccess } from '../../../../../../../lib/server/auth';
import {
  aiCheckAdminExamDraft,
  CmsDraftError,
} from '../../../../../../../lib/server/exam-drafts-service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const IdSchema = z.string().uuid('ID bản nháp không hợp lệ.');

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const access = await requireAdminApiAccess(request, { permission: 'exams:edit' });
  if (!access.ok) return access.response;

  try {
    const id = IdSchema.parse((await params).id);
    const result = await aiCheckAdminExamDraft(id, access.user);
    return Response.json(result, { headers: { 'cache-control': 'no-store' } });
  } catch (err) {
    if (err instanceof z.ZodError) {
      return Response.json(
        { error: 'VALIDATION_FAILED', detail: err.issues[0]?.message ?? 'ID không hợp lệ.' },
        { status: 400, headers: { 'cache-control': 'no-store' } },
      );
    }
    if (err instanceof CmsDraftError) {
      return Response.json(
        { error: err.code, detail: err.message },
        { status: err.status, headers: { 'cache-control': 'no-store' } },
      );
    }
    console.error('[api/v1/exams/drafts/ai-check]', err);
    return Response.json(
      { error: 'INTERNAL_ERROR', detail: 'Lỗi khi chạy AI-Check bản nháp.' },
      { status: 500, headers: { 'cache-control': 'no-store' } },
    );
  }
}
