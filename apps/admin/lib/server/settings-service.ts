import 'server-only';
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
  UpdateSiteSettingPayloadSchema,
  evaluateAnnouncementSchedule,
  type CtaBlocksConfig,
  type FloatingSupportValue,
  type FullSiteSettingsBundle,
  type HomepageHeroConfig,
  type NavigationFooterConfig,
  type SiteSettingEnvelope,
  type SiteSettingKey,
  type TopAnnouncementValue,
  type UpdateSiteSettingPayload,
} from '@shd/contracts';
import type { z } from 'zod';
import type { AdminUser } from '../roles';
import { listAdminAuditLogs, recordAdminAuditLog, type AdminAuditRecord } from './audit';
import { getAdminPool } from './db';

export {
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
  UpdateSiteSettingPayloadSchema,
  evaluateAnnouncementSchedule,
  type CtaBlocksConfig,
  type FloatingSupportValue,
  type HomepageHeroConfig,
  type NavigationFooterConfig,
  type SiteSettingKey,
  type TopAnnouncementValue,
  type UpdateSiteSettingPayload,
};

export interface AdminSiteSettingsPayload extends FullSiteSettingsBundle {
  auditLogs: AdminAuditRecord[];
}

interface SiteSettingRow {
  key: string;
  value: unknown;
  is_active: boolean;
  updated_at: Date | string;
  updated_by: string | null;
}

function resolveSettingEnvelope<K extends SiteSettingKey, T>(
  key: K,
  row: SiteSettingRow | undefined,
  schema: z.ZodType<T>,
  fallbackValue: T,
  fallbackIso: string,
): SiteSettingEnvelope<T> {
  const parsed = schema.safeParse(row?.value ?? fallbackValue);
  return {
    key,
    isActive: row?.is_active ?? true,
    value: parsed.success ? parsed.data : fallbackValue,
    updatedAt: row?.updated_at ? new Date(row.updated_at).toISOString() : fallbackIso,
    updatedBy: row?.updated_by ?? null,
  };
}

export async function getAdminSiteSettings(): Promise<AdminSiteSettingsPayload> {
  const pool = getAdminPool();
  const [settingsRes, allAuditLogs] = await Promise.all([
    pool.query<SiteSettingRow>(
      `SELECT key, value, is_active, updated_at, updated_by
         FROM site_settings
        WHERE key = ANY($1::text[])`,
      [Array.from(SITE_SETTING_KEYS)],
    ),
    listAdminAuditLogs(40).catch(() => [] as AdminAuditRecord[]),
  ]);

  const byKey = new Map(settingsRes.rows.map((row) => [row.key, row]));
  const fallbackIso = new Date().toISOString();

  const homepageHeroConfig = resolveSettingEnvelope(
    'homepage_hero_config',
    byKey.get('homepage_hero_config'),
    HomepageHeroConfigSchema,
    DEFAULT_HOMEPAGE_HERO_CONFIG,
    fallbackIso,
  );

  const topBase = resolveSettingEnvelope(
    'top_announcement_bar',
    byKey.get('top_announcement_bar'),
    TopAnnouncementValueSchema,
    DEFAULT_TOP_ANNOUNCEMENT_VALUE,
    fallbackIso,
  );
  const topSchedule = evaluateAnnouncementSchedule(topBase.isActive, topBase.value);

  const floatingSupportBar = resolveSettingEnvelope(
    'floating_support_bar',
    byKey.get('floating_support_bar'),
    FloatingSupportValueSchema,
    DEFAULT_FLOATING_SUPPORT_VALUE,
    fallbackIso,
  );

  const ctaBlocksConfig = resolveSettingEnvelope(
    'cta_blocks_config',
    byKey.get('cta_blocks_config'),
    CtaBlocksConfigSchema,
    DEFAULT_CTA_BLOCKS_CONFIG,
    fallbackIso,
  );

  const navigationFooterConfig = resolveSettingEnvelope(
    'navigation_footer_config',
    byKey.get('navigation_footer_config'),
    NavigationFooterConfigSchema,
    DEFAULT_NAVIGATION_FOOTER_CONFIG,
    fallbackIso,
  );

  const auditLogs = allAuditLogs
    .filter(
      (entry) => entry.targetType === 'site_settings' || entry.action === 'UPDATE_SITE_SETTING',
    )
    .slice(0, 20);

  return {
    homepageHeroConfig,
    topAnnouncementBar: {
      ...topBase,
      currentlyVisible: topSchedule.currentlyVisible,
      scheduleStatus: topSchedule.status,
    },
    floatingSupportBar,
    ctaBlocksConfig,
    navigationFooterConfig,
    auditLogs,
  };
}

export async function updateAdminSiteSetting(
  input: { key: SiteSettingKey; isActive: boolean; value: unknown } | UpdateSiteSettingPayload,
  actor: AdminUser,
): Promise<AdminSiteSettingsPayload> {
  const parsed = UpdateSiteSettingPayloadSchema.parse(input);

  await getAdminPool().query(
    `INSERT INTO site_settings ("key", "value", "is_active", "updated_at", "updated_by")
     VALUES ($1, $2::jsonb, $3, now(), $4)
     ON CONFLICT ("key") DO UPDATE SET
       "value" = EXCLUDED."value",
       "is_active" = EXCLUDED."is_active",
       "updated_at" = now(),
       "updated_by" = EXCLUDED."updated_by"`,
    [parsed.key, JSON.stringify(parsed.value), parsed.isActive, actor.email],
  );

  await recordAdminAuditLog({
    actorEmail: actor.email,
    actorRole: actor.role,
    action: 'UPDATE_SITE_SETTING',
    targetType: 'site_settings',
    targetId: parsed.key,
    metadata: {
      isActive: parsed.isActive,
      key: parsed.key,
    },
  });

  return getAdminSiteSettings();
}
