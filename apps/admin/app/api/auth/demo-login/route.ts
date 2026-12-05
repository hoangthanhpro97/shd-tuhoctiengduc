import { NextResponse } from 'next/server';
import { z } from 'zod';
import { ADMIN_ROLE_DEFINITIONS } from '../../../../lib/roles';
import { recordAdminAuditLog } from '../../../../lib/server/audit';
import {
  createAdminSessionToken,
  getCookieOptions,
} from '../../../../lib/server/auth';
import { getAdminEnv } from '../../../../lib/server/env';

export const runtime = 'nodejs';

const DemoLoginSchema = z.object({
  role: z.enum(['super_admin', 'teacher', 'consultant']),
});

export async function POST(request: Request) {
  const env = getAdminEnv();
  if (!env.ALLOW_ADMIN_DEMO_LOGIN || !env.isDemoMode || env.runtimeStage === 'production') {
    return Response.json(
      { error: 'DEMO_LOGIN_DISABLED', detail: 'Đăng nhập Demo 1 chạm đang tắt trên môi trường này.' },
      { status: 403, headers: { 'cache-control': 'no-store' } },
    );
  }

  try {
    const body = DemoLoginSchema.parse(await request.json());
    const user = ADMIN_ROLE_DEFINITIONS[body.role].defaultUser;
    const token = createAdminSessionToken(user, env.ADMIN_SESSION_SECRET);

    await recordAdminAuditLog({
      actorEmail: user.email,
      actorRole: user.role,
      action: 'ADMIN_LOGIN',
      targetType: 'admin_session',
      targetId: user.role,
      metadata: { mode: 'demo_one_click' },
    }).catch(() => undefined);

    const response = NextResponse.json(
      { ok: true, user },
      { status: 200, headers: { 'cache-control': 'no-store' } },
    );
    response.cookies.set({ ...getCookieOptions(), value: token });
    return response;
  } catch (error) {
    if (error instanceof z.ZodError) {
      return Response.json(
        { error: 'VALIDATION_FAILED', detail: 'Vai trò đăng nhập không hợp lệ.' },
        { status: 400, headers: { 'cache-control': 'no-store' } },
      );
    }
    return Response.json(
      { error: 'INTERNAL_ERROR', detail: 'Không thể khởi tạo phiên đăng nhập.' },
      { status: 500, headers: { 'cache-control': 'no-store' } },
    );
  }
}
