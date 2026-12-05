import type { NextRequest } from 'next/server';
import { z } from 'zod';
import { requireAdminApiAccess } from '../../../../lib/server/auth';
import {
  getAdminSiteSettings,
  updateAdminSiteSetting,
} from '../../../../lib/server/settings-service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const UpdateSettingSchema = z.object({
  key: z.enum(['top_announcement_bar', 'floating_support_bar']),
  isActive: z.boolean(),
  value: z.record(z.string(), z.unknown()),
});

export async function GET(request: NextRequest) {
  const access = await requireAdminApiAccess(request, { permission: 'settings:read' });
  if (!access.ok) return access.response;
  try {
    return Response.json(await getAdminSiteSettings(), {
      headers: { 'cache-control': 'no-store' },
    });
  } catch {
    return Response.json(
      { error: 'INTERNAL_ERROR', detail: 'Không thể tải cấu hình Banner.' },
      { status: 500, headers: { 'cache-control': 'no-store' } },
    );
  }
}

export async function PUT(request: NextRequest) {
  const access = await requireAdminApiAccess(request, { permission: 'settings:write' });
  if (!access.ok) return access.response;
  try {
    const body = UpdateSettingSchema.parse(await request.json());
    const updated = await updateAdminSiteSetting(body, access.user);
    return Response.json(updated, { headers: { 'cache-control': 'no-store' } });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return Response.json(
        { error: 'VALIDATION_FAILED', detail: 'Dữ liệu cấu hình không hợp lệ.' },
        { status: 400, headers: { 'cache-control': 'no-store' } },
      );
    }
    return Response.json(
      { error: 'INTERNAL_ERROR', detail: 'Không thể lưu cấu hình vào Neon DB.' },
      { status: 500, headers: { 'cache-control': 'no-store' } },
    );
  }
}
