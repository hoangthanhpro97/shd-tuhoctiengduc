import type { AttributionChannelGroup, AttributionDeviceType, AttributionSnapshot } from '@shd/contracts';

export const ATTRIBUTION_COOKIE_NAME = 'shd_attr_v1';

const CHANNEL_SET = new Set<AttributionChannelGroup>([
  'organic_seo',
  'organic_geo',
  'paid_ads',
  'social_organic',
  'referral',
  'direct',
]);

const DEVICE_SET = new Set<AttributionDeviceType>(['mobile', 'desktop', 'tablet']);

const PAID_MEDIUM_RE =
  /^(cpc|ppc|paid|paid_search|paid_social|ads|display|cpm|retargeting|sem|sponsored)$/i;

const GEO_HOSTS = [
  'chatgpt.com',
  'chat.openai.com',
  'perplexity.ai',
  'gemini.google.com',
  'claude.ai',
  'copilot.microsoft.com',
  'you.com',
  'phind.com',
  'kagi.com',
  'grok.com',
  'deepseek.com',
];

const SEO_HOSTS = [
  'google.',
  'bing.com',
  'coccoc.com',
  'duckduckgo.com',
  'search.yahoo.com',
  'yahoo.com',
  'ecosia.org',
  'baidu.com',
  'yandex.',
];

const SOCIAL_HOSTS = [
  'facebook.com',
  'fb.com',
  'instagram.com',
  'tiktok.com',
  'youtube.com',
  'youtu.be',
  'zalo.me',
  'threads.net',
  'linkedin.com',
  'x.com',
  'twitter.com',
];

const CLICK_ID_KEYS = ['gclid', 'fbclid', 'ttclid', 'msclkid', 'wbraid', 'gbraid'] as const;

