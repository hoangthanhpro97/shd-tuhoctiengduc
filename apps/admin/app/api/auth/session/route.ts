import type { NextRequest } from 'next/server';
import { getRequestAdminSession } from '../../../../lib/server/auth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const user = await getRequestAdminSession(request);
  if (!user) {
    return Response.json(
      { authenticated: false, user: null },
      { status: 401, headers: { 'cache-control': 'no-store' } },
    );
  }
  return Response.json(
    { authenticated: true, user },
    { status: 200, headers: { 'cache-control': 'no-store' } },
  );
}
