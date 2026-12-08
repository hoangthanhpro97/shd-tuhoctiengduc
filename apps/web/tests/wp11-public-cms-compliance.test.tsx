import {
  DEFAULT_FLOATING_SUPPORT_VALUE,
  DEFAULT_NAVIGATION_FOOTER_CONFIG,
  DEFAULT_TOP_ANNOUNCEMENT_VALUE,
} from '@shd/contracts';
import fs from 'node:fs';
import { resolve } from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import ProPage from '../app/(public)/tai-khoan-pro/page';
import { HomePage } from '../components/HomePage';
import { SiteFooter } from '../components/SiteFooter';
import { FloatingSupportBar } from '../components/layout/FloatingSupportBar';
import { TopAnnouncementBar } from '../components/layout/TopAnnouncementBar';
import { parsePublicSiteSettingsJson } from '../lib/public-site-settings';

vi.mock('../components/auth/AuthProvider', () => ({
  useAuth: () => ({ user: null, ready: true, signIn: vi.fn(), signOut: vi.fn() }),
}));

vi.mock('next/link', () => ({
  default: ({ href, children, className }: { href: string; children: React.ReactNode; className?: string }) => (
    <a href={href} className={className}>
      {children}
    </a>
  ),
}));

vi.mock('next/navigation', () => ({
  usePathname: () => '/',
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }),
}));

const mockPublicRows: Array<{
  key: string;
  value: unknown;
  is_active: boolean;
  updated_at: Date;
}> = [];
let shouldFailDb = false;

vi.mock('../lib/server/db', () => ({
  getAppPool: () => ({
    query: vi.fn(async () => {
      if (shouldFailDb) {
        throw new Error('db_offline');
      }
      return { rows: mockPublicRows, rowCount: mockPublicRows.length };
    }),
  }),
}));

const repoRoot =
  process.cwd().endsWith('apps\\web') || process.cwd().endsWith('apps/web')
    ? resolve(process.cwd(), '../..')
    : process.cwd();

