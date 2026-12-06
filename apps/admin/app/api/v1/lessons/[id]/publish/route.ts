import type { NextRequest } from 'next/server';
import { z } from 'zod';
import { requireAdminApiAccess } from '../../../../../../lib/server/auth';
import {
  LessonServiceError,
  publishLearningLesson,
} from '../../../../../../lib/server/lessons-service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const IdSchema = z.string().uuid('ID bài học không hợp lệ.');

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const access = await requireAdminApiAccess(request, { permission: 'lessons:manage' });
  if (!access.ok) return access.response;

  try {
    const id = IdSchema.parse((await params).id);
    const lesson = await publishLearningLesson(id, access.user);
    return Response.json({ lesson }, { headers: { 'cache-control': 'no-store' } });
  } catch (err) {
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
      { error: 'INTERNAL_ERROR', detail: 'Không thể xuất bản bài học.' },
      { status: 500, headers: { 'cache-control': 'no-store' } },
    );
  }
}
