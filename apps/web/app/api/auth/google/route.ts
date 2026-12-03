import { NextRequest, NextResponse } from 'next/server';
import { ensureVisitor } from '../../../../lib/server/session';

export const runtime = 'nodejs';

export async function GET(request: NextRequest) {
  const url = new URL(request.url);
  const allowDemoAuth = process.env.ALLOW_DEMO_AUTH?.trim().toLowerCase() === 'true';
  if (process.env.NODE_ENV === 'production' && url.searchParams.get('mode') === 'mock' && !allowDemoAuth) {
    return Response.json({ error: 'mock_provider_disabled' }, { status: 404 });
  }
  const response = NextResponse.redirect(new URL('/tai-khoan?auth=mock', request.url));
  response.cookies.set('shd_auth_session', `mock-${crypto.randomUUID()}`, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 60 * 60 * 24 * 30,
  });
  await ensureVisitor(request, response);
  return response;
}