describe('WP11 Public Web Sync & Proposal §5.1 Non-Commercial Compliance', () => {
  beforeEach(() => {
    mockPublicRows.length = 0;
    shouldFailDb = false;
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('returns no-store cache headers and all 5 configs cleanly from /api/v1/public/settings (E2E-08)', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-15T05:00:00.000Z')); // 12:00 +07:00

    mockPublicRows.push(
      {
        key: 'top_announcement_bar',
        is_active: true,
        updated_at: new Date('2026-12-06T03:00:00.000Z'),
        value: {
          ...DEFAULT_TOP_ANNOUNCEMENT_VALUE,
          text: 'Lịch thi thử B1 tháng 12',
          ctaHref: '/de-thi/osd',
          startAt: '2026-12-10T08:00:00+07:00',
          endAt: '2026-12-20T22:00:00+07:00',
        },
      },
      {
        key: 'floating_support_bar',
        is_active: true,
        updated_at: new Date('2026-12-06T03:00:00.000Z'),
        value: {
          ...DEFAULT_FLOATING_SUPPORT_VALUE,
          cards: [DEFAULT_FLOATING_SUPPORT_VALUE.cards[2]!, DEFAULT_FLOATING_SUPPORT_VALUE.cards[0]!],
        },
      },
    );

    const { GET } = await import('../app/api/v1/public/settings/route');
    const res = await GET();
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toContain('no-store');

    const body = (await res.json()) as Record<string, unknown>;
    const parsed = parsePublicSiteSettingsJson(body);
    expect(parsed.topAnnouncementBar.text).toBe('Lịch thi thử B1 tháng 12');
    expect(parsed.topAnnouncementBar.currentlyVisible).toBe(true);
    expect(parsed.floatingSupportBar.cards).toHaveLength(2);
    expect(parsed.floatingSupportBar.cards[0]!.id).toBe('card-18b');

    // When DB is offline, fails safely with complete non-commercial defaults
    shouldFailDb = true;
    const fallbackRes = await GET();
    expect(fallbackRes.status).toBe(200);
    expect(fallbackRes.headers.get('cache-control')).toContain('no-store');
    const fallbackParsed = parsePublicSiteSettingsJson(await fallbackRes.json());
    expect(fallbackParsed.navigationFooterConfig.ecosystemLinks.some((l) => l.href === 'https://khoahoc.shdeducation.vn')).toBe(true);
  });

  it('neutralizes any injected XSS href when hydrating client settings payload', () => {
    const hydrated = parsePublicSiteSettingsJson({
      topAnnouncementBar: {
        isActive: true,
        value: {
          text: 'Unsafe row',
          ctaLabel: 'Click',
          ctaHref: 'javascript:alert(1)',
        },
      },
      floatingSupportBar: {
        isActive: true,
        value: {
          messengerHref: '//evil.com',
          zaloHref: 'https://zalo.me',
        },
      },
    });

    expect(hydrated.topAnnouncementBar.ctaHref).toBe('/de-thi');
    expect(hydrated.floatingSupportBar.messengerHref).toBe('https://www.messenger.com');
  });

  it('eliminates 299.000đ commercial pricing and dead #shd-consult anchor across public UI (§5.1)', () => {
    const proHtml = renderToStaticMarkup(<ProPage />);
    expect(proHtml).toContain('Miễn phí 100%');
    expect(proHtml).toContain('/tai-khoan');
    expect(proHtml).toContain('https://khoahoc.shdeducation.vn');
    expect(proHtml).not.toMatch(/299\.000|299000|Inbox để mua gói/i);

    const dashboardSource = fs.readFileSync(
      resolve(repoRoot, 'apps/web/components/home/StudentDashboard.tsx'),
      'utf8',
    );
    expect(dashboardSource).not.toMatch(/299\.000|299000|shd-consult|Inbox để mua gói/i);

    const floatingHtml = renderToStaticMarkup(
      <FloatingSupportBar
        initialConfig={{
          ...DEFAULT_FLOATING_SUPPORT_VALUE,
          isActive: true,
        }}
      />,
    );
    expect(floatingHtml).toContain('shd-rail-card shd-rail-bob');
    expect(floatingHtml).not.toContain('shd-consult');
    expect(floatingHtml).not.toContain('truncate');
    expect(floatingHtml).toContain('from-emerald-600 to-emerald-700');
    expect(floatingHtml).toContain('from-[#da2527] to-[#b81e20]');
    expect(floatingHtml).toContain('from-indigo-600 to-violet-700');
    expect(floatingHtml).toContain('sm:min-h-[74px]');
    expect(floatingHtml).toContain('Điểm &amp;');
    expect(floatingHtml).toContain('Du Học Nghề');
    expect(floatingHtml).toContain('có Lương');
    expect(floatingHtml).toContain('Tốt Nghiệp');
    expect(floatingHtml).toContain('ở Việt Nam');
    expect(floatingHtml).toContain('Làm việc');
    expect(floatingHtml).toContain('tại Đức');
    expect(floatingHtml).toContain('https://shdeducation.vn');

    const footerHtml = renderToStaticMarkup(
      <SiteFooter
        initialConfig={{
          ...DEFAULT_NAVIGATION_FOOTER_CONFIG,
          isActive: true,
          hotline: '028 6276 0276',
          address: 'Bình Thạnh, TP.HCM',
        }}
      />,
    );
    expect(footerHtml).toContain('lg:col-span-5');
    expect(footerHtml).toContain('Học tập &amp; Tài khoản');
    expect(footerHtml).toContain('Gia hạn miễn phí');
    expect(footerHtml).toContain('https://shdeducation.vn');
    expect(footerHtml).toContain('https://tuhoctiengduc.shdeducation.vn');
    expect(footerHtml).toContain('https://khoahoc.shdeducation.vn');
    expect(footerHtml).toContain('mailto:cskh@shdeducation.vn');
    expect(footerHtml).toContain('028 6276 0276');

    const homeHtml = renderToStaticMarkup(<HomePage />);
    expect(homeHtml).toContain('Tự học Tiếng Đức <br/>của <span class="text-[#da2527]">SHD</span> có gì');
    expect(homeHtml).toContain('text-5xl font-black text-[#da2527] lg:text-6xl');
    expect(homeHtml).toContain('Nền tảng tự học');
    expect(homeHtml).toContain('Tiếng Đức Online - 4 kỹ năng');

    const bannerHtml = renderToStaticMarkup(<TopAnnouncementBar />);
    expect(bannerHtml).toContain('data-testid="announcement-bar"');
  });
});
