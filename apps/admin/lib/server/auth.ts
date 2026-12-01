import 'server-only';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import type { NextRequest } from 'next/server';
import { canAccessRoute, type AdminRole, type AdminRouteKey, type AdminUser } from '../roles';
import { getAdminEnv } from './env';
import {
  ADMIN_SESSION_COOKIE,
  createAdminSessionToken,
  verifyAdminSessionToken,
} from './session-token';

export { ADMIN_SESSION_COOKIE, createAdminSessionToken, verifyAdminSessionToken };

export function getCookieOptions() {
  const { NODE_ENV } = getAdminEnv();
  return {
    name: ADMIN_SESSION_COOKIE,
    httpOnly: true,
    sameSite: 'lax' as const,
    secure: NODE_ENV === 'production',
    path: '/',
    maxAge: 7 * 24 * 60 * 60,
  };
}

export async function getServerAdminSession(): Promise<AdminUser | null> {
  const cookieStore = await cookies();
  const raw = cookieStore.get(ADMIN_SESSION_COOKIE)?.value;
  return verifyAdminSessionToken(raw, getAdminEnv().ADMIN_SESSION_SECRET);
}

export function getRequestAdminSession(request: NextRequest): AdminUser | null {
  const raw = request.cookies.get(ADMIN_SESSION_COOKIE)?.value;
  return verifyAdminSessionToken(raw, getAdminEnv().ADMIN_SESSION_SECRET);
}

export async function requireAdminPageAccess(
  routeKey: AdminRouteKey,
): Promise<{ user: AdminUser; forbidden: boolean }> {
  const user = await getServerAdminSession();
  if (!user) {
    redirect('/login');
  }
  return {
    user,
    forbidden: !canAccessRoute(user.role, routeKey),
  };
}

export function requireAdminApiAccess(
  request: NextRequest,
  allowedRoles?: AdminRole[],
): { ok: true; user: AdminUser } | { ok: false; response: Response } {
  const user = getRequestAdminSession(request);
  if (!user) {
    return {
      ok: false,
      response: Response.json(
        { error: 'UNAUTHORIZED', detail: 'Vui lòng đăng nhập cổng quản trị SHD.' },
        { status: 401, headers: { 'cache-control': 'no-store' } },
      ),
    };
  }
  if (allowedRoles && !allowedRoles.includes(user.role)) {
    return {
      ok: false,
      response: Response.json(
        { error: 'FORBIDDEN', detail: 'Vai trò hiện tại không có quyền thực hiện thao tác này.' },
        { status: 403, headers: { 'cache-control': 'no-store' } },
      ),
    };
  }
  return { ok: true, user };
}
