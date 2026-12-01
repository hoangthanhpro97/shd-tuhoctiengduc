import { getAppPool } from '../../../../../lib/server/db';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const res = await getAppPool().query<{
      key: string;
      value: Record<string, unknown>;
      is_active: boolean;
      updated_at: Date | string;
    }>(
      `SELECT key, value, is_active, updated_at
         FROM site_settings
        WHERE key IN ('top_announcement_bar', 'floating_support_bar')`,
    );

    const byKey = new Map(res.rows.map((row) => [row.key, row]));
    const top = byKey.get('top_announcement_bar');
    const floating = byKey.get('floating_support_bar');

    return Response.json(
      {
        topAnnouncementBar: top
          ? {
              isActive: top.is_active,
              value: top.value,
              updatedAt: new Date(top.updated_at).toISOString(),
            }
          : null,
        floatingSupportBar: floating
          ? {
              isActive: floating.is_active,
              value: floating.value,
              updatedAt: new Date(floating.updated_at).toISOString(),
            }
          : null,
      },
      { headers: { 'cache-control': 'no-store' } },
    );
  } catch {
    return Response.json(
      { topAnnouncementBar: null, floatingSupportBar: null },
      { headers: { 'cache-control': 'no-store' } },
    );
  }
}
