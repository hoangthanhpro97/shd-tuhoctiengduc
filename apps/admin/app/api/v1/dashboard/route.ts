import type { NextRequest } from 'next/server';
import { requireAdminApiAccess } from '../../../../lib/server/auth';
import { getDashboardKpiData } from '../../../../lib/server/kpi-service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const access = requireAdminApiAccess(request, ['super_admin', 'teacher', 'consultant']);
  if (!access.ok) return access.response;
  try {
    const data = await getDashboardKpiData();
    return Response.json(data, { headers: { 'cache-control': 'no-store' } });
  } catch {
    return Response.json(
      { error: 'INTERNAL_ERROR', detail: 'Không thể tải dữ liệu KPI từ PostgreSQL.' },
      { status: 500, headers: { 'cache-control': 'no-store' } },
    );
  }
}
