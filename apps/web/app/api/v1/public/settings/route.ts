import {
  CtaBlocksConfigSchema,
  DEFAULT_CTA_BLOCKS_CONFIG,
  DEFAULT_FLOATING_SUPPORT_VALUE,
  DEFAULT_HOMEPAGE_HERO_CONFIG,
  DEFAULT_NAVIGATION_FOOTER_CONFIG,
  DEFAULT_TOP_ANNOUNCEMENT_VALUE,
  FloatingSupportValueSchema,
  HomepageHeroConfigSchema,
  NavigationFooterConfigSchema,
  SITE_SETTING_KEYS,
  TopAnnouncementValueSchema,
  evaluateAnnouncementSchedule,
} from '@shd/contracts';
import type { z } from 'zod';
import { getAppPool } from '../../../../../lib/server/db';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const revalidate = 0;

const NO_STORE_HEADERS = {
  'cache-control': 'no-store, no-cache, must-revalidate, max-age=0',
  pragma: 'no-cache',
  expires: '0',
};

interface PublicSiteSettingRow {
  key: string;
  value: unknown;
  is_active: boolean;
  updated_at: Date | string;
}

function resolveSection<T>(
  row: PublicSiteSettingRow | undefined,
  schema: z.ZodType<T>,
  fallback: T,
) {
  const parsed = schema.safeParse(row?.value ?? fallback);
  return {
    isActive: row?.is_active ?? true,
    value: parsed.success ? parsed.data : fallback,
    updatedAt: row?.updated_at ? new Date(row.updated_at).toISOString() : undefined,
  };
}

function buildFallbackPublicPayload() {
  const topSchedule = evaluateAnnouncementSchedule(true, DEFAULT_TOP_ANNOUNCEMENT_VALUE);
  return {
    homepageHeroConfig: {
      isActive: true,
      value: DEFAULT_HOMEPAGE_HERO_CONFIG,
    },
    topAnnouncementBar: {
      isActive: true,
      value: DEFAULT_TOP_ANNOUNCEMENT_VALUE,
      currentlyVisible: topSchedule.currentlyVisible,
      scheduleStatus: topSchedule.status,
    },
    floatingSupportBar: {
      isActive: true,
      value: DEFAULT_FLOATING_SUPPORT_VALUE,
    },
    ctaBlocksConfig: {
      isActive: true,
      value: DEFAULT_CTA_BLOCKS_CONFIG,
    },
    navigationFooterConfig: {
      isActive: true,
      value: DEFAULT_NAVIGATION_FOOTER_CONFIG,
    },
  };
}

export async function GET() {
  try {
    const res = await getAppPool().query<PublicSiteSettingRow>(
      `SELECT key, value, is_active, updated_at
         FROM site_settings
        WHERE key = ANY($1::text[])`,
      [Array.from(SITE_SETTING_KEYS)],
    );

    const byKey = new Map(res.rows.map((row) => [row.key, row]));

    const homepageHeroConfig = resolveSection(
      byKey.get('homepage_hero_config'),
      HomepageHeroConfigSchema,
      DEFAULT_HOMEPAGE_HERO_CONFIG,
    );

    const topBase = resolveSection(
      byKey.get('top_announcement_bar'),
      TopAnnouncementValueSchema,
      DEFAULT_TOP_ANNOUNCEMENT_VALUE,
    );
    const topSchedule = evaluateAnnouncementSchedule(topBase.isActive, topBase.value);

    const floatingSupportBar = resolveSection(
      byKey.get('floating_support_bar'),
      FloatingSupportValueSchema,
      DEFAULT_FLOATING_SUPPORT_VALUE,
    );

    const ctaBlocksConfig = resolveSection(
      byKey.get('cta_blocks_config'),
      CtaBlocksConfigSchema,
      DEFAULT_CTA_BLOCKS_CONFIG,
    );

    const navigationFooterConfig = resolveSection(
      byKey.get('navigation_footer_config'),
      NavigationFooterConfigSchema,
      DEFAULT_NAVIGATION_FOOTER_CONFIG,
    );

    return Response.json(
      {
        homepageHeroConfig,
        topAnnouncementBar: {
          ...topBase,
          currentlyVisible: topSchedule.currentlyVisible,
          scheduleStatus: topSchedule.status,
        },
        floatingSupportBar,
        ctaBlocksConfig,
        navigationFooterConfig,
      },
      { headers: NO_STORE_HEADERS },
    );
  } catch {
    return Response.json(buildFallbackPublicPayload(), { headers: NO_STORE_HEADERS });
  }
}
