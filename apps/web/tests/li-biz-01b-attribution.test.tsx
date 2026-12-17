import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
vi.mock('../lib/server/env', () => ({
  getServerEnv: () => ({
    runtimeStage: 'test',
    OTP_PROVIDER: 'mock',
  }),
}));

import {
  classifyAttributionChannelGroup,
  detectDeviceTypeFromUserAgent,
  extractTriggerContentSlug,
  parseAttributionCookieHeader,
  sanitizeAttributionToken,
  sanitizePagePath,
} from '../lib/attribution-shared';
import { captureAttributionFromLocation } from '../lib/attribution-client';
import {
  recordClientLearningEvent,
  resetLearningEventLimiterForTests,
} from '../lib/server/learning-events-service';

const mockAppQuery = vi.fn();

vi.mock('../lib/server/db', () => ({
  getAppPool: () => ({
    query: mockAppQuery,
  }),
}));

function installMockBrowserEnv(initialUrl: string) {
  const storageMap = new Map<string, string>();
  const cookieJar = new Map<string, string>();
  const urlObj = new URL(initialUrl);

  const mockWindow = {
    innerWidth: 1280,
    location: {
      pathname: urlObj.pathname,
      search: urlObj.search,
      hostname: urlObj.hostname,
      protocol: urlObj.protocol,
    },
    localStorage: {
      getItem: (k: string) => storageMap.get(k) ?? null,
      setItem: (k: string, v: string) => {
        storageMap.set(k, v);
      },
      clear: () => storageMap.clear(),
    },
  };

  const mockDocument = {
    referrer: '',
    get cookie() {
      return [...cookieJar.entries()].map(([k, v]) => `${k}=${v}`).join('; ');
    },
    set cookie(raw: string) {
      const firstPart = raw.split(';')[0] ?? '';
      const eq = firstPart.indexOf('=');
      if (eq === -1) return;
      const k = firstPart.slice(0, eq).trim();
      const v = firstPart.slice(eq + 1).trim();
      if (!v) cookieJar.delete(k);
      else cookieJar.set(k, v);
    },
  };

  vi.stubGlobal('window', mockWindow);
  vi.stubGlobal('document', mockDocument);
  vi.stubGlobal('navigator', {
    userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)',
  });

  return {
    navigate(nextUrl: string) {
      const parsed = new URL(nextUrl, 'https://tuhoctiengduc.shdeducation.vn');
      mockWindow.location.pathname = parsed.pathname;
      mockWindow.location.search = parsed.search;
    },
  };
}

