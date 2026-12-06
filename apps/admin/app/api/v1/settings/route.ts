import type { NextRequest } from 'next/server';
import { UpdateSiteSettingPayloadSchema } from '@shd/contracts';
import { z } from 'zod';
import { requireAdminApiAccess } from '../../../../lib/server/auth';
import {
  getAdminSiteSettings,
  updateAdminSiteSetting,
} from '../../../../lib/server/settings-service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const access = await requireAdminApiAccess(request, { permission: 'settings:read' });
  if (!access.ok) return access.response;
  try {
    return Response.json(await getAdminSiteSettings(), {
      headers: { 'cache-control': 'no-store' },
    });
  } catch {
    return Response.json(
      { error: 'INTERNAL_ERROR', detail: 'Không thể tải cấu hình Website CMS.' },
      { status: 500, headers: { 'cache-control': 'no-store' } },
    );
  }
}

export async function PUT(request: NextRequest) {
  const access = await requireAdminApiAccess(request, { permission: 'settings:write' });
  if (!access.ok) return access.response;
  try {
    const rawBody = await request.json();
    const body = UpdateSiteSettingPayloadSchema.parse(rawBody);
    const updated = await updateAdminSiteSetting(body, access.user);
    return Response.json(updated, { headers: { 'cache-control': 'no-store' } });
  } catch (error) {
    if (error instanceof z.ZodError) {
      const firstIssue = error.issues[0];
      const fieldPath = firstIssue?.path?.length ? `[${firstIssue.path.join('.')}] ` : '';
      return Response.json(
        {
          error: 'VALIDATION_FAILED',
          detail: firstIssue
            ? `${fieldPath}${firstIssue.message}`
            : 'Dữ liệu cấu hình không hợp lệ.',
          issues: error.issues.map((issue) => ({
            path: issue.path.join('.'),
            message: issue.message,
          })),
        },
        { status: 400, headers: { 'cache-control': 'no-store' } },
      );
    }
    return Response.json(
      { error: 'INTERNAL_ERROR', detail: 'Không thể lưu cấu hình vào Neon DB.' },
      { status: 500, headers: { 'cache-control': 'no-store' } },
    );
  }
}
