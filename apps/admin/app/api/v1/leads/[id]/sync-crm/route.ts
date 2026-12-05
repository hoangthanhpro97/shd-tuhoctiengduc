import type { NextRequest } from 'next/server';
import { requireAdminApiAccess } from '../../../../../../lib/server/auth';
import { syncLeadToOneCenterCrm } from '../../../../../../lib/server/leads-service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const access = await requireAdminApiAccess(request, { permission: 'leads:sync_crm' });
  if (!access.ok) return access.response;

  const { id } = await context.params;
  try {
    const result = await syncLeadToOneCenterCrm(id, access.user);
    if (!result) {
      return Response.json(
        { error: 'NOT_FOUND', detail: 'Không tìm thấy hồ sơ Lead.' },
        { status: 404, headers: { 'cache-control': 'no-store' } },
      );
    }
    return Response.json(result, { headers: { 'cache-control': 'no-store' } });
  } catch {
    return Response.json(
      { error: 'INTERNAL_ERROR', detail: 'Không thể đồng bộ One Center CRM.' },
      { status: 500, headers: { 'cache-control': 'no-store' } },
    );
  }
}