describe('LI-BIZ-01B Attribution Dual-Touch & Zero-PII Tracking', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.unstubAllGlobals();
    resetLearningEventLimiterForTests();
  });

  it('classifies organic_seo, organic_geo, paid_ads, social_organic, referral and direct accurately', () => {
    expect(
      classifyAttributionChannelGroup({
        utmSource: 'google',
        utmMedium: 'cpc',
        utmCampaign: 'b1_search_q4',
      })
    ).toBe('paid_ads');

    expect(
      classifyAttributionChannelGroup({
        hasPaidClickId: true,
        referrerHost: 'google.com',
      })
    ).toBe('paid_ads');

    expect(
      classifyAttributionChannelGroup({
        referrerHost: 'chatgpt.com',
        currentHost: 'tuhoctiengduc.shdeducation.vn',
      })
    ).toBe('organic_geo');

    expect(
      classifyAttributionChannelGroup({
        referrerHost: 'perplexity.ai',
        currentHost: 'tuhoctiengduc.shdeducation.vn',
      })
    ).toBe('organic_geo');

    expect(
      classifyAttributionChannelGroup({
        referrerHost: 'www.google.com',
        currentHost: 'tuhoctiengduc.shdeducation.vn',
      })
    ).toBe('organic_seo');

    expect(
      classifyAttributionChannelGroup({
        utmSource: 'tiktok',
        utmMedium: 'social',
      })
    ).toBe('social_organic');

    expect(
      classifyAttributionChannelGroup({
        referrerHost: 'partner-blog.vn',
        currentHost: 'tuhoctiengduc.shdeducation.vn',
      })
    ).toBe('referral');

    expect(
      classifyAttributionChannelGroup({
        currentHost: 'tuhoctiengduc.shdeducation.vn',
      })
    ).toBe('direct');
  });

  it('sanitizes PII patterns out of attribution tokens and page paths', () => {
    expect(sanitizeAttributionToken('student@example.com')).toBeNull();
    expect(sanitizeAttributionToken('0987654321')).toBeNull();
    expect(sanitizeAttributionToken('camp_ausbildung_q4')).toBe('camp_ausbildung_q4');
    expect(sanitizePagePath('/exams/goethe-b1-lesen-01?utm_campaign=x')).toBe('/exams/goethe-b1-lesen-01');
    expect(extractTriggerContentSlug('/diktat/diktat-a1-alltag')).toBe('diktat-a1-alltag');
    expect(detectDeviceTypeFromUserAgent('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Mobile/15E148')).toBe('mobile');
    expect(detectDeviceTypeFromUserAgent('Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X)')).toBe('tablet');
    expect(detectDeviceTypeFromUserAgent('Mozilla/5.0 (Windows NT 10.0; Win64; x64)')).toBe('desktop');
  });

  it('preserves first-touch immutably while updating last-touch and trigger_content_slug across navigation', () => {
    const nav = installMockBrowserEnv(
      'https://tuhoctiengduc.shdeducation.vn/?utm_source=facebook&utm_medium=cpc&utm_campaign=fb_ausbildung_01&utm_content=video_a'
    );
    const firstSnap = captureAttributionFromLocation();

    expect(firstSnap.firstUtmSource).toBe('facebook');
    expect(firstSnap.firstUtmCampaign).toBe('fb_ausbildung_01');
    expect(firstSnap.firstLandingPage).toBe('/');
    expect(firstSnap.lastUtmCampaign).toBe('fb_ausbildung_01');
    expect(firstSnap.channelGroup).toBe('paid_ads');

    nav.navigate('/exams/goethe-b1-01?utm_source=google&utm_medium=cpc&utm_campaign=search_b1_sprint');
    const secondSnap = captureAttributionFromLocation({ triggerContentSlug: 'goethe-b1-01' });

    expect(secondSnap.firstUtmSource).toBe('facebook');
    expect(secondSnap.firstUtmCampaign).toBe('fb_ausbildung_01');
    expect(secondSnap.firstLandingPage).toBe('/');
    expect(secondSnap.lastUtmSource).toBe('google');
    expect(secondSnap.lastUtmCampaign).toBe('search_b1_sprint');
    expect(secondSnap.triggerContentSlug).toBe('goethe-b1-01');

    const fromCookie = parseAttributionCookieHeader(document.cookie);
    expect(fromCookie.firstUtmCampaign).toBe('fb_ausbildung_01');
    expect(fromCookie.lastUtmCampaign).toBe('search_b1_sprint');
    expect(fromCookie.triggerContentSlug).toBe('goethe-b1-01');
  });

  it('forwards cookie/client attribution to record_visitor_attribution and stores normalized fields in learning_events', async () => {
    mockAppQuery.mockImplementation(async (sqlText: string) => {
      if (sqlText.includes('create_visitor')) {
        return { rows: [{ visitor_id: '00000000-0000-4000-8000-000000000101' }] };
      }
      if (sqlText.includes('record_visitor_attribution')) {
        return { rows: [{ record_visitor_attribution: '00000000-0000-4000-8000-000000000101' }] };
      }
      if (sqlText.includes('INSERT INTO learning_events')) {
        return { rowCount: 1, rows: [] };
      }
      return { rows: [] };
    });

    const cookiePayload = encodeURIComponent(
      JSON.stringify({
        firstUtmSource: 'chatgpt',
        firstUtmMedium: 'geo',
        firstLandingPage: '/diktat/a1-cafe',
        channelGroup: 'organic_geo',
        deviceType: 'mobile',
      })
    );

    const outcome = await recordClientLearningEvent({
      tokenHash: 'hash_abc_123',
      cookieHeader: `shd_attr_v1=${cookiePayload}`,
      rawBody: {
        eventName: 'page_feature_opened',
        payload: {
          module: 'web_navigation',
          trackingEvent: 'page_view',
          pagePath: '/exams/goethe-b1-02',
          sessionId: 'sess-001',
          eventId: 'evt-001',
        },
      },
    });

    expect(outcome).toEqual({ status: 200, body: { ok: true, recorded: true } });
    const rpcCall = mockAppQuery.mock.calls.find((c) => String(c[0]).includes('record_visitor_attribution'));
    expect(rpcCall).toBeDefined();
    expect(rpcCall?.[1]).toEqual([
      'hash_abc_123',
      'test',
      'chatgpt',
      'geo',
      null,
      null,
      '/diktat/a1-cafe',
      null,
      null,
      null,
      null,
      'organic_geo',
      'mobile',
    ]);
  });
});
