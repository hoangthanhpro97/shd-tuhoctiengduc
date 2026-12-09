import {
  DEFAULT_CTA_BLOCKS_CONFIG,
  DEFAULT_FLOATING_SUPPORT_VALUE,
  DEFAULT_HOMEPAGE_HERO_CONFIG,
  DEFAULT_NAVIGATION_FOOTER_CONFIG,
  DEFAULT_TOP_ANNOUNCEMENT_VALUE,
  evaluateAnnouncementSchedule,
  isSafeContactHref,
  isSafeInternalOrHttpsUrl,
} from '@shd/contracts';
import { NextRequest } from 'next/server';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SettingsClient } from '../components/SettingsClient';
import { STAFF_CANONICAL_ROLES, type StaffCanonicalRole } from '../lib/roles';
import { resetAdminEnvCacheForTests } from '../lib/server/env';
import type { AdminSiteSettingsPayload } from '../lib/server/settings-service';
import { ADMIN_SESSION_COOKIE, createAdminSessionToken } from '../lib/server/session-token';

vi.mock('server-only', () => ({}));
vi.mock('next/link', () => ({
  default: ({ href, children }: { href: string; children: React.ReactNode }) => (
    <a href={href}>{children}</a>
  ),
}));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }),
  usePathname: () => '/settings',
}));

const SESSION_SECRET = 'wp11-admin-session-secret-32-chars!';

interface MockStaffUser {
  id: string;
  email: string;
  full_name: string;
  role: StaffCanonicalRole;
  is_active: boolean;
  token_version: number;
}

const ROLE_TO_STAFF: Record<StaffCanonicalRole, MockStaffUser> = {
  admin: {
    id: '00000000-0000-4000-8110-000000000001',
    email: 'admin@shd.edu.vn',
    full_name: 'Admin CMS',
    role: 'admin',
    is_active: true,
    token_version: 1,
  },
  teacher: {
    id: '00000000-0000-4000-8110-000000000002',
    email: 'teacher@shd.edu.vn',
    full_name: 'Teacher',
    role: 'teacher',
    is_active: true,
    token_version: 1,
  },
  advisor: {
    id: '00000000-0000-4000-8110-000000000003',
    email: 'advisor@shd.edu.vn',
    full_name: 'Advisor',
    role: 'advisor',
    is_active: true,
    token_version: 1,
  },
  dpo: {
    id: '00000000-0000-4000-8110-000000000004',
    email: 'dpo@shd.edu.vn',
    full_name: 'DPO',
    role: 'dpo',
    is_active: true,
    token_version: 1,
  },
  auditor: {
    id: '00000000-0000-4000-8110-000000000005',
    email: 'auditor@shd.edu.vn',
    full_name: 'Auditor',
    role: 'auditor',
    is_active: true,
    token_version: 1,
  },
};

const STAFF_BY_ID = new Map(Object.values(ROLE_TO_STAFF).map((row) => [row.id, row]));

interface MockSettingRow {
  key: string;
  value: Record<string, unknown>;
  is_active: boolean;
  updated_at: Date;
  updated_by: string | null;
}

interface MockAuditRow {
  id: string;
  actor_email: string;
  actor_role: string;
  action: string;
  target_type: string;
  target_id: string;
  metadata: Record<string, unknown>;
  created_at: Date;
}

const mockSettingsStore = new Map<string, MockSettingRow>();
const mockAuditStore: MockAuditRow[] = [];
let auditCounter = 0;

const mockAdminQuery = vi.fn(async (sql: string, params: unknown[] = []) => {
  const normalizedSql = sql.replace(/\s+/g, ' ').trim();

  if (normalizedSql.includes('FROM staff_users su LEFT JOIN staff_sessions ss')) {
    const staffId = String(params[0] ?? '');
    const staff = STAFF_BY_ID.get(staffId);
    if (!staff) return { rows: [], rowCount: 0 };
    return {
      rows: [
        {
          id: staff.id,
          email: staff.email,
          full_name: staff.full_name,
          role: staff.role,
          is_active: staff.is_active,
          token_version: staff.token_version,
          session_id: '00000000-0000-4000-9110-000000000001',
          revoked_at: null,
          expires_at: new Date(Date.now() + 86_400_000),
        },
      ],
      rowCount: 1,
    };
  }

  if (normalizedSql.includes('FROM site_settings WHERE key = ANY')) {
    const keys = (params[0] as string[]) ?? [];
    const rows = keys
      .map((k) => mockSettingsStore.get(k))
      .filter((r): r is MockSettingRow => Boolean(r));
    return { rows, rowCount: rows.length };
  }

  if (normalizedSql.startsWith('INSERT INTO site_settings')) {
    const [key, valueJson, isActive, updatedBy] = params as [string, string, boolean, string];
    const row: MockSettingRow = {
      key,
      value: JSON.parse(valueJson) as Record<string, unknown>,
      is_active: Boolean(isActive),
      updated_at: new Date(),
      updated_by: updatedBy,
    };
    mockSettingsStore.set(key, row);
    return { rows: [row], rowCount: 1 };
  }

  if (normalizedSql.startsWith('INSERT INTO admin_audit_logs')) {
    auditCounter += 1;
    const [actorEmail, actorRole, action, targetType, targetId, metaJson] = params as [
      string,
      string,
      string,
      string,
      string,
      string,
    ];
    const row: MockAuditRow = {
      id: `audit-${auditCounter}`,
      actor_email: actorEmail,
      actor_role: actorRole,
      action,
      target_type: targetType,
      target_id: targetId,
      metadata: JSON.parse(metaJson || '{}') as Record<string, unknown>,
      created_at: new Date(),
    };
    mockAuditStore.unshift(row);
    return { rows: [row], rowCount: 1 };
  }

  if (normalizedSql.includes('FROM admin_audit_logs')) {
    return { rows: mockAuditStore.slice(0, Number(params[0] ?? 20)), rowCount: mockAuditStore.length };
  }

  return { rows: [], rowCount: 0 };
});

