import type { NextRequest } from 'next/server';
import { requireAdminApiAccess } from '../../../../lib/server/auth';
import { listAdminLeads } from '../../../../lib/server/leads-service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const access = await requireAdminApiAccess(request, { permission: 'leads:read' });
  if (!access.ok) return access.response;

  try {
    const searchParams = request.nextUrl.searchParams;
    const data = await listAdminLeads(access.user, {
      q: searchParams.get('q') ?? undefined,
      program: searchParams.get('program') ?? undefined,
      crmStatus: searchParams.get('crmStatus') ?? undefined,
    });
    return Response.json(data, { headers: { 'cache-control': 'no-store' } });
  } catch {
    return Response.json(
      { error: 'INTERNAL_ERROR', detail: 'Không thể tải danh sách Lead.' },
      { status: 500, headers: { 'cache-control': 'no-store' } },
    );
  }
}
