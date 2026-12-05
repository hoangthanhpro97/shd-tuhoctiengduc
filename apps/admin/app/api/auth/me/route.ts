import type { NextRequest } from 'next/server';
import { getPermissionsForRole } from '../../../../lib/permissions';
import { normalizeAdminRole } from '../../../../lib/roles';
import { getRequestAdminSession } from '../../../../lib/server/auth';
import { getAdminEnv } from '../../../../lib/server/env';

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

  const env = getAdminEnv();
  return Response.json(
    {
      authenticated: true,
      user: {
        ...user,
        canonicalRole: normalizeAdminRole(user.role),
      },
      permissions: getPermissionsForRole(user.role),
      runtimeStage: env.runtimeStage,
    },
    { status: 200, headers: { 'cache-control': 'no-store' } },
  );
}
