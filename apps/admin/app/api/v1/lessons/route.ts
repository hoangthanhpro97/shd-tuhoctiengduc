import type { NextRequest } from 'next/server';
import { requireAdminApiAccess } from '../../../../lib/server/auth';
import {
  createLearningLesson,
  LessonServiceError,
  listLearningLessons,
} from '../../../../lib/server/lessons-service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const access = await requireAdminApiAccess(request, { permission: 'lessons:read' });
  if (!access.ok) return access.response;

  try {
    const sp = request.nextUrl.searchParams;
    const items = await listLearningLessons({
      type: sp.get('type') ?? 'all',
      level: sp.get('level') ?? 'all',
      status: sp.get('status') ?? 'all',
      q: sp.get('q') ?? undefined,
    });
    return Response.json({ items }, { headers: { 'cache-control': 'no-store' } });
  } catch {
    return Response.json(
      { error: 'INTERNAL_ERROR', detail: 'Không thể tải danh sách bài học CMS.' },
      { status: 500, headers: { 'cache-control': 'no-store' } },
    );
  }
}

export async function POST(request: NextRequest) {
  const access = await requireAdminApiAccess(request, { permission: 'lessons:manage' });
  if (!access.ok) return access.response;

  try {
    const body = await request.json().catch(() => null);
    const lesson = await createLearningLesson(body, access.user);
    return Response.json({ lesson }, { status: 201, headers: { 'cache-control': 'no-store' } });
  } catch (err) {
    if (err instanceof LessonServiceError) {
      return Response.json(
        { error: err.code, detail: err.message },
        { status: err.status, headers: { 'cache-control': 'no-store' } },
      );
    }
    return Response.json(
      { error: 'INTERNAL_ERROR', detail: 'Không thể tạo bài học mới.' },
      { status: 500, headers: { 'cache-control': 'no-store' } },
    );
  }
}
