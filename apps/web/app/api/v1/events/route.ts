import { NextRequest, NextResponse } from 'next/server';
import { MAX_EVENT_PAYLOAD_BYTES } from '../../../../lib/learning-events-contract';
import { recordClientLearningEvent } from '../../../../lib/server/learning-events-service';
import { problemResponse } from '../../../../lib/server/problems';
import { ensureVisitor } from '../../../../lib/server/session';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  let rawText = '';
  try {
    rawText = await request.text();
  } catch {
    return problemResponse(400, 'VALIDATION_FAILED', 'Unable to read request body.', '/api/v1/events');
  }

  if (Buffer.byteLength(rawText, 'utf8') > MAX_EVENT_PAYLOAD_BYTES * 2) {
    return problemResponse(
      400,
      'VALIDATION_FAILED',
      'Event payload exceeds allowed limit.',
      '/api/v1/events',
    );
  }

  let parsedJson: unknown;
  try {
    parsedJson = rawText ? JSON.parse(rawText) : {};
  } catch {
    return problemResponse(400, 'VALIDATION_FAILED', 'Invalid JSON body.', '/api/v1/events');
  }

  const cookieSink = new NextResponse();
  let tokenHash: string;
  try {
    tokenHash = await ensureVisitor(request, cookieSink);
  } catch {
    return problemResponse(
      503,
      'SERVICE_UNAVAILABLE',
      'Visitor session could not be initialized.',
      '/api/v1/events',
    );
  }

  try {
    const outcome = await recordClientLearningEvent({
      tokenHash,
      rawBody: parsedJson,
      userAgent: request.headers.get('user-agent'),
      cookieHeader: request.headers.get('cookie'),
    });

    if (outcome.status === 400) {
      return problemResponse(400, outcome.code, outcome.detail, '/api/v1/events');
    }
    if (outcome.status === 429) {
      return problemResponse(429, outcome.code, outcome.detail, '/api/v1/events');
    }

    const response = NextResponse.json(outcome.body, {
      status: 200,
      headers: { 'cache-control': 'no-store' },
    });
    for (const cookie of cookieSink.cookies.getAll()) {
      response.cookies.set(cookie);
    }
    return response;
  } catch {
    // Non-critical telemetry endpoint fails closed on internal DB outage without leaking stack traces
    return NextResponse.json(
      { ok: true, recorded: false },
      { status: 202, headers: { 'cache-control': 'no-store' } },
    );
  }
}
