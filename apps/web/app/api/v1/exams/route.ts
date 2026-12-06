import { listPublicExams } from '../../../../lib/server/catalog-service';
import { problemResponse } from '../../../../lib/server/problems';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    return Response.json({ items: await listPublicExams() }, {
      headers: { 'cache-control': 'no-store' },
    });
  } catch {
    return problemResponse(500, 'INTERNAL_ERROR', 'Unable to load exam catalog.');
  }
}
