import type { NextRequest } from 'next/server';
import { z } from 'zod';
import { requireAdminApiAccess } from '../../../../../lib/server/auth';
import { importStaticFixturesToLessons } from '../../../../../lib/server/lessons-service';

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
    if (err instanceof z.ZodError) {
      return Response.json(
        { error: 'VALIDATION_FAILED', detail: err.issues[0]?.message ?? 'Tham số import không hợp lệ.' },
        { status: 400, headers: { 'cache-control': 'no-store' } },
      );
    }
    return Response.json(
      { error: 'INTERNAL_ERROR', detail: 'Không thể nạp học liệu mẫu vào DB.' },
      { status: 500, headers: { 'cache-control': 'no-store' } },
    );
  }
}
