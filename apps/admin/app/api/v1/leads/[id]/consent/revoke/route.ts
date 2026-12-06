import type { NextRequest } from 'next/server';
import { z } from 'zod';
import { requireAdminApiAccess } from '../../../../../../../lib/server/auth';
import {
  LeadServiceError,
  revokeLeadMarketingConsent,
} from '../../../../../../../lib/server/leads-service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const LeadIdSchema = z.string().uuid('ID hồ sơ Lead không hợp lệ.');

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const access = await requireAdminApiAccess(request, { permission: 'leads:revoke_consent' });
  if (!access.ok) return access.response;

  try {
    const id = LeadIdSchema.parse((await context.params).id);
    const body = await request.json().catch(() => null);
    const result = await revokeLeadMarketingConsent(id, body, access.user);
    return Response.json(result, { headers: { 'cache-control': 'no-store' } });
  } catch (err) {
    if (err instanceof z.ZodError) {
      return Response.json(
        { error: 'VALIDATION_FAILED', detail: err.issues[0]?.message ?? 'ID hồ sơ không hợp lệ.' },
        { status: 400, headers: { 'cache-control': 'no-store' } },
      );
    }
    if (err instanceof LeadServiceError) {
      return Response.json(
        { error: err.code, detail: err.message },
        { status: err.status, headers: { 'cache-control': 'no-store' } },
      );
    }
    return Response.json(
      { error: 'INTERNAL_ERROR', detail: 'Không thể thu hồi Consent của Lead.' },
      { status: 500, headers: { 'cache-control': 'no-store' } },
    );
  }
}
