import type { NextRequest } from 'next/server';
import { requireAdminApiAccess } from '../../../../lib/server/auth';
import { listMediaVault } from '../../../../lib/server/media-service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const access = await requireAdminApiAccess(request, { permission: 'media:read' });
  if (!access.ok) return access.response;

  try {
    const sp = request.nextUrl.searchParams;
    const data = await listMediaVault({
      type: sp.get('type') ?? 'all',
      status: sp.get('status') ?? 'all',
      q: sp.get('q') ?? undefined,
    });
    return Response.json(data, { headers: { 'cache-control': 'no-store' } });
  } catch {
    return Response.json(
      { error: 'INTERNAL_ERROR', detail: 'Không thể tải danh sách tài nguyên Media.' },
      { status: 500, headers: { 'cache-control': 'no-store' } },
    );
  }
}
