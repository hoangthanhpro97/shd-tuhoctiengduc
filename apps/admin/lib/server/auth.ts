import 'server-only';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import type { NextRequest } from 'next/server';
import { hasPermission, type AdminPermission } from '../permissions';
import {
  canAccessRoute,
  normalizeAdminRole,
  type AdminRouteKey,
  type AdminUser,
  type AnyAdminRole,
  type StaffCanonicalRole,
} from '../roles';
import { getAdminPool } from './db';
import { getAdminEnv } from './env';
import {
  ADMIN_SESSION_COOKIE,
  createAdminSessionToken,
  verifyAdminSessionToken,
} from './session-token';

export { ADMIN_SESSION_COOKIE, createAdminSessionToken, verifyAdminSessionToken };

export type ApiAccessRequirement =
  | readonly AnyAdminRole[]
  | {
      permission?: AdminPermission;
      allowedRoles?: readonly AnyAdminRole[];
    };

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

export async function resolveVerifiedAdminSession(
  rawToken: string | undefined,
): Promise<AdminUser | null> {
  const env = getAdminEnv();
  const decoded = verifyAdminSessionToken(rawToken, env.ADMIN_SESSION_SECRET);
  if (!decoded) {
    return null;
  }

  if (decoded.staffId) {
    try {
      const res = await getAdminPool().query<{
        id: string;
        email: string;
        full_name: string;
        role: StaffCanonicalRole;
        is_active: boolean;
        token_version: number;
        session_id: string | null;
        revoked_at: Date | string | null;
        expires_at: Date | string | null;
      }>(
        `SELECT
           su.id,
           su.email,
           su.full_name,
           su.role,
           su.is_active,
           su.token_version,
           ss.id AS session_id,
           ss.revoked_at,
           ss.expires_at
         FROM staff_users su
         LEFT JOIN staff_sessions ss
           ON ss.id = $2
          AND ss.staff_user_id = su.id
         WHERE su.id = $1
         LIMIT 1`,
        [decoded.staffId, decoded.sessionId ?? null],
      );

      const row = res.rows[0];
      if (!row || !row.is_active) {
        return null;
      }
      if (
        typeof decoded.tokenVersion !== 'number' ||
        row.token_version !== decoded.tokenVersion
      ) {
        return null;
      }
      if (decoded.sessionId) {
        if (!row.session_id || row.revoked_at !== null || !row.expires_at) {
          return null;
        }
        if (new Date(row.expires_at).getTime() <= Date.now()) {
          return null;
        }
      }

      return {
        staffId: row.id,
        sessionId: row.session_id ?? decoded.sessionId,
        tokenVersion: row.token_version,
        authMode: 'staff',
        email: row.email,
        name: row.full_name,
        role: row.role,
      };
    } catch {
      return null;
    }
  }

  // Reject non-staff demo tokens strictly in production or when demo login is disabled.
  if (env.runtimeStage === 'production' || !env.ALLOW_ADMIN_DEMO_LOGIN || !env.isDemoMode) {
    return null;
  }

  return {
    ...decoded,
    authMode: 'demo',
  };
}

export async function getServerAdminSession(): Promise<AdminUser | null> {
  const cookieStore = await cookies();
  const raw = cookieStore.get(ADMIN_SESSION_COOKIE)?.value;
  return resolveVerifiedAdminSession(raw);
}

export async function getRequestAdminSession(request: NextRequest): Promise<AdminUser | null> {
  const raw = request.cookies.get(ADMIN_SESSION_COOKIE)?.value;
  return resolveVerifiedAdminSession(raw);
}

export async function requireAdminPageAccess(
  requirement: AdminRouteKey | AdminPermission,
): Promise<{ user: AdminUser; forbidden: boolean }> {
  const user = await getServerAdminSession();
  if (!user) {
    redirect('/login');
  }
  const allowed = requirement.includes(':')
    ? hasPermission(user.role, requirement as AdminPermission)
    : canAccessRoute(user.role, requirement as AdminRouteKey);

  return {
    user,
    forbidden: !allowed,
  };
}

function isAuthorizedForRequirement(
  userRole: AnyAdminRole,
  requirement?: ApiAccessRequirement,
): boolean {
  if (!requirement) {
    return true;
  }
  if (Array.isArray(requirement)) {
    const normalizedUser = normalizeAdminRole(userRole);
    return (requirement as readonly AnyAdminRole[]).some(
      (role) => normalizeAdminRole(role) === normalizedUser,
    );
  }
  const obj = requirement as { permission?: AdminPermission; allowedRoles?: readonly AnyAdminRole[] };
  if (obj.permission && !hasPermission(userRole, obj.permission)) {
    return false;
  }
  if (obj.allowedRoles && obj.allowedRoles.length > 0) {
    const normalizedUser = normalizeAdminRole(userRole);
    const matchesRole = obj.allowedRoles.some(
      (role) => normalizeAdminRole(role) === normalizedUser,
    );
    if (!matchesRole) return false;
  }
  return true;
}

export async function requireAdminApiAccess(
  request: NextRequest,
  requirement?: ApiAccessRequirement,
): Promise<{ ok: true; user: AdminUser } | { ok: false; response: Response }> {
  const user = await getRequestAdminSession(request);
  if (!user) {
    return {
      ok: false,
      response: Response.json(
        { error: 'UNAUTHORIZED', detail: 'Phiên đăng nhập không hợp lệ hoặc đã bị thu hồi.' },
        { status: 401, headers: { 'cache-control': 'no-store' } },
      ),
    };
  }

  if (!isAuthorizedForRequirement(user.role, requirement)) {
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