export function sanitizeAttributionToken(raw: unknown, maxLen = 128): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  // Chặn mọi chuỗi giống email hoặc số điện thoại (>=9 chữ số liên tiếp) để bảo toàn Zero-PII
  if (trimmed.includes('@') || /\d{9,}/.test(trimmed.replace(/[\s.-]/g, ''))) {
    return null;
  }
  const clean = trimmed.replace(/[<>"'`]/g, '').slice(0, maxLen).trim();
  return clean || null;
}

export function sanitizePagePath(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  let pathOnly = trimmed;
  try {
    if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
      pathOnly = new URL(trimmed).pathname;
    } else {
      pathOnly = trimmed.split(/[?#]/)[0] ?? trimmed;
    }
  } catch {
    pathOnly = trimmed.split(/[?#]/)[0] ?? trimmed;
  }
  if (!pathOnly.startsWith('/')) {
    pathOnly = `/${pathOnly}`;
  }
  const normalized = pathOnly.replace(/[<>"'`]/g, '').slice(0, 255).trim();
  return normalized || '/';
}

export function extractReferrerHost(referrer: string | null | undefined): string | null {
  if (!referrer) return null;
  try {
    const parsed = new URL(referrer);
    const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
    return sanitizeAttributionToken(host, 128);
  } catch {
    return null;
  }
}

export function extractTriggerContentSlug(pathname: string | null | undefined): string | null {
  if (!pathname) return null;
  const clean = sanitizePagePath(pathname);
  if (!clean) return null;
  // Các route học liệu / đề thi hỗ trợ gán trigger_content_slug cho Content-to-Lead Leaderboard
  const patterns = [
    /^\/exams\/([^/]+)$/i,
    /^\/de-thi\/([^/]+)$/i,
    /^\/diktat\/([^/]+)$/i,
    /^\/chep-chinh-ta\/([^/]+)$/i,
    /^\/learning\/([^/]+)$/i,
    /^\/luyen-nghe\/([^/]+)$/i,
    /^\/luyen-doc\/([^/]+)$/i,
    /^\/bai-mau\/([^/]+)$/i,
    /^\/bai-mau-schreiben\/([^/]+)$/i,
    /^\/bai-mau-sprechen\/([^/]+)$/i,
    /^\/results\/[^/]+/i,
  ];
  for (const pattern of patterns) {
    const match = clean.match(pattern);
    if (match?.[1]) {
      const slug = sanitizeAttributionToken(match[1], 128);
      if (slug && !['practice', 'mock-exams', 'list', 'all'].includes(slug.toLowerCase())) {
        return slug;
      }
    }
  }
  return null;
}

function matchesHostList(host: string | null, hosts: readonly string[]): boolean {
  if (!host) return false;
  const lower = host.toLowerCase();
  return hosts.some((pattern) =>
    pattern.endsWith('.') ? lower.includes(pattern) : lower === pattern || lower.endsWith(`.${pattern}`)
  );
}

export function classifyAttributionChannelGroup(input: {
  utmSource?: string | null;
  utmMedium?: string | null;
  utmCampaign?: string | null;
  referrerHost?: string | null;
  currentHost?: string | null;
  hasPaidClickId?: boolean;
}): AttributionChannelGroup {
  const source = (input.utmSource ?? '').trim().toLowerCase();
  const medium = (input.utmMedium ?? '').trim().toLowerCase();
  const refHost = (input.referrerHost ?? '').trim().toLowerCase();
  const currentHost = (input.currentHost ?? '').trim().toLowerCase().replace(/^www\./, '');

  if (input.hasPaidClickId || PAID_MEDIUM_RE.test(medium)) {
    return 'paid_ads';
  }
  if (
    medium === 'geo' ||
    medium === 'ai_search' ||
    medium === 'llm' ||
    matchesHostList(source, GEO_HOSTS) ||
    matchesHostList(refHost, GEO_HOSTS) ||
    ['chatgpt', 'perplexity', 'gemini', 'claude', 'copilot', 'deepseek', 'grok'].includes(source)
  ) {
    return 'organic_geo';
  }
  if (
    medium === 'organic' ||
    medium === 'seo' ||
    medium === 'organic_seo' ||
    matchesHostList(refHost, SEO_HOSTS) ||
    ['google', 'bing', 'coccoc', 'duckduckgo', 'yahoo'].includes(source)
  ) {
    return 'organic_seo';
  }
  if (
    medium === 'social' ||
    medium === 'social_organic' ||
    medium === 'organic_social' ||
    medium === 'community' ||
    matchesHostList(refHost, SOCIAL_HOSTS) ||
    ['facebook', 'tiktok', 'youtube', 'zalo', 'instagram', 'threads', 'linkedin'].includes(source)
  ) {
    return 'social_organic';
  }
  if (
    medium === 'referral' ||
    medium === 'partner' ||
    medium === 'affiliate' ||
    (refHost && refHost !== currentHost && refHost !== 'localhost' && refHost !== '127.0.0.1') ||
    Boolean(source)
  ) {
    return 'referral';
  }
  return 'direct';
}

export function hasPaidClickIdInSearch(search: string): boolean {
  if (!search) return false;
  const params = new URLSearchParams(search);
  return CLICK_ID_KEYS.some((key) => Boolean(params.get(key)?.trim()));
}

export function detectDeviceTypeFromUserAgent(ua: string | null | undefined, viewportWidth?: number): AttributionDeviceType {
  const raw = (ua ?? '').trim();
  if (raw) {
    if (/ipad|tablet|playbook|silk|(android(?!.*mobi))/i.test(raw)) {
      return 'tablet';
    }
    if (/mobi|iphone|ipod|android.*mobile|windows phone|blackberry/i.test(raw)) {
      return 'mobile';
    }
    return 'desktop';
  }
  if (typeof viewportWidth === 'number' && viewportWidth > 0) {
    if (viewportWidth < 768) return 'mobile';
    if (viewportWidth < 1024) return 'tablet';
  }
  return 'desktop';
}

export function normalizeChannelGroup(value: unknown): AttributionChannelGroup {
  if (typeof value === 'string' && CHANNEL_SET.has(value as AttributionChannelGroup)) {
    return value as AttributionChannelGroup;
  }
  return 'direct';
}

export function normalizeDeviceType(value: unknown): AttributionDeviceType | null {
  if (typeof value === 'string' && DEVICE_SET.has(value as AttributionDeviceType)) {
    return value as AttributionDeviceType;
  }
  return null;
}

export function sanitizeAttributionSnapshot(
  raw: AttributionSnapshot | Record<string, unknown> | null | undefined
): AttributionSnapshot {
  if (!raw || typeof raw !== 'object') return {};
  const obj = raw as Record<string, unknown>;
  const device = normalizeDeviceType(obj.deviceType);
  const channel =
    typeof obj.channelGroup === 'string' && CHANNEL_SET.has(obj.channelGroup as AttributionChannelGroup)
      ? (obj.channelGroup as AttributionChannelGroup)
      : undefined;

  return {
    firstUtmSource: sanitizeAttributionToken(obj.firstUtmSource, 128),
    firstUtmMedium: sanitizeAttributionToken(obj.firstUtmMedium, 128),
    firstUtmCampaign: sanitizeAttributionToken(obj.firstUtmCampaign, 128),
    firstUtmContent: sanitizeAttributionToken(obj.firstUtmContent, 128),
    firstLandingPage: sanitizePagePath(obj.firstLandingPage),
    lastUtmSource: sanitizeAttributionToken(obj.lastUtmSource, 128),
    lastUtmMedium: sanitizeAttributionToken(obj.lastUtmMedium, 128),
    lastUtmCampaign: sanitizeAttributionToken(obj.lastUtmCampaign, 128),
    triggerContentSlug: sanitizeAttributionToken(obj.triggerContentSlug, 128),
    ...(channel ? { channelGroup: channel } : {}),
    ...(device ? { deviceType: device } : {}),
  };
}

export function parseAttributionCookieHeader(cookieHeader: string | null | undefined): AttributionSnapshot {
  if (!cookieHeader) return {};
  const segments = cookieHeader.split(';');
  for (const seg of segments) {
    const idx = seg.indexOf('=');
    if (idx === -1) continue;
    const name = seg.slice(0, idx).trim();
    if (name !== ATTRIBUTION_COOKIE_NAME) continue;
    const rawValue = seg.slice(idx + 1).trim();
    if (!rawValue) return {};
    try {
      const decoded = decodeURIComponent(rawValue);
      const parsed = JSON.parse(decoded) as Record<string, unknown>;
      return sanitizeAttributionSnapshot(parsed);
    } catch {
      return {};
    }
  }
  return {};
}
