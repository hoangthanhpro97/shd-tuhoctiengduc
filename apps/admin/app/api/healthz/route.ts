export const runtime = 'nodejs';

export function GET() {
  return Response.json(
    { ok: true, service: 'shd-admin' },
    { headers: { 'cache-control': 'no-store' } },
  );
}
