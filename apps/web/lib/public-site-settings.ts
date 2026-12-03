export interface TopAnnouncementConfig {
  isActive: boolean;
  badgeEmoji: string;
  text: string;
  ctaLabel: string;
  ctaHref: string;
  backgroundColor: string;
  textColor: string;
  accentColor: string;
  updatedAt?: string;
}

export interface FloatingSupportConfig {
  isActive: boolean;
  showModules: boolean;
  showMessenger: boolean;
  showZalo: boolean;
  messengerHref: string;
  zaloHref: string;
  primaryLabel: string;
  primaryHref: string;
  secondaryLabel: string;
  secondaryHref: string;
  tertiaryLabel: string;
  tertiaryHref: string;
  updatedAt?: string;
}

export interface PublicSiteSettingsPayload {
  topAnnouncementBar: TopAnnouncementConfig;
  floatingSupportBar: FloatingSupportConfig;
}

export const DEFAULT_TOP_ANNOUNCEMENT: TopAnnouncementConfig = {
  isActive: true,
  badgeEmoji: '✨',
  text: 'SHD Education khai giảng các lớp Tiếng Đức Cấp tốc & Tiêu chuẩn (A1 – B2) tại cơ sở Bình Thạnh & Online. Tặng kèm buổi học với Giáo viên bản ngữ!',
  ctaLabel: 'Xem lịch khai giảng',
  ctaHref: '/de-thi',
  backgroundColor: '#fef6ee',
  textColor: '#1e293b',
  accentColor: '#da2527',
};

export const DEFAULT_FLOATING_SUPPORT: FloatingSupportConfig = {
  isActive: true,
  showModules: true,
  showMessenger: true,
  showZalo: true,
  messengerHref: 'https://www.messenger.com',
  zaloHref: 'https://zalo.me',
  primaryLabel: 'Điểm & Review',
  primaryHref: '/de-thi',
  secondaryLabel: 'Du Học Nghề có Lương',
  secondaryHref: '#shd-consult',
  tertiaryLabel: 'Tốt Nghiệp ở Việt Nam Làm việc tại Đức',
  tertiaryHref: '/de-thi',
};

export async function fetchPublicSiteSettings(): Promise<PublicSiteSettingsPayload> {
  try {
    const res = await fetch('/api/v1/public/settings', {
      cache: 'no-store',
      headers: {
        'cache-control': 'no-cache',
        pragma: 'no-cache',
      },
    });
    if (!res.ok) throw new Error('settings_unavailable');
    const json = (await res.json()) as {
      topAnnouncementBar?: { isActive?: boolean; value?: Record<string, unknown>; updatedAt?: string } | null;
      floatingSupportBar?: { isActive?: boolean; value?: Record<string, unknown>; updatedAt?: string } | null;
    };

    const top = json.topAnnouncementBar;
    const floating = json.floatingSupportBar;

    return {
      topAnnouncementBar: top
        ? {
            ...DEFAULT_TOP_ANNOUNCEMENT,
            ...(top.value as Partial<TopAnnouncementConfig>),
            isActive: typeof top.isActive === 'boolean' ? top.isActive : true,
            updatedAt: typeof top.updatedAt === 'string' ? top.updatedAt : undefined,
          }
        : DEFAULT_TOP_ANNOUNCEMENT,
      floatingSupportBar: floating
        ? {
            ...DEFAULT_FLOATING_SUPPORT,
            ...(floating.value as Partial<FloatingSupportConfig>),
            isActive: typeof floating.isActive === 'boolean' ? floating.isActive : true,
            updatedAt: typeof floating.updatedAt === 'string' ? floating.updatedAt : undefined,
          }
        : DEFAULT_FLOATING_SUPPORT,
    };
  } catch {
    return {
      topAnnouncementBar: DEFAULT_TOP_ANNOUNCEMENT,
      floatingSupportBar: DEFAULT_FLOATING_SUPPORT,
    };
  }
}
