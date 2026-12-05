import type { NextRequest } from 'next/server';
import { validateRawExamJson } from '../../../../../../lib/exam-workflow';
import { requireAdminApiAccess } from '../../../../../../lib/server/auth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  const access = await requireAdminApiAccess(request, { permission: 'exams:edit' });
  if (!access.ok) return access.response;

  let body: unknown;
  try {
    body = await request.json();
  } catch (err) {
    return Response.json(
      {
        valid: false,
        error: 'INVALID_JSON',
        errors: [
          {
            path: '(syntax)',
            message:
              err instanceof Error ? `Cú pháp JSON không hợp lệ: ${err.message}` : 'Cú pháp JSON không hợp lệ.',
          },
        ],
        metadata: null,
        report: null,
      },
      { status: 400, headers: { 'cache-control': 'no-store' } },
    );
  }

  let targetPayload: unknown = body;
  if (body && typeof body === 'object' && !Array.isArray(body)) {
    const obj = body as Record<string, unknown>;
    if (typeof obj.rawJson === 'string') {
      try {
        targetPayload = JSON.parse(obj.rawJson);
      } catch (err) {
        return Response.json(
          {
            valid: false,
            error: 'INVALID_JSON',
            errors: [
              {
                path: '(syntax)',
                message:
                  err instanceof Error
                    ? `Cú pháp JSON không hợp lệ: ${err.message}`
                    : 'Chuỗi rawJson không phải JSON hợp lệ.',
              },
            ],
            metadata: null,
            report: null,
          },
          { status: 400, headers: { 'cache-control': 'no-store' } },
        );
      }
    } else if ('payload' in obj && !('examMetadata' in obj)) {
      targetPayload = obj.payload;
    }
  }

  const result = validateRawExamJson(targetPayload);
  return Response.json(result, {
    status: 200,
    headers: { 'cache-control': 'no-store' },
  });
}
