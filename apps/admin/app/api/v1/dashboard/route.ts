import type { NextRequest } from 'next/server';
import { requireAdminApiAccess } from '../../../../lib/server/auth';
import { getDashboardKpiData } from '../../../../lib/server/kpi-service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const access = await requireAdminApiAccess(request, { permission: 'dashboard:read' });
  if (!access.ok) return access.response;

  try {
    const searchParams = request.nextUrl.searchParams;
    const data = await getDashboardKpiData({
      range: searchParams.get('range'),
      standard: searchParams.get('standard'),
      skill: searchParams.get('skill'),
      examScope: searchParams.get('examScope'),
      dataOrigin: searchParams.get('dataOrigin'),
      actorRole: access.user.role,
    });
    return Response.json(data, { headers: { 'cache-control': 'no-store' } });
  } catch (err) {
    console.error('dashboard GET error:', err instanceof Error ? err.message : 'unknown');
    return Response.json(
      { error: 'INTERNAL_ERROR', detail: 'Không thể tải dữ liệu KPI từ PostgreSQL.' },
      { status: 500, headers: { 'cache-control': 'no-store' } },
    );
  }
}
