import { NextRequest, NextResponse } from 'next/server';
import { getStudentLearningHub } from '../../../../../lib/server/student-account-service';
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
        '/api/v1/account/learning-hub',
      );
    }
  }

  const tokenHash = getVisitorTokenHash(request);
  try {
    const hub = await getStudentLearningHub(tokenHash);
    return NextResponse.json(hub, {
      status: 200,
      headers: { 'cache-control': 'no-store' },
    });
  } catch (error) {
    console.error(
      'learning-hub GET failed:',
      error instanceof Error ? error.message : 'unknown error',
    );
    return mapDatabaseError(error, '/api/v1/account/learning-hub');
  }
}
