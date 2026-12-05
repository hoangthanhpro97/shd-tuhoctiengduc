import { NextResponse, type NextRequest } from 'next/server';
import { ADMIN_SESSION_COOKIE, getRequestAdminSession } from '../../../../lib/server/auth';
import { revokeCurrentStaffSession } from '../../../../lib/server/staff-service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  const user = await getRequestAdminSession(request).catch(() => null);
  await revokeCurrentStaffSession(user).catch(() => undefined);

  const response = NextResponse.json(
    { ok: true },
    { status: 200, headers: { 'cache-control': 'no-store' } },
  );
  response.cookies.set({
    name: ADMIN_SESSION_COOKIE,
    value: '',
    path: '/',
    maxAge: 0,
  });
  return response;
}
