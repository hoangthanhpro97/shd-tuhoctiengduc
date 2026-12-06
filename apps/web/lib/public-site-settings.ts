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
  TopAnnouncementValueSchema,
  evaluateAnnouncementSchedule,
  sanitizeContactHref,
  sanitizePublicHref,
  type AnnouncementScheduleStatus,
  type CtaBlocksConfig,
  type FloatingSupportCard,
  type FloatingSupportValue,
  type HomepageHeroConfig,
  type NavigationFooterConfig,
  type TopAnnouncementValue,
} from '@shd/contracts';

export type {
  AnnouncementScheduleStatus,
  CtaBlocksConfig,
  FloatingSupportCard,
  FloatingSupportValue,
  HomepageHeroConfig,
  NavigationFooterConfig,
  TopAnnouncementValue,
};

export { sanitizeContactHref, sanitizePublicHref, evaluateAnnouncementSchedule };

export interface TopAnnouncementConfig extends TopAnnouncementValue {
  isActive: boolean;
  currentlyVisible: boolean;
  scheduleStatus: AnnouncementScheduleStatus;
  updatedAt?: string;
}

export interface FloatingSupportConfig extends FloatingSupportValue {
  isActive: boolean;
  updatedAt?: string;
}

export interface HomepageHeroClientConfig extends HomepageHeroConfig {
  isActive: boolean;
  updatedAt?: string;
}

export interface CtaBlocksClientConfig extends CtaBlocksConfig {
  isActive: boolean;
  updatedAt?: string;
}

export interface NavigationFooterClientConfig extends NavigationFooterConfig {
  isActive: boolean;
  updatedAt?: string;
}

export interface PublicSiteSettingsPayload {
  homepageHeroConfig: HomepageHeroClientConfig;
  topAnnouncementBar: TopAnnouncementConfig;
  floatingSupportBar: FloatingSupportConfig;
  ctaBlocksConfig: CtaBlocksClientConfig;
  navigationFooterConfig: NavigationFooterClientConfig;
}

export const DEFAULT_TOP_ANNOUNCEMENT: TopAnnouncementConfig = {
  ...DEFAULT_TOP_ANNOUNCEMENT_VALUE,
  isActive: true,
  currentlyVisible: true,
  scheduleStatus: 'active',
};

export const DEFAULT_FLOATING_SUPPORT: FloatingSupportConfig = {
  ...DEFAULT_FLOATING_SUPPORT_VALUE,
  isActive: true,
};

export const DEFAULT_HOMEPAGE_HERO: HomepageHeroClientConfig = {
  ...DEFAULT_HOMEPAGE_HERO_CONFIG,
  isActive: true,
};

export const DEFAULT_CTA_BLOCKS: CtaBlocksClientConfig = {
  ...DEFAULT_CTA_BLOCKS_CONFIG,
  isActive: true,
};

export const DEFAULT_NAVIGATION_FOOTER: NavigationFooterClientConfig = {
  ...DEFAULT_NAVIGATION_FOOTER_CONFIG,
  isActive: true,
};

export function buildDefaultPublicSiteSettings(): PublicSiteSettingsPayload {
  return {
    homepageHeroConfig: DEFAULT_HOMEPAGE_HERO,
    topAnnouncementBar: DEFAULT_TOP_ANNOUNCEMENT,
    floatingSupportBar: DEFAULT_FLOATING_SUPPORT,
    ctaBlocksConfig: DEFAULT_CTA_BLOCKS,
    navigationFooterConfig: DEFAULT_NAVIGATION_FOOTER,
  };
}

interface RawSectionJson {
  isActive?: unknown;
  value?: unknown;
  currentlyVisible?: unknown;
  scheduleStatus?: unknown;
  updatedAt?: unknown;
}

