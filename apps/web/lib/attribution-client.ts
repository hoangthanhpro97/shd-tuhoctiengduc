'use client';

import type { AttributionSnapshot } from '@shd/contracts';
import {
  ATTRIBUTION_COOKIE_NAME,
  classifyAttributionChannelGroup,
  detectDeviceTypeFromUserAgent,
  extractReferrerHost,
  extractTriggerContentSlug,
  hasPaidClickIdInSearch,
  parseAttributionCookieHeader,
  sanitizeAttributionSnapshot,
  sanitizeAttributionToken,
  sanitizePagePath,
} from './attribution-shared';

const ATTRIBUTION_STORAGE_KEY = 'shd_attribution_v1';
const ATTRIBUTION_COOKIE_MAX_AGE_SECONDS = 90 * 24 * 60 * 60; // 90 ngày, Zero-PII

function readStoredSnapshot(): AttributionSnapshot {
  if (typeof window === 'undefined') return {};
  let fromCookie: AttributionSnapshot = {};
  try {
    fromCookie = parseAttributionCookieHeader(document.cookie);
  } catch {
    fromCookie = {};
  }

  let fromStorage: AttributionSnapshot = {};
  try {
    const raw = window.localStorage.getItem(ATTRIBUTION_STORAGE_KEY);
    if (raw) {
      fromStorage = sanitizeAttributionSnapshot(JSON.parse(raw) as Record<string, unknown>);
    }
  } catch {
    fromStorage = {};
  }

  return sanitizeAttributionSnapshot({
    ...fromStorage,
    ...fromCookie,
    firstUtmSource: fromCookie.firstUtmSource ?? fromStorage.firstUtmSource ?? null,
    firstUtmMedium: fromCookie.firstUtmMedium ?? fromStorage.firstUtmMedium ?? null,
    firstUtmCampaign: fromCookie.firstUtmCampaign ?? fromStorage.firstUtmCampaign ?? null,
    firstUtmContent: fromCookie.firstUtmContent ?? fromStorage.firstUtmContent ?? null,
    firstLandingPage: fromCookie.firstLandingPage ?? fromStorage.firstLandingPage ?? null,
  });
}

function persistSnapshot(snapshot: AttributionSnapshot): void {
  if (typeof window === 'undefined') return;
  const serialized = JSON.stringify(snapshot);
  try {
    window.localStorage.setItem(ATTRIBUTION_STORAGE_KEY, serialized);
  } catch {
    // Bỏ qua khi bị chặn Storage ở trình duyệt riêng tư
  }
  try {
    const secureFlag = window.location?.protocol === 'https:' ? '; Secure' : '';
    if (typeof document !== 'undefined') {
      document.cookie = `${ATTRIBUTION_COOKIE_NAME}=${encodeURIComponent(serialized)}; Path=/; Max-Age=${ATTRIBUTION_COOKIE_MAX_AGE_SECONDS}; SameSite=Lax${secureFlag}`;
    }
  } catch {
    // Bỏ qua khi document.cookie không khả dụng
  }
}

export function captureAttributionFromLocation(overrides?: {
  triggerContentSlug?: string | null;
}): AttributionSnapshot {
  if (typeof window === 'undefined') return {};

  const existing = readStoredSnapshot();
  const rawSearch = window.location?.search ?? '';
  const urlParams = new URLSearchParams(rawSearch);
  const utmSource = sanitizeAttributionToken(urlParams.get('utm_source'), 128);
  const utmMedium = sanitizeAttributionToken(urlParams.get('utm_medium'), 128);
  const utmCampaign = sanitizeAttributionToken(urlParams.get('utm_campaign'), 128);
  const utmContent = sanitizeAttributionToken(urlParams.get('utm_content'), 128);
  const hasPaidClickId = hasPaidClickIdInSearch(rawSearch);

  const currentPath = sanitizePagePath(window.location?.pathname) ?? '/';
  const referrerHost = extractReferrerHost(typeof document !== 'undefined' ? document.referrer : '');
  const currentHost = window.location?.hostname ?? '';

  const detectedChannel = classifyAttributionChannelGroup({
    utmSource,
    utmMedium,
    utmCampaign,
    referrerHost,
    currentHost,
    hasPaidClickId,
  });

  const detectedDevice = detectDeviceTypeFromUserAgent(
    typeof navigator !== 'undefined' ? navigator.userAgent : '',
    window.innerWidth
  );

  const hasExistingFirstTouch = Boolean(existing.firstLandingPage);
  const hasIncomingCampaignOrExternalTouch = Boolean(
    utmSource || utmMedium || utmCampaign || hasPaidClickId || (referrerHost && referrerHost !== currentHost)
  );

  const inferredTriggerSlug =
    sanitizeAttributionToken(overrides?.triggerContentSlug, 128) ??
    extractTriggerContentSlug(currentPath) ??
    existing.triggerContentSlug ??
    null;

  // First-Touch bất biến sau lần đầu tiếp xúc; chỉ gán mới khi chưa từng có firstLandingPage
  const firstUtmSource = hasExistingFirstTouch
    ? existing.firstUtmSource ?? null
    : utmSource ?? (referrerHost && referrerHost !== currentHost ? referrerHost : null);
  const firstUtmMedium = hasExistingFirstTouch
    ? existing.firstUtmMedium ?? null
    : utmMedium ?? (hasPaidClickId ? 'cpc' : null);
  const firstUtmCampaign = hasExistingFirstTouch ? existing.firstUtmCampaign ?? null : utmCampaign;
  const firstUtmContent = hasExistingFirstTouch ? existing.firstUtmContent ?? null : utmContent;
  const firstLandingPage = hasExistingFirstTouch ? existing.firstLandingPage ?? currentPath : currentPath;

  // Last-Touch cập nhật mỗi khi có chiến dịch mới hoặc nguồn mới
  const lastUtmSource = hasIncomingCampaignOrExternalTouch
    ? utmSource ?? (referrerHost && referrerHost !== currentHost ? referrerHost : existing.lastUtmSource ?? null)
    : existing.lastUtmSource ?? firstUtmSource ?? null;
  const lastUtmMedium = hasIncomingCampaignOrExternalTouch
    ? utmMedium ?? (hasPaidClickId ? 'cpc' : existing.lastUtmMedium ?? null)
    : existing.lastUtmMedium ?? firstUtmMedium ?? null;
  const lastUtmCampaign = hasIncomingCampaignOrExternalTouch
    ? utmCampaign ?? existing.lastUtmCampaign ?? null
    : existing.lastUtmCampaign ?? firstUtmCampaign ?? null;

  const resolvedChannelGroup =
    hasIncomingCampaignOrExternalTouch || !existing.channelGroup
      ? detectedChannel !== 'direct'
        ? detectedChannel
        : existing.channelGroup ?? detectedChannel
      : existing.channelGroup;

  const nextSnapshot = sanitizeAttributionSnapshot({
    firstUtmSource,
    firstUtmMedium,
    firstUtmCampaign,
    firstUtmContent,
    firstLandingPage,
    lastUtmSource,
    lastUtmMedium,
    lastUtmCampaign,
    triggerContentSlug: inferredTriggerSlug,
    channelGroup: resolvedChannelGroup,
    deviceType: detectedDevice,
  });

  persistSnapshot(nextSnapshot);
  return nextSnapshot;
}

export function getClientAttributionSnapshot(triggerContentSlug?: string | null): AttributionSnapshot {
  if (typeof window === 'undefined') return {};
  return captureAttributionFromLocation(
    triggerContentSlug ? { triggerContentSlug } : undefined
  );
}
