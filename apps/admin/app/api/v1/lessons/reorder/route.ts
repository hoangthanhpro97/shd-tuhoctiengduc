import type { NextRequest } from 'next/server';
import { requireAdminApiAccess } from '../../../../../lib/server/auth';
import {
  LessonServiceError,
  reorderLearningLessons,
} from '../../../../../lib/server/lessons-service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function PATCH(request: NextRequest) {
  const access = await requireAdminApiAccess(request, { permission: 'lessons:manage' });
  if (!access.ok) return access.response;

  try {
    const body = await request.json().catch(() => null);
    const result = await reorderLearningLessons(body, access.user);
    return Response.json(result, { headers: { 'cache-control': 'no-store' } });
  } catch (err) {
    if (err instanceof LessonServiceError) {
      return Response.json(
        { error: err.code, detail: err.message },
        { status: err.status, headers: { 'cache-control': 'no-store' } },
      );
    }
    return Response.json(
      { error: 'INTERNAL_ERROR', detail: 'Không thể cập nhật thứ tự lộ trình bài học.' },
      { status: 500, headers: { 'cache-control': 'no-store' } },
    );
  }
}
