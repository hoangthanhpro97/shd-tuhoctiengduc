import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getAppPool } from '../../../../../lib/server/db';
import { ensureVisitor, getVisitorTokenHash } from '../../../../../lib/server/session';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const revalidate = 0;

const GiftCodeSchema = z.object({ code: z.string().trim().min(3).max(50) }).strict();

function withVisitorCookies(source: NextResponse, target: NextResponse): NextResponse {
  for (const cookie of source.cookies.getAll()) {
    target.cookies.set(cookie);
  }
  return target;
}

export async function POST(request: NextRequest) {
  const sessionResponse = new NextResponse();
  const existingTokenHash = getVisitorTokenHash(request);
  if (!existingTokenHash) {
    await ensureVisitor(request, sessionResponse);
  }

  const body = GiftCodeSchema.safeParse(await request.json().catch(() => null));
  if (!body.success) {
    return withVisitorCookies(
      sessionResponse,
      NextResponse.json(
        { code: 'VALIDATION_FAILED', detail: 'Gift Code không hợp lệ.' },
        { status: 400, headers: { 'cache-control': 'no-store' } },
      ),
    );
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
      return withVisitorCookies(
        sessionResponse,
        NextResponse.json(
          {
            redeemed: true,
            code: 'GIFT_CODE_REDEEMED',
            giftCode: redeemed.code,
            daysGranted: redeemed.days_granted,
          },
          { status: 200, headers: { 'cache-control': 'no-store' } },
        ),
      );
    }

    const existsRes = await pool.query<{ code: string }>(
      `SELECT code FROM gift_codes WHERE code = $1`,
      [normalizedCode],
    );

    if (existsRes.rows.length === 0) {
      return withVisitorCookies(
        sessionResponse,
        NextResponse.json(
          { code: 'GIFT_CODE_NOT_FOUND', detail: 'Gift Code không tồn tại trên hệ thống.' },
          { status: 404, headers: { 'cache-control': 'no-store' } },
        ),
      );
    }

    return withVisitorCookies(
      sessionResponse,
      NextResponse.json(
        {
          code: 'GIFT_CODE_EXPIRED',
          detail: 'Gift Code đã hết hạn, hết lượt sử dụng hoặc đang tạm khóa.',
        },
        { status: 410, headers: { 'cache-control': 'no-store' } },
      ),
    );
  } catch {
    return withVisitorCookies(
      sessionResponse,
      NextResponse.json(
        { code: 'INTERNAL_ERROR', detail: 'Không thể kiểm tra Gift Code vào lúc này.' },
        { status: 500, headers: { 'cache-control': 'no-store' } },
      ),
    );
  }
}
