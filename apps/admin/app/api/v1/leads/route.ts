import type { NextRequest } from 'next/server';
import { requireAdminApiAccess } from '../../../../lib/server/auth';
import { listAdminLeads } from '../../../../lib/server/leads-service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const access = await requireAdminApiAccess(request, { permission: 'leads:read' });
  if (!access.ok) return access.response;

  try {
    const sp = request.nextUrl.searchParams;
    const rawPage = Number(sp.get('page') ?? 1);
    const rawPageSize = Number(sp.get('pageSize') ?? 20);
    const sourceParam = sp.get('source') === 'demo' ? 'demo' : 'live';

    const data = await listAdminLeads(access.user, {
      q: sp.get('q') ?? undefined,
      program: sp.get('program') ?? undefined,
      tier: sp.get('tier') ?? undefined,
      lifecycleGroup: sp.get('lifecycleGroup') ?? undefined,
      crmStatus: sp.get('crmStatus') ?? undefined,
      consentStatus: sp.get('consentStatus') ?? undefined,
      guardianStatus: sp.get('guardianStatus') ?? undefined,
      pqlSegment: sp.get('pqlSegment') ?? undefined,
      channel: sp.get('channel') ?? undefined,
      utmCampaign: sp.get('utmCampaign') ?? undefined,
      triggerSlug: sp.get('triggerSlug') ?? undefined,
      source: sourceParam,
      page: Number.isFinite(rawPage) ? rawPage : 1,
      pageSize: Number.isFinite(rawPageSize) ? rawPageSize : 20,
    });
    return Response.json(data, { headers: { 'cache-control': 'no-store' } });
  } catch {
    return Response.json(
      { error: 'INTERNAL_ERROR', detail: 'Không thể tải danh sách Lead.' },
      { status: 500, headers: { 'cache-control': 'no-store' } },
    );
  }
}
