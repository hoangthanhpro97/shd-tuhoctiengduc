import type { NextRequest } from 'next/server';
import { z } from 'zod';
import { requireAdminApiAccess } from '../../../../../lib/server/auth';
import {
  importStaticFixturesToLessons,
  LessonServiceError,
} from '../../../../../lib/server/lessons-service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const ImportBodySchema = z
  .object({
    initialStatus: z.enum(['draft', 'published']).default('published'),
  })
  .strict();

export async function POST(request: NextRequest) {
  const access = await requireAdminApiAccess(request, { permission: 'lessons:manage' });
  if (!access.ok) return access.response;

  try {
    const rawBody = await request.json().catch(() => ({}));
    const body = ImportBodySchema.parse(rawBody ?? {});
    const result = await importStaticFixturesToLessons(access.user, body.initialStatus);
    return Response.json(result, { headers: { 'cache-control': 'no-store' } });
  } catch (err) {
    if (err instanceof LessonServiceError || (err instanceof Error && err.name === 'LessonServiceError')) {
      const serviceErr = err as LessonServiceError;
      return Response.json(
        { error: serviceErr.code || 'LESSON_IMPORT_FAILED', detail: serviceErr.message },
        { status: serviceErr.status || 500, headers: { 'cache-control': 'no-store' } },
      );
    }
    if (err instanceof z.ZodError || (err instanceof Error && err.name === 'ZodError')) {
      const firstIssue = err instanceof z.ZodError ? err.issues[0]?.message : undefined;
      return Response.json(
        { error: 'VALIDATION_FAILED', detail: firstIssue ?? 'Tham số import không hợp lệ.' },
        { status: 400, headers: { 'cache-control': 'no-store' } },
      );
    }
    console.error('[api/v1/lessons/import-static] Unexpected error', {
      name: err instanceof Error ? err.name : 'UnknownError',
      code: (err as { code?: string })?.code ?? null,
      message: err instanceof Error ? err.message.slice(0, 200) : 'unknown_error',
    });
    return Response.json(
      { error: 'INTERNAL_ERROR', detail: 'Không thể nạp học liệu mẫu vào DB.' },
      { status: 500, headers: { 'cache-control': 'no-store' } },
    );
  }
}