vi.mock('../lib/server/db', () => ({
  getAdminPool: () => ({
    query: mockAdminQuery,
  }),
}));

function buildSettingsRequest(
  method: 'GET' | 'PUT',
  role: StaffCanonicalRole | null,
  body?: unknown,
): NextRequest {
  const headers = new Headers();
  if (role) {
    const staff = ROLE_TO_STAFF[role];
    const token = createAdminSessionToken(
      {
        email: staff.email,
        name: staff.full_name,
        role: staff.role,
        staffId: staff.id,
        tokenVersion: staff.token_version,
        sessionId: '00000000-0000-4000-9110-000000000001',
      },
      SESSION_SECRET,
    );
    headers.set('cookie', `${ADMIN_SESSION_COOKIE}=${token}`);
  }
  if (body !== undefined) {
    headers.set('content-type', 'application/json');
  }
  return new NextRequest('http://localhost:3001/api/v1/settings', {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
}

describe('WP11 Website CMS (/settings & /api/v1/settings)', () => {
  beforeEach(() => {
    mockSettingsStore.clear();
    mockAuditStore.length = 0;
    auditCounter = 0;
    vi.clearAllMocks();
    process.env.DATABASE_URL = 'postgresql://test:test@localhost:5432/test';
    process.env.ADMIN_SESSION_SECRET = SESSION_SECRET;
    process.env.SHD_RUNTIME_STAGE = 'test';
    process.env.NEXT_PUBLIC_STUDENT_WEB_URL = 'http://localhost:3000';
    resetAdminEnvCacheForTests();
  });

  it('rejects unsafe XSS/open-redirect URLs and dead anchors while accepting / and https://', async () => {
    const unsafeInputs = [
      'javascript:alert(1)',
      'JaVaScRiPt:alert(document.cookie)',
      'data:text/html,<script>alert(1)</script>',
      'vbscript:msgbox(1)',
      '//evil.example.com/phish',
      'http://insecure.shdeducation.vn',
      '#shd-consult',
    ];
    for (const candidate of unsafeInputs) {
      expect(isSafeInternalOrHttpsUrl(candidate), candidate).toBe(false);
    }

    expect(isSafeInternalOrHttpsUrl('/')).toBe(true);
    expect(isSafeInternalOrHttpsUrl('/de-thi/goethe#b1')).toBe(true);
    expect(isSafeInternalOrHttpsUrl('https://khoahoc.shdeducation.vn')).toBe(true);
    expect(isSafeContactHref('mailto:cskh@shdeducation.vn')).toBe(true);
    expect(isSafeContactHref('tel:+842862760276')).toBe(true);
    expect(isSafeContactHref('javascript:alert(1)')).toBe(false);

    const { PUT } = await import('../app/api/v1/settings/route');

    for (const badHref of ['javascript:alert(1)', 'data:text/html,xss', '//evil.com', '#shd-consult']) {
      const res = await PUT(
        buildSettingsRequest('PUT', 'admin', {
          key: 'top_announcement_bar',
          isActive: true,
          value: {
            text: 'Thông báo test',
            ctaLabel: 'Xem ngay',
            ctaHref: badHref,
          },
        }),
      );
      expect(res.status, badHref).toBe(400);
      const data = (await res.json()) as { error: string };
      expect(data.error).toBe('VALIDATION_FAILED');
    }

    const avatarXssRes = await PUT(
      buildSettingsRequest('PUT', 'admin', {
        key: 'top_announcement_bar',
        isActive: true,
        value: {
          text: 'Thông báo test',
          avatarUrl: 'javascript:alert(1)',
          ctaLabel: 'Xem ngay',
          ctaHref: '/de-thi',
        },
      }),
    );
    expect(avatarXssRes.status).toBe(400);

    const floatingXssRes = await PUT(
      buildSettingsRequest('PUT', 'admin', {
        key: 'floating_support_bar',
        isActive: true,
        value: {
          ...DEFAULT_FLOATING_SUPPORT_VALUE,
          cards: [
            {
              ...DEFAULT_FLOATING_SUPPORT_VALUE.cards[0]!,
              href: 'javascript:void(0)',
            },
          ],
        },
      }),
    );
    expect(floatingXssRes.status).toBe(400);
  });

  it('validates and evaluates Asia/Ho_Chi_Minh announcement schedule windows accurately', async () => {
    const startAt = '2026-12-10T08:00:00+07:00';
    const endAt = '2026-12-20T22:00:00+07:00';

    expect(
      evaluateAnnouncementSchedule(
        true,
        { startAt, endAt, timezone: 'Asia/Ho_Chi_Minh' },
        new Date('2026-12-10T00:59:59Z'), // 07:59:59 +07:00 -> before
      ),
    ).toMatchObject({ status: 'scheduled', currentlyVisible: false });

    expect(
      evaluateAnnouncementSchedule(
        true,
        { startAt, endAt, timezone: 'Asia/Ho_Chi_Minh' },
        new Date('2026-12-10T01:00:00Z'), // 08:00:00 +07:00 -> inside
      ),
    ).toMatchObject({ status: 'active', currentlyVisible: true });

    expect(
      evaluateAnnouncementSchedule(
        true,
        { startAt, endAt, timezone: 'Asia/Ho_Chi_Minh' },
        new Date('2026-12-20T15:00:01Z'), // 22:00:01 +07:00 -> expired
      ),
    ).toMatchObject({ status: 'expired', currentlyVisible: false });

    const { PUT } = await import('../app/api/v1/settings/route');
    const invertedRes = await PUT(
      buildSettingsRequest('PUT', 'admin', {
        key: 'top_announcement_bar',
        isActive: true,
        value: {
          text: 'Lịch ngược giờ',
          ctaLabel: 'Mở',
          ctaHref: '/de-thi',
          startAt: '2026-12-20T20:00:00+07:00',
          endAt: '2026-12-10T08:00:00+07:00',
          timezone: 'Asia/Ho_Chi_Minh',
        },
      }),
    );
    expect(invertedRes.status).toBe(400);
  });

  it('persists all 5 M11.01-M11.05 keys with UPDATE_SITE_SETTING audit logs and enforces RBAC', async () => {
    const { GET, PUT } = await import('../app/api/v1/settings/route');

    // Unauthenticated & non-settings roles blocked
    expect((await GET(buildSettingsRequest('GET', null))).status).toBe(401);
    for (const deniedRole of ['teacher', 'advisor', 'dpo'] as const) {
      expect((await GET(buildSettingsRequest('GET', deniedRole))).status, deniedRole).toBe(403);
      expect(
        (
          await PUT(
            buildSettingsRequest('PUT', deniedRole, {
              key: 'homepage_hero_config',
              isActive: true,
              value: DEFAULT_HOMEPAGE_HERO_CONFIG,
            }),
          )
        ).status,
        deniedRole,
      ).toBe(403);
    }

    // Auditor can read, cannot write
    expect((await GET(buildSettingsRequest('GET', 'auditor'))).status).toBe(200);
    expect(
      (
        await PUT(
          buildSettingsRequest('PUT', 'auditor', {
            key: 'homepage_hero_config',
            isActive: true,
            value: DEFAULT_HOMEPAGE_HERO_CONFIG,
          }),
        )
      ).status,
    ).toBe(403);

    // Admin saves all 5 M11.01..M11.05 configs
    const updates = [
      {
        key: 'homepage_hero_config',
        isActive: true,
        value: {
          ...DEFAULT_HOMEPAGE_HERO_CONFIG,
          titleLine2: 'Tiếng Đức Chuyên sâu B1–B2',
          showFloatingBooks: false,
        },
      },
      {
        key: 'top_announcement_bar',
        isActive: true,
        value: {
          ...DEFAULT_TOP_ANNOUNCEMENT_VALUE,
          text: 'Mở kho đề ÖSD B2 miễn phí 100% cuối tuần này',
          ctaHref: 'https://khoahoc.shdeducation.vn',
        },
      },
      {
        key: 'floating_support_bar',
        isActive: true,
        value: {
          ...DEFAULT_FLOATING_SUPPORT_VALUE,
          cards: [
            DEFAULT_FLOATING_SUPPORT_VALUE.cards[1]!,
            DEFAULT_FLOATING_SUPPORT_VALUE.cards[0]!,
          ],
        },
      },
      {
        key: 'cta_blocks_config',
        isActive: true,
        value: {
          ...DEFAULT_CTA_BLOCKS_CONFIG,
          bottomCta: {
            ...DEFAULT_CTA_BLOCKS_CONFIG.bottomCta,
            trackingEvent: 'cta_home_winter_test',
            campaignKey: 'winter_2026_r1',
          },
        },
      },
      {
        key: 'navigation_footer_config',
        isActive: true,
        value: {
          ...DEFAULT_NAVIGATION_FOOTER_CONFIG,
          hotline: '028 6276 0276',
          address: 'Bình Thạnh, TP. Hồ Chí Minh',
        },
      },
    ];

    let lastPayload: AdminSiteSettingsPayload | null = null;
    for (const payload of updates) {
      const res = await PUT(buildSettingsRequest('PUT', 'admin', payload));
      expect(res.status, payload.key).toBe(200);
      lastPayload = (await res.json()) as AdminSiteSettingsPayload;
    }

    expect(lastPayload).not.toBeNull();
    expect(lastPayload!.homepageHeroConfig.value.showFloatingBooks).toBe(false);
    expect(lastPayload!.topAnnouncementBar.value.ctaHref).toBe('https://khoahoc.shdeducation.vn');
    expect(lastPayload!.floatingSupportBar.value.cards).toHaveLength(2);
    expect(lastPayload!.ctaBlocksConfig.value.bottomCta.campaignKey).toBe('winter_2026_r1');
    expect(lastPayload!.navigationFooterConfig.value.hotline).toBe('028 6276 0276');
    expect(lastPayload!.auditLogs).toHaveLength(5);
    expect(lastPayload!.auditLogs.every((log) => log.action === 'UPDATE_SITE_SETTING')).toBe(true);
    expect(STAFF_CANONICAL_ROLES).toHaveLength(5);
  });

  it('renders 5-tab SettingsClient with live preview and enforces Auditor read-only view', () => {
    const initialSettings: AdminSiteSettingsPayload = {
      homepageHeroConfig: {
        key: 'homepage_hero_config',
        isActive: true,
        value: DEFAULT_HOMEPAGE_HERO_CONFIG,
        updatedAt: '2026-12-06T03:00:00.000Z',
        updatedBy: 'admin@shd.edu.vn',
      },
      topAnnouncementBar: {
        key: 'top_announcement_bar',
        isActive: true,
        value: DEFAULT_TOP_ANNOUNCEMENT_VALUE,
        currentlyVisible: true,
        scheduleStatus: 'active',
        updatedAt: '2026-12-06T03:00:00.000Z',
        updatedBy: 'admin@shd.edu.vn',
      },
      floatingSupportBar: {
        key: 'floating_support_bar',
        isActive: true,
        value: DEFAULT_FLOATING_SUPPORT_VALUE,
        updatedAt: '2026-12-06T03:00:00.000Z',
        updatedBy: 'admin@shd.edu.vn',
      },
      ctaBlocksConfig: {
        key: 'cta_blocks_config',
        isActive: true,
        value: DEFAULT_CTA_BLOCKS_CONFIG,
        updatedAt: '2026-12-06T03:00:00.000Z',
        updatedBy: 'admin@shd.edu.vn',
      },
      navigationFooterConfig: {
        key: 'navigation_footer_config',
        isActive: true,
        value: DEFAULT_NAVIGATION_FOOTER_CONFIG,
        updatedAt: '2026-12-06T03:00:00.000Z',
        updatedBy: 'admin@shd.edu.vn',
      },
      auditLogs: [],
    };

    const adminHtml = renderToStaticMarkup(
      <SettingsClient initialSettings={initialSettings} userRole="admin" />,
    );
    expect(adminHtml).toContain('Trang chủ Hero');
    expect(adminHtml).toContain('Banner &amp; Lịch hẹn');
    expect(adminHtml).toContain('Floating Sidebar');
    expect(adminHtml).toContain('CTA Blocks');
    expect(adminHtml).toContain('Menu &amp; Footer 4 miền');
    expect(adminHtml).not.toContain('M11.01');
    expect(adminHtml).toContain('Lưu cấu hình [Trang chủ Hero]');
    expect(adminHtml).not.toContain('site_settings');
    expect(adminHtml).not.toContain('admin_audit_logs');
    expect(adminHtml).toContain('Nhật ký chỉnh sửa');

    const auditorHtml = renderToStaticMarkup(
      <SettingsClient initialSettings={initialSettings} userRole="auditor" />,
    );
    expect(auditorHtml).toContain('Chỉ đọc');
    expect(auditorHtml).not.toContain('Lưu cấu hình [');
  });
});
