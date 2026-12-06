import type { NextRequest } from 'next/server';
import { z } from 'zod';
import { requireAdminApiAccess } from '../../../../../../lib/server/auth';
import {
  LeadServiceError,
  revealLeadPhoneNumber,
} from '../../../../../../lib/server/leads-service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const LeadIdSchema = z.string().uuid('ID hồ sơ Lead không hợp lệ.');

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const access = await requireAdminApiAccess(request, { permission: 'leads:reveal_phone' });
  if (!access.ok) return access.response;

  try {
    const id = LeadIdSchema.parse((await context.params).id);
    const result = await revealLeadPhoneNumber(id, access.user);
    if (!result) {
      return Response.json(
        { error: 'NOT_FOUND', detail: 'Không tìm thấy hồ sơ Lead.' },
        { status: 404, headers: { 'cache-control': 'no-store' } },
      );
    }
    return Response.json(result, { headers: { 'cache-control': 'no-store' } });
  } catch (err) {
    if (err instanceof z.ZodError) {
      return Response.json(
        { error: 'VALIDATION_FAILED', detail: err.issues[0]?.message ?? 'ID hồ sơ không hợp lệ.' },
        { status: 400, headers: { 'cache-control': 'no-store' } },
      );
    }
    if (err instanceof LeadServiceError) {
      const headers: Record<string, string> = { 'cache-control': 'no-store' };
      if (err.status === 429) {
        headers['retry-after'] = '300';
      }
      return Response.json({ error: err.code, detail: err.message }, { status: err.status, headers });
    }
    return Response.json(
      { error: 'INTERNAL_ERROR', detail: 'Không thể mở khóa số điện thoại.' },
      { status: 500, headers: { 'cache-control': 'no-store' } },
    );
  }
}
