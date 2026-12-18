import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import {
  getStudentAccountProfile,
  revokeStudentCareerConsent,
} from '../../../../../lib/server/student-account-service';
import { mapDatabaseError, problemResponse } from '../../../../../lib/server/problems';
import { getVisitorTokenHash } from '../../../../../lib/server/session';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const revalidate = 0;

const FORBIDDEN_IDOR_PARAMS = ['learnerId', 'learner_id', 'visitorId', 'visitor_id'];

export async function GET(request: NextRequest) {
  for (const key of FORBIDDEN_IDOR_PARAMS) {
    if (request.nextUrl.searchParams.has(key)) {
      return problemResponse(
        400,
        'VALIDATION_FAILED',
        'Yêu cầu không được chỉ định định danh người học khác phiên hiện tại.',
        '/api/v1/account/consents',
      );
    }
  }

  const tokenHash = getVisitorTokenHash(request);
  try {
    const profile = await getStudentAccountProfile(tokenHash);
    return NextResponse.json(
      {
        hasLearnerProfile: profile.hasLearnerProfile,
        guardian: profile.guardian,
        marketingOptedOut: profile.marketingOptedOut,
        marketingOptOutAt: profile.marketingOptOutAt,
        consents: profile.consents,
      },
      { status: 200, headers: { 'cache-control': 'no-store' } },
    );
  } catch (error) {
    console.error(
      'account consents GET failed:',
      error instanceof Error ? error.message : 'unknown error',
    );
    return mapDatabaseError(error, '/api/v1/account/consents');
  }
}

export async function POST(request: NextRequest) {
  const tokenHash = getVisitorTokenHash(request);
  if (!tokenHash) {
    return problemResponse(
      401,
      'UNAUTHORIZED',
      'Cần có phiên học tập hợp lệ để thực hiện thay đổi quyền riêng tư.',
      '/api/v1/account/consents',
    );
  }

  let rawBody: unknown;
  try {
    rawBody = await request.json().catch(() => ({}));
  } catch {
    rawBody = {};
  }

  try {
    const outcome = await revokeStudentCareerConsent(tokenHash, rawBody);
    const refreshed = await getStudentAccountProfile(tokenHash);
    return NextResponse.json(
      {
        ...outcome,
        hasLearnerProfile: refreshed.hasLearnerProfile,
        guardian: refreshed.guardian,
        marketingOptedOut: refreshed.marketingOptedOut,
        marketingOptOutAt: refreshed.marketingOptOutAt,
        consents: refreshed.consents,
      },
      { status: 200, headers: { 'cache-control': 'no-store' } },
    );
  } catch (error) {
    if (error instanceof z.ZodError) {
      return problemResponse(
        400,
        'VALIDATION_FAILED',
        error.issues[0]?.message ?? 'Yêu cầu thu hồi đồng ý không hợp lệ.',
        '/api/v1/account/consents',
      );
    }
    const message = error instanceof Error ? error.message : String(error);
    if (message.includes('PRECONDITION_FAILED')) {
      return problemResponse(
        409,
        'CONFLICT',
        'Phiên hiện tại chưa có hồ sơ đồng ý dữ liệu đã xác thực OTP qua Lead Gate.',
        '/api/v1/account/consents',
      );
    }
    console.error('account consents POST failed:', message);
    return mapDatabaseError(error, '/api/v1/account/consents');
  }
}
