import { getAdminPool } from '../../../lib/server/db';

export const runtime = 'nodejs';

export async function GET() {
  try {
    await getAdminPool().query('SELECT 1');
    return Response.json(
      { ok: true, service: 'shd-admin', database: 'ready' },
      { headers: { 'cache-control': 'no-store' } },
    );
  } catch {
    return Response.json(
      { ok: false, service: 'shd-admin', database: 'not_ready' },
      { status: 503, headers: { 'cache-control': 'no-store' } },
    );
  }
}
