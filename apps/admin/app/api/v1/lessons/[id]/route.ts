import type { NextRequest } from 'next/server';
import { z } from 'zod';
import { requireAdminApiAccess } from '../../../../../lib/server/auth';
import {
  deleteLearningLesson,
  getLearningLessonById,
  LessonServiceError,
  updateLearningLesson,
} from '../../../../../lib/server/lessons-service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const IdSchema = z.string().uuid('ID bài học không hợp lệ.');

function handleLessonError(err: unknown, fallbackMessage: string) {
  if (err instanceof z.ZodError) {
    return Response.json(
      { error: 'VALIDATION_FAILED', detail: err.issues[0]?.message ?? 'ID bài học không hợp lệ.' },
      { status: 400, headers: { 'cache-control': 'no-store' } },
    );
  }
  if (err instanceof LessonServiceError) {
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
  const access = await requireAdminApiAccess(request, { permission: 'lessons:read' });
  if (!access.ok) return access.response;

  try {
    const id = IdSchema.parse((await params).id);
    const lesson = await getLearningLessonById(id);
    if (!lesson) {
      return Response.json(
        { error: 'NOT_FOUND', detail: 'Không tìm thấy bài học.' },
        { status: 404, headers: { 'cache-control': 'no-store' } },
      );
    }
    return Response.json({ lesson }, { headers: { 'cache-control': 'no-store' } });
  } catch (err) {
    return handleLessonError(err, 'Không thể tải chi tiết bài học.');
  }
}

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const access = await requireAdminApiAccess(request, { permission: 'lessons:manage' });
  if (!access.ok) return access.response;

  try {
    const id = IdSchema.parse((await params).id);
    const body = await request.json().catch(() => null);
    const lesson = await updateLearningLesson(id, body, access.user);
    return Response.json({ lesson }, { headers: { 'cache-control': 'no-store' } });
  } catch (err) {
    return handleLessonError(err, 'Không thể cập nhật bài học.');
  }
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const access = await requireAdminApiAccess(request, { permission: 'lessons:manage' });
  if (!access.ok) return access.response;

  try {
    const id = IdSchema.parse((await params).id);
    await deleteLearningLesson(id, access.user);
    return Response.json({ deleted: true, id }, { headers: { 'cache-control': 'no-store' } });
  } catch (err) {
    return handleLessonError(err, 'Không thể xóa bài học.');
  }
}
