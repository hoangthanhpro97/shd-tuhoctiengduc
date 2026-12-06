import type { NextRequest } from 'next/server';
import { z } from 'zod';
import { UpdateDraftMetadataSchema } from '../../../../../../lib/exam-workflow';
import { requireAdminApiAccess } from '../../../../../../lib/server/auth';
import {
  CmsDraftError,
  deleteAdminExamDraft,
  getAdminExamDraftById,
  listDraftContentReviews,
  updateAdminExamDraft,
} from '../../../../../../lib/server/exam-drafts-service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const IdSchema = z.string().uuid('ID bản nháp không hợp lệ.');

function handleDraftError(err: unknown, fallbackMessage: string) {
  if (err instanceof z.ZodError) {
    return Response.json(
      { error: 'VALIDATION_FAILED', detail: err.issues[0]?.message ?? 'Dữ liệu không hợp lệ.' },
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
    { error: 'INTERNAL_ERROR', detail: fallbackMessage },
    { status: 500, headers: { 'cache-control': 'no-store' } },
  );
}

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const access = await requireAdminApiAccess(request, { permission: 'exams:read' });
  if (!access.ok) return access.response;

  try {
    const id = IdSchema.parse((await params).id);
    const draft = await getAdminExamDraftById(id);
    if (!draft) {
      return Response.json(
        { error: 'NOT_FOUND', detail: 'Không tìm thấy bản nháp đề thi.' },
        { status: 404, headers: { 'cache-control': 'no-store' } },
      );
    }
    const reviews = await listDraftContentReviews(id);
    return Response.json({ draft, reviews }, { headers: { 'cache-control': 'no-store' } });
  } catch (err) {
    return handleDraftError(err, 'Không thể đọc bản nháp đề thi.');
  }
}

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const access = await requireAdminApiAccess(request, { permission: 'exams:edit' });
  if (!access.ok) return access.response;

  try {
    const id = IdSchema.parse((await params).id);
    const body = UpdateDraftMetadataSchema.parse(await request.json().catch(() => null));
    const updated = await updateAdminExamDraft(id, body, access.user);
    return Response.json({ draft: updated }, { headers: { 'cache-control': 'no-store' } });
  } catch (err) {
    return handleDraftError(err, 'Không thể cập nhật bản nháp đề thi.');
  }
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const access = await requireAdminApiAccess(request, { permission: 'exams:edit' });
  if (!access.ok) return access.response;

  try {
    const id = IdSchema.parse((await params).id);
    await deleteAdminExamDraft(id, access.user);
    return Response.json({ deleted: true, id }, { headers: { 'cache-control': 'no-store' } });
  } catch (err) {
    return handleDraftError(err, 'Không thể xóa bản nháp đề thi.');
  }
}