export function parsePublicSiteSettingsJson(rawJson: unknown): PublicSiteSettingsPayload {
  if (!rawJson || typeof rawJson !== 'object') {
    return buildDefaultPublicSiteSettings();
  }

  const root = rawJson as Record<string, RawSectionJson | null | undefined>;

  const heroRaw = root.homepageHeroConfig;
  const heroParsed = HomepageHeroConfigSchema.safeParse(heroRaw?.value ?? DEFAULT_HOMEPAGE_HERO_CONFIG);

  const topRaw = root.topAnnouncementBar;
  const topParsed = TopAnnouncementValueSchema.safeParse(topRaw?.value ?? DEFAULT_TOP_ANNOUNCEMENT_VALUE);
  const topActive = typeof topRaw?.isActive === 'boolean' ? topRaw.isActive : true;
  const topValue = topParsed.success ? topParsed.data : DEFAULT_TOP_ANNOUNCEMENT_VALUE;
  const topEval = evaluateAnnouncementSchedule(topActive, topValue);

  const floatRaw = root.floatingSupportBar;
  const floatParsed = FloatingSupportValueSchema.safeParse(
    floatRaw?.value ?? DEFAULT_FLOATING_SUPPORT_VALUE,
  );

  const ctaRaw = root.ctaBlocksConfig;
  const ctaParsed = CtaBlocksConfigSchema.safeParse(ctaRaw?.value ?? DEFAULT_CTA_BLOCKS_CONFIG);

  const navRaw = root.navigationFooterConfig;
  const navParsed = NavigationFooterConfigSchema.safeParse(
    navRaw?.value ?? DEFAULT_NAVIGATION_FOOTER_CONFIG,
  );

  return {
    homepageHeroConfig: {
      ...(heroParsed.success ? heroParsed.data : DEFAULT_HOMEPAGE_HERO_CONFIG),
      isActive: typeof heroRaw?.isActive === 'boolean' ? heroRaw.isActive : true,
      updatedAt: typeof heroRaw?.updatedAt === 'string' ? heroRaw.updatedAt : undefined,
    },
    topAnnouncementBar: {
      ...topValue,
      isActive: topActive,
      currentlyVisible: topEval.currentlyVisible,
      scheduleStatus: topEval.status,
      updatedAt: typeof topRaw?.updatedAt === 'string' ? topRaw.updatedAt : undefined,
    },
    floatingSupportBar: {
      ...(floatParsed.success ? floatParsed.data : DEFAULT_FLOATING_SUPPORT_VALUE),
      isActive: typeof floatRaw?.isActive === 'boolean' ? floatRaw.isActive : true,
      updatedAt: typeof floatRaw?.updatedAt === 'string' ? floatRaw.updatedAt : undefined,
    },
    ctaBlocksConfig: {
      ...(ctaParsed.success ? ctaParsed.data : DEFAULT_CTA_BLOCKS_CONFIG),
      isActive: typeof ctaRaw?.isActive === 'boolean' ? ctaRaw.isActive : true,
      updatedAt: typeof ctaRaw?.updatedAt === 'string' ? ctaRaw.updatedAt : undefined,
    },
    navigationFooterConfig: {
      ...(navParsed.success ? navParsed.data : DEFAULT_NAVIGATION_FOOTER_CONFIG),
      isActive: typeof navRaw?.isActive === 'boolean' ? navRaw.isActive : true,
      updatedAt: typeof navRaw?.updatedAt === 'string' ? navRaw.updatedAt : undefined,
    },
  };
}

let inFlightPublicSettings: Promise<PublicSiteSettingsPayload> | null = null;

export async function fetchPublicSiteSettings(): Promise<PublicSiteSettingsPayload> {
  if (inFlightPublicSettings) {
    return inFlightPublicSettings;
  }

  inFlightPublicSettings = (async () => {
    try {
      const res = await fetch('/api/v1/public/settings', {
        cache: 'no-store',
        headers: {
          'cache-control': 'no-cache',
          pragma: 'no-cache',
        },
      });
      if (!res.ok) throw new Error('settings_unavailable');
      const json: unknown = await res.json();
      return parsePublicSiteSettingsJson(json);
    } catch {
      return buildDefaultPublicSiteSettings();
    } finally {
      inFlightPublicSettings = null;
    }
  })();

  return inFlightPublicSettings;
}
