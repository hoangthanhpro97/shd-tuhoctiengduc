import type { NextRequest } from 'next/server';
import { z } from 'zod';
import { DraftMetadataSchema } from '../../../../../lib/exam-workflow';
import { requireAdminApiAccess } from '../../../../../lib/server/auth';
import {
  CmsDraftError,
  createAdminExamDraft,
  listAdminExamDrafts,
} from '../../../../../lib/server/exam-drafts-service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const access = await requireAdminApiAccess(request, { permission: 'exams:read' });
  if (!access.ok) return access.response;

  try {
    const items = await listAdminExamDrafts();
    return Response.json({ items }, { headers: { 'cache-control': 'no-store' } });
  } catch {
    return Response.json(
      { error: 'INTERNAL_ERROR', detail: 'Không thể tải danh sách bản nháp đề thi.' },
      { status: 500, headers: { 'cache-control': 'no-store' } },
    );
  }
}

export async function POST(request: NextRequest) {
  const access = await requireAdminApiAccess(request, { permission: 'exams:edit' });
  if (!access.ok) return access.response;

  try {
    const body = DraftMetadataSchema.parse(await request.json().catch(() => null));
    const created = await createAdminExamDraft(body, access.user);
    return Response.json({ draft: created }, { status: 201, headers: { 'cache-control': 'no-store' } });
  } catch (err) {
    if (err instanceof z.ZodError) {
      return Response.json(
        {
          error: 'VALIDATION_FAILED',
          detail: err.issues[0]?.message ?? 'Dữ liệu bản nháp không hợp lệ.',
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
      { error: 'INTERNAL_ERROR', detail: 'Không thể tạo bản nháp đề thi.' },
      { status: 500, headers: { 'cache-control': 'no-store' } },
    );
  }
}
