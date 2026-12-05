import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { getCookieOptions } from '../../../../lib/server/auth';
import {
  authenticateStaffUser,
  StaffLoginSchema,
  StaffServiceError,
} from '../../../../lib/server/staff-service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  try {
    const rawBody = await request.json().catch(() => null);
    const body = StaffLoginSchema.parse(rawBody);
    const { user, token } = await authenticateStaffUser({
      email: body.email,
      password: body.password,
      userAgent: request.headers.get('user-agent'),
      ipAddress: request.headers.get('x-forwarded-for') ?? request.headers.get('x-real-ip'),
    });

    const response = NextResponse.json(
      { ok: true, user },
      { status: 200, headers: { 'cache-control': 'no-store' } },
    );
    response.cookies.set({ ...getCookieOptions(), value: token });
    return response;
  } catch (err) {
    if (err instanceof z.ZodError) {
      return Response.json(
        { error: 'VALIDATION_FAILED', detail: err.issues[0]?.message ?? 'Thông tin đăng nhập không hợp lệ.' },
        { status: 400, headers: { 'cache-control': 'no-store' } },
      );
    }
    if (err instanceof StaffServiceError) {
      return Response.json(
        { error: err.code, detail: err.message },
        { status: err.status, headers: { 'cache-control': 'no-store' } },
      );
    }
    return Response.json(
      { error: 'INTERNAL_ERROR', detail: 'Không thể xác thực tài khoản nhân sự.' },
      { status: 500, headers: { 'cache-control': 'no-store' } },
    );
  }
}
