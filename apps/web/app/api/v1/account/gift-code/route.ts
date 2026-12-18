import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import {
  getStudentAccountProfile,
  redeemGiftCodeForVisitor,
} from '../../../../../lib/server/student-account-service';
import { mapDatabaseError, problemResponse } from '../../../../../lib/server/problems';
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

export async function GET(request: NextRequest) {
  const tokenHash = getVisitorTokenHash(request);
  if (!tokenHash) {
    return NextResponse.json(
      { activeGiftPass: null, items: [] },
      { status: 200, headers: { 'cache-control': 'no-store' } },
    );
  }
  try {
    const profile = await getStudentAccountProfile(tokenHash);
    return NextResponse.json(
      {
        activeGiftPass: profile.activeGiftPass,
        items: profile.giftRedemptions,
      },
      { status: 200, headers: { 'cache-control': 'no-store' } },
    );
  } catch (error) {
    console.error(
      'gift-code GET failed:',
      error instanceof Error ? error.message : 'unknown error',
    );
    return mapDatabaseError(error, '/api/v1/account/gift-code');
  }
}

export async function POST(request: NextRequest) {
  const sessionResponse = new NextResponse();
  let tokenHash = getVisitorTokenHash(request);
  try {
    if (!tokenHash) {
      tokenHash = await ensureVisitor(request, sessionResponse);
    }
  } catch {
    return withVisitorCookies(
      sessionResponse,
      NextResponse.json(
        { code: 'SERVICE_UNAVAILABLE', detail: 'Không thể khởi tạo phiên học tập.' },
        { status: 503, headers: { 'cache-control': 'no-store' } },
      ),
    );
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

  try {
    const result = await redeemGiftCodeForVisitor(tokenHash, normalizedCode);
    if (result.redeemed) {
      return withVisitorCookies(
        sessionResponse,
        NextResponse.json(
          {
            redeemed: true,
            code: 'GIFT_CODE_REDEEMED',
            giftCode: result.giftCode,
            daysGranted: result.daysGranted,
          },
          { status: 200, headers: { 'cache-control': 'no-store' } },
        ),
      );
    }

    if (result.status === 'NOT_FOUND') {
      return withVisitorCookies(
        sessionResponse,
        NextResponse.json(
          { code: 'GIFT_CODE_NOT_FOUND', detail: 'Gift Code không tồn tại trên hệ thống.' },
          { status: 404, headers: { 'cache-control': 'no-store' } },
        ),
      );
    }

    if (result.status === 'INVALID') {
      return withVisitorCookies(
        sessionResponse,
        NextResponse.json(
          { code: 'VALIDATION_FAILED', detail: 'Gift Code không hợp lệ.' },
          { status: 400, headers: { 'cache-control': 'no-store' } },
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
  } catch (error) {
    if (error instanceof Error && error.message.includes('UNAUTHORIZED')) {
      return withVisitorCookies(
        sessionResponse,
        problemResponse(401, 'UNAUTHORIZED', 'Phiên không hợp lệ.', '/api/v1/account/gift-code') as NextResponse,
      );
    }
    return withVisitorCookies(
      sessionResponse,
      NextResponse.json(
        { code: 'INTERNAL_ERROR', detail: 'Không thể kiểm tra Gift Code vào lúc này.' },
        { status: 500, headers: { 'cache-control': 'no-store' } },
      ),
    );
  }
}
