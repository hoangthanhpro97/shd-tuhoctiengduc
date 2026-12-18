import { NextResponse } from 'next/server';
import { z } from 'zod';
import { AttemptModeSchema } from '@shd/contracts';
import { getAppPool } from '../../../../lib/server/db';
import { startAttempt, parseStartResponse } from '../../../../lib/server/attempt-service';
import { recordServerLearningEvent } from '../../../../lib/server/learning-events-service';
import { mapDatabaseError, problemResponse } from '../../../../lib/server/problems';
import { ensureVisitor, getVisitorTokenHash } from '../../../../lib/server/session';
import { examSlugCandidates } from '../../../../data/exam-book-sets';
import { createLocalAttempt, isLocalFallbackAllowed, listLocalAttempts } from '../../../../lib/server/local-attempt-store';

export const runtime = 'nodejs';

const StartAttemptSchema = z.object({ slug: z.string().min(1), mode: AttemptModeSchema.default('exam'), sectionFilter: z.enum(['lesen', 'hoeren', 'all']).default('all') }).strict();

export async function POST(request: import('next/server').NextRequest) {
  const response = new NextResponse();
  try {
    const body = StartAttemptSchema.parse(await request.json());
    const tokenHash = await ensureVisitor(request, response);
    let examManagedInDatabase = false;
    try {
      const version = await getAppPool().query<{ id: string | null; is_active: boolean }>(
        `SELECT ev.id, e.is_active
           FROM exams e
           LEFT JOIN exam_versions ev ON ev.exam_id = e.id AND ev.status = 'published'
          WHERE e.slug = ANY($1::text[])
          ORDER BY (e.is_active = true AND ev.id IS NOT NULL) DESC, array_position($1::text[], e.slug), ev.version_number DESC
          LIMIT 1`,
        [examSlugCandidates(body.slug)],
      );
      const examRow = version.rows[0];
      if (examRow) {
        examManagedInDatabase = true;
      }
      const versionId = examRow && examRow.is_active !== false ? examRow.id : null;
      if (!versionId) throw new Error('CONTENT_NOT_PUBLISHED');
      const state = await startAttempt(tokenHash, versionId, body.mode, body.sectionFilter);
      await recordServerLearningEvent({
        tokenHash,
        attemptId: state.attemptId,
        eventName: 'exam_started',
        userAgent: request.headers.get('user-agent'),
        cookieHeader: request.headers.get('cookie'),
        payload: {
          module: 'online_test',
          sessionId: `exam:${state.attemptId}`,
          skill: body.sectionFilter,
          examSlug: state.slug,
          slug: state.slug,
          mode: body.mode,
          sectionFilter: body.sectionFilter,
          durationSec: 0,
        },
      });
      const payload = parseStartResponse(state);
      const result = NextResponse.json(payload, { status: 201, headers: { 'cache-control': 'no-store' } });
      for (const cookie of response.cookies.getAll()) result.cookies.set(cookie);
      return result;
    } catch (dbError) {
      if (isLocalFallbackAllowed() && !examManagedInDatabase) {
        const local = await createLocalAttempt({
          slug: body.slug,
          mode: body.mode,
          sectionFilter: body.sectionFilter,
          ownerTokenHash: tokenHash,
        });
        if (!local) return problemResponse(404, 'CONTENT_NOT_PUBLISHED', 'Published exam not found.');
        const payload = { ...parseStartResponse(local.state), sectionFilter: body.sectionFilter };
        const result = NextResponse.json(payload, {
          status: 201,
          headers: { 'cache-control': 'no-store', 'x-shd-runtime': 'local-fixture' },
        });
        for (const cookie of response.cookies.getAll()) result.cookies.set(cookie);
        return result;
      }

      if (dbError instanceof Error && dbError.message === 'CONTENT_NOT_PUBLISHED') {
        return problemResponse(404, 'CONTENT_NOT_PUBLISHED', 'Published exam not found.', '/api/v1/attempts');
      }

      const mapped = mapDatabaseError(dbError, '/api/v1/attempts');
      if (mapped.status !== 500) {
        return mapped;
      }
      return problemResponse(
        503,
        'SERVICE_UNAVAILABLE',
        'Attempt persistence database is temporarily unavailable.',
        '/api/v1/attempts',
      );
    }
  } catch (error) {
    if (error instanceof z.ZodError) {
      console.error('start attempt validation failed', error.issues.map((issue) => ({ path: issue.path, code: issue.code })));
      return problemResponse(400, 'VALIDATION_FAILED', 'Invalid attempt request.');
    }
    console.error('start attempt failed', error instanceof Error ? error.message : 'unknown');
    return mapDatabaseError(error);
  }
}

export async function GET(request: import('next/server').NextRequest) {
  const tokenHash = getVisitorTokenHash(request);
  if (!tokenHash) return Response.json({ items: [] }, { headers: { 'cache-control': 'no-store' } });
  const limit = Math.min(20, Math.max(1, Number(request.nextUrl.searchParams.get('limit') ?? 20) || 20));
  try {
    const result = await getAppPool().query<{
      attempt_id: string;
      slug: string;
      title: string;
      status: 'in_progress' | 'submitted' | 'graded';
      mode: 'exam' | 'practice';
      section_filter: 'lesen' | 'hoeren' | 'all';
      answered_count: number;
      total_questions: number;
      started_at: string;
    }>(
      `SELECT ea.id AS attempt_id,
              e.slug,
              e.title,
              ea.status,
              ea.mode,
              ea.section_filter,
              (SELECT count(*)::int FROM attempt_answers aa WHERE aa.attempt_id = ea.id AND aa.selected_option_label IS NOT NULL) AS answered_count,
              (
                SELECT count(*)::int
                FROM questions q
                JOIN sections s ON s.id = q.section_id
                JOIN skills sk ON sk.id = s.skill_id
                WHERE q.version_id = ea.version_id
                  AND (ea.section_filter = 'all' OR lower(sk.code) = ea.section_filter)
              ) AS total_questions,
              ea.started_at
         FROM exam_attempts ea
         JOIN visitors v ON v.id = ea.visitor_id
         JOIN exam_versions ev ON ev.id = ea.version_id
         JOIN exams e ON e.id = ev.exam_id
        WHERE v.visitor_token_hash = $1
        ORDER BY ea.started_at DESC
        LIMIT $2`,
      [tokenHash, limit],
    );
    return Response.json({ items: result.rows.map((row) => ({
      attemptId: row.attempt_id,
      slug: row.slug,
      title: row.title,
      status: row.status,
      mode: row.mode,
      sectionFilter: row.section_filter,
      answeredCount: Number(row.answered_count),
      totalQuestions: Number(row.total_questions),
      startedAt: new Date(row.started_at).toISOString(),
    })) }, { headers: { 'cache-control': 'no-store' } });
  } catch (error) {
    console.warn('attempt history unavailable:', error instanceof Error ? error.message : 'unknown');
    if (isLocalFallbackAllowed()) {
      return Response.json(
        { items: listLocalAttempts(tokenHash, limit) },
        { headers: { 'cache-control': 'no-store', 'x-shd-runtime': 'local-fixture' } },
      );
    }
    const mapped = mapDatabaseError(error, '/api/v1/attempts');
    if (mapped.status !== 500) {
      return mapped;
    }
    return problemResponse(
      503,
      'SERVICE_UNAVAILABLE',
      'Attempt history database is temporarily unavailable.',
      '/api/v1/attempts',
    );
  }
}
