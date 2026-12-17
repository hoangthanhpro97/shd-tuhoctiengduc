import { NextRequest } from 'next/server';
import { z } from 'zod';
import { SubmitAttemptPayloadSchema } from '@shd/contracts';
import { getAttemptState } from '../../../../../../lib/server/attempt-service';
import { submitAttempt } from '../../../../../../lib/server/grading-service';
import { recordServerLearningEvent } from '../../../../../../lib/server/learning-events-service';
import { mapDatabaseError, problemResponse } from '../../../../../../lib/server/problems';
import { getVisitorTokenHash } from '../../../../../../lib/server/session';
import { getLocalAttempt, gradeLocalAttempt, isLocalFallbackAllowed } from '../../../../../../lib/server/local-attempt-store';

export const runtime = 'nodejs';

export async function POST(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const tokenHash = getVisitorTokenHash(request);
  if (!tokenHash) return problemResponse(401, 'UNAUTHORIZED', 'Visitor session is required.');
  if (isLocalFallbackAllowed() && getLocalAttempt(id, tokenHash)) {
    try {
      const parsed = SubmitAttemptPayloadSchema.parse({ ...(await request.json()), attemptId: id });
      const result = gradeLocalAttempt(id, parsed.timeSpentPerItem ? 'manual' : 'manual', tokenHash);
      if (!result) return problemResponse(404, 'NOT_FOUND', 'Attempt not found.');
      return Response.json(result, { headers: { 'cache-control': 'no-store', 'x-shd-runtime': 'local-fixture' } });
    } catch (error) {
      if (error instanceof z.ZodError) return problemResponse(400, 'VALIDATION_FAILED', 'Invalid submit payload.');
      return mapDatabaseError(error, `/api/v1/attempts/${id}/submit`);
    }
  } else if (!isLocalFallbackAllowed() && id.startsWith('local-')) {
    return problemResponse(404, 'NOT_FOUND', 'Attempt not found.', `/api/v1/attempts/${id}/submit`);
  }
  try {
    const body = SubmitAttemptPayloadSchema.parse({ ...(await request.json()), attemptId: id });
    let startedAtIso: string | null = null;
    let examSlug: string | undefined;
    let sectionFilter: string | undefined;
    try {
      const preState = await getAttemptState(tokenHash, id);
      startedAtIso = preState.startedAt;
      examSlug = preState.slug;
      sectionFilter = preState.sectionFilter;
    } catch {
      // Optional metadata enrichment; never block submit flow
    }
    const graded = await submitAttempt(tokenHash, body);
    const itemDurationTotal = body.timeSpentPerItem
      ? Object.values(body.timeSpentPerItem).reduce(
          (sum, val) => sum + (Number.isFinite(val) && val > 0 ? val : 0),
          0,
        )
      : 0;
    const elapsedDurationSec =
      itemDurationTotal > 0
        ? Math.min(14400, Math.round(itemDurationTotal))
        : startedAtIso
          ? Math.max(
              0,
              Math.min(14400, Math.round((Date.now() - new Date(startedAtIso).getTime()) / 1000)),
            )
          : 0;
    await recordServerLearningEvent({
      tokenHash,
      attemptId: id,
      eventName: 'exam_submitted',
      userAgent: request.headers.get('user-agent'),
      cookieHeader: request.headers.get('cookie'),
      payload: {
        module: 'online_test',
        sessionId: `exam:${id}`,
        skill: sectionFilter ?? 'all',
        ...(examSlug ? { examSlug, slug: examSlug } : {}),
        ...(sectionFilter ? { sectionFilter } : {}),
        durationSec: elapsedDurationSec,
      },
    });
    return Response.json(graded, { headers: { 'cache-control': 'no-store' } });
  } catch (error) {
    console.error('submit attempt failed', error instanceof Error ? error.message : 'unknown');
    if (error instanceof z.ZodError) return problemResponse(400, 'VALIDATION_FAILED', 'Invalid submit payload.');
    return mapDatabaseError(error, `/api/v1/attempts/${id}/submit`);
  }
}
