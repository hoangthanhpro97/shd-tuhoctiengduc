import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import {
  getStudentAccountProfile,
  updateStudentGoal,
} from '../../../../../lib/server/student-account-service';
import { mapDatabaseError, problemResponse } from '../../../../../lib/server/problems';
import { ensureVisitor, getVisitorTokenHash } from '../../../../../lib/server/session';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const revalidate = 0;

const FORBIDDEN_IDOR_PARAMS = ['learnerId', 'learner_id', 'visitorId', 'visitor_id'];

function withVisitorCookies(source: NextResponse, target: NextResponse): NextResponse {
  for (const cookie of source.cookies.getAll()) {
    target.cookies.set(cookie);
  }
  return target;
}

export async function GET(request: NextRequest) {
  for (const key of FORBIDDEN_IDOR_PARAMS) {
    if (request.nextUrl.searchParams.has(key)) {
      return problemResponse(
        400,
        'VALIDATION_FAILED',
        'Yêu cầu không được chỉ định định danh người học khác phiên hiện tại.',
        '/api/v1/account/profile',
      );
    }
  }

  const shouldInitVisitor = request.nextUrl.searchParams.get('init') === '1';
  const sessionResponse = new NextResponse();
  let tokenHash = getVisitorTokenHash(request);

  try {
    if (!tokenHash && shouldInitVisitor) {
      tokenHash = await ensureVisitor(request, sessionResponse);
    }
    const profile = await getStudentAccountProfile(tokenHash);
    return withVisitorCookies(
      sessionResponse,
      NextResponse.json(profile, {
        status: 200,
        headers: { 'cache-control': 'no-store' },
      }),
    );
  } catch (error) {
    console.error(
      'account profile GET failed:',
      error instanceof Error ? error.message : 'unknown error',
    );
    return withVisitorCookies(
      sessionResponse,
      mapDatabaseError(error, '/api/v1/account/profile') as NextResponse,
    );
  }
}

export async function PATCH(request: NextRequest) {
  const sessionResponse = new NextResponse();
  let tokenHash = getVisitorTokenHash(request);

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return problemResponse(400, 'VALIDATION_FAILED', 'Dữ liệu JSON không hợp lệ.', '/api/v1/account/profile');
  }

  try {
    if (!tokenHash) {
      tokenHash = await ensureVisitor(request, sessionResponse);
    }
    await updateStudentGoal(tokenHash, rawBody);
    const updatedProfile = await getStudentAccountProfile(tokenHash);
    return withVisitorCookies(
      sessionResponse,
      NextResponse.json(updatedProfile, {
        status: 200,
        headers: { 'cache-control': 'no-store' },
      }),
    );
  } catch (error) {
    if (error instanceof z.ZodError) {
      return withVisitorCookies(
        sessionResponse,
        problemResponse(
          400,
          'VALIDATION_FAILED',
          error.issues[0]?.message ?? 'Thông tin mục tiêu học tập không hợp lệ.',
          '/api/v1/account/profile',
        ) as NextResponse,
      );
    }
    const message = error instanceof Error ? error.message : String(error);
    if (message.includes('INVALID_ARGUMENT')) {
      return withVisitorCookies(
        sessionResponse,
        problemResponse(400, 'VALIDATION_FAILED', message, '/api/v1/account/profile') as NextResponse,
      );
    }
    console.error('account profile PATCH failed:', message);
    return withVisitorCookies(
      sessionResponse,
      mapDatabaseError(error, '/api/v1/account/profile') as NextResponse,
    );
  }
}
