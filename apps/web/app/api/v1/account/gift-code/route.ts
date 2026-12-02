import { NextRequest } from 'next/server';
import { z } from 'zod';
import { getAppPool } from '../../../../../lib/server/db';
import { getVisitorTokenHash } from '../../../../../lib/server/session';

export const runtime = 'nodejs';

const GiftCodeSchema = z.object({ code: z.string().trim().min(3).max(50) }).strict();

export async function POST(request: NextRequest) {
  const tokenHash = getVisitorTokenHash(request);
  if (!tokenHash) {
    return Response.json({ code: 'UNAUTHORIZED', detail: 'Visitor session is required.' }, { status: 401 });
  }

  const body = GiftCodeSchema.safeParse(await request.json().catch(() => null));
  if (!body.success) {
    return Response.json({ code: 'VALIDATION_FAILED', detail: 'Gift Code không hợp lệ.' }, { status: 400 });
  }

  const normalizedCode = body.data.code.toUpperCase();
  const pool = getAppPool();

  try {
    const updateRes = await pool.query<{ code: string; days_granted: number }>(
      `UPDATE gift_codes
          SET used_count = used_count + 1,
              updated_at = NOW()
        WHERE code = $1
          AND is_active = true
          AND (expires_at IS NULL OR expires_at > NOW())
          AND used_count < max_uses
        RETURNING code, days_granted`,
      [normalizedCode],
    );

    const redeemed = updateRes.rows[0];
    if (redeemed) {
      return Response.json(
        {
          redeemed: true,
          code: 'GIFT_CODE_REDEEMED',
          giftCode: redeemed.code,
          daysGranted: redeemed.days_granted,
        },
        { status: 200 },
      );
    }

    const existsRes = await pool.query<{ code: string }>(
      `SELECT code FROM gift_codes WHERE code = $1`,
      [normalizedCode],
    );

    if (existsRes.rows.length === 0) {
      return Response.json(
        { code: 'GIFT_CODE_NOT_FOUND', detail: 'Gift Code không tồn tại trên hệ thống.' },
        { status: 404 },
      );
    }

    return Response.json(
      {
        code: 'GIFT_CODE_EXPIRED',
        detail: 'Gift Code đã hết hạn, hết lượt sử dụng hoặc đang tạm khóa.',
      },
      { status: 410 },
    );
  } catch {
    return Response.json(
      { code: 'INTERNAL_ERROR', detail: 'Không thể kiểm tra Gift Code vào lúc này.' },
      { status: 500 },
    );
  }
}
