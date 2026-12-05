import type { NextRequest } from 'next/server';
import { z } from 'zod';
import { listAdminAuditLogs } from '../../../../lib/server/audit';
import { requireAdminApiAccess } from '../../../../lib/server/auth';
import {
  createStaffUser,
  listStaffUsers,
  StaffServiceError,
} from '../../../../lib/server/staff-service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const access = await requireAdminApiAccess(request, { permission: 'staff:read' });
  if (!access.ok) return access.response;

  try {
    const [items, recentLogs] = await Promise.all([listStaffUsers(), listAdminAuditLogs(40)]);
    const staffActions = new Set([
      'ADMIN_LOGIN',
      'STAFF_LOGOUT',
      'CREATE_STAFF_USER',
      'UPDATE_STAFF_USER',
      'REVOKE_STAFF_SESSIONS',
    ]);
    const auditLogs = recentLogs.filter((log) => staffActions.has(log.action));
    return Response.json({ items, auditLogs }, { headers: { 'cache-control': 'no-store' } });
  } catch {
    return Response.json(
      { error: 'INTERNAL_ERROR', detail: 'Không thể tải danh sách nhân sự.' },
      { status: 500, headers: { 'cache-control': 'no-store' } },
    );
  }
}

export async function POST(request: NextRequest) {
  const access = await requireAdminApiAccess(request, { permission: 'staff:manage' });
  if (!access.ok) return access.response;

  try {
    const rawBody = await request.json().catch(() => null);
    const item = await createStaffUser(rawBody, access.user);
    return Response.json({ item }, { status: 201, headers: { 'cache-control': 'no-store' } });
  } catch (err) {
    if (err instanceof z.ZodError) {
      return Response.json(
        { error: 'VALIDATION_FAILED', detail: err.issues[0]?.message ?? 'Thông tin nhân sự không hợp lệ.' },
        { status: 400, headers: { 'cache-control': 'no-store' } },
      );
    }
    if (err instanceof StaffServiceError) {
      return Response.json(
        { error: err.code, detail: err.message },
        { status: err.status, headers: { 'cache-control': 'no-store' } },
      );
    }
    return Response.json(
      { error: 'INTERNAL_ERROR', detail: 'Không thể tạo tài khoản nhân sự.' },
      { status: 500, headers: { 'cache-control': 'no-store' } },
    );
  }
}
