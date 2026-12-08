import { z } from 'zod';

export const SITE_SETTING_KEYS = [
  'homepage_hero_config',
  'top_announcement_bar',
  'floating_support_bar',
  'cta_blocks_config',
  'navigation_footer_config',
] as const;

export type SiteSettingKey = (typeof SITE_SETTING_KEYS)[number];

export const SiteSettingKeySchema = z.enum(SITE_SETTING_KEYS);

const DANGEROUS_SCHEME_PATTERN = /(?:javascript|data|vbscript|file|blob):/iu;
const UNSAFE_URL_PUNCTUATION_PATTERN = /[<>"'`\\]/u;

function hasUnsafeControlOrHtmlChars(value: string): boolean {
  if (UNSAFE_URL_PUNCTUATION_PATTERN.test(value)) return true;
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code < 0x20 || code === 0x7f) return true;
  }
  return false;
}

/**
 * Validates public CTA / navigation links against XSS and open-redirect vectors.
 * Permits ONLY internal paths starting with `/` (rejecting protocol-relative `//`)
 * or explicit `https://` URLs without embedded credentials or whitespace.
 */
export function isSafeInternalOrHttpsUrl(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 500) return false;
  if (hasUnsafeControlOrHtmlChars(trimmed) || /\s/u.test(trimmed)) return false;

  if (trimmed.startsWith('/')) {
    if (trimmed.startsWith('//')) return false;
    if (DANGEROUS_SCHEME_PATTERN.test(trimmed)) return false;
    return true;
  }

  if (DANGEROUS_SCHEME_PATTERN.test(trimmed)) return false;

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') return false;
    if (parsed.username || parsed.password) return false;
    return Boolean(parsed.hostname);
  } catch {
    return false;
  }
}

/**
 * Validates contact/footer links: allows safe public URLs (`/` or `https://`)
 * plus clean `mailto:` and `tel:` schemes.
 */
export function isSafeContactHref(raw: string): boolean {
  if (isSafeInternalOrHttpsUrl(raw)) return true;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 300) return false;
  if (hasUnsafeControlOrHtmlChars(trimmed) || /\s/u.test(trimmed)) return false;
  if (/^mailto:[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/u.test(trimmed)) return true;
  if (/^tel:\+?[0-9().-]{6,22}$/u.test(trimmed)) return true;
  return false;
}

export function sanitizePublicHref(raw: string | null | undefined, fallback = '/'): string {
  if (typeof raw !== 'string') return fallback;
  const trimmed = raw.trim();
  return isSafeInternalOrHttpsUrl(trimmed) ? trimmed : fallback;
}

export function sanitizeContactHref(raw: string | null | undefined, fallback = '/'): string {
  if (typeof raw !== 'string') return fallback;
  const trimmed = raw.trim();
  return isSafeContactHref(trimmed) ? trimmed : fallback;
}

export const SafePublicUrlSchema = z
  .string()
  .trim()
  .min(1, 'Đường dẫn không được để trống.')
  .max(500, 'Đường dẫn tối đa 500 ký tự.')
  .refine(isSafeInternalOrHttpsUrl, {
    message:
      'URL không an toàn: chỉ chấp nhận đường dẫn nội bộ bắt đầu bằng "/" (không bắt đầu bằng "//") hoặc "https://".',
  });

export const OptionalSafePublicUrlSchema = z
  .string()
  .max(500, 'Đường dẫn tối đa 500 ký tự.')
  .nullable()
  .optional()
  .transform((val) => {
    const trimmed = typeof val === 'string' ? val.trim() : '';
    return trimmed.length > 0 ? trimmed : null;
  })
  .refine((val) => val === null || isSafeInternalOrHttpsUrl(val), {
    message:
      'URL không an toàn: chỉ chấp nhận đường dẫn nội bộ bắt đầu bằng "/" (không bắt đầu bằng "//") hoặc "https://".',
  });

export const SafeContactUrlSchema = z
  .string()
  .trim()
  .min(1, 'Liên kết không được để trống.')
  .max(300, 'Liên kết tối đa 300 ký tự.')
  .refine(isSafeContactHref, {
    message:
      'Liên kết không an toàn: chỉ chấp nhận đường dẫn "/", "https://", "mailto:" hoặc "tel:".',
  });

export const HexColorSchema = z
  .string()
  .trim()
  .regex(/^#[0-9a-fA-F]{3,8}$/u, 'Mã màu hex không hợp lệ (#RGB hoặc #RRGGBB).');

const NAIVE_ISO_LOCAL_PATTERN = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2})?$/;

/**
 * Parses an ISO datetime or `<input type="datetime-local">` string into epoch milliseconds.
 * Naive local timestamps without explicit offset are anchored to Asia/Ho_Chi_Minh (+07:00).
 */
export function parseScheduleInstantMs(
  raw: string | null | undefined,
  timezone = 'Asia/Ho_Chi_Minh',
): number | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;

  let candidate = trimmed;
  if (NAIVE_ISO_LOCAL_PATTERN.test(trimmed)) {
    const offset = timezone === 'Asia/Ho_Chi_Minh' ? '+07:00' : 'Z';
    candidate = `${trimmed}${offset}`;
  }

  const ms = Date.parse(candidate);
  return Number.isFinite(ms) ? ms : null;
}

const OptionalScheduleDatetimeSchema = z
  .string()
  .max(64, 'Thời gian lịch hẹn tối đa 64 ký tự.')
  .nullable()
  .optional()
  .transform((val) => {
    const trimmed = typeof val === 'string' ? val.trim() : '';
    return trimmed.length > 0 ? trimmed : null;
  });

/* ============================================================================
 * 1. M11.01 — HOMEPAGE HERO CONFIG (`homepage_hero_config`)
 * ============================================================================ */
export const HomepageHeroConfigSchema = z.object({
  titleLine1: z.string().trim().min(1).max(120).default('Nền tảng tự học'),
  titleLine2: z.string().trim().min(1).max(120).default('Tiếng Đức Online - 4 kỹ năng'),
  titleLine3: z.string().trim().min(1).max(120).default('Miễn phí và chất lượng'),
  description: z
    .string()
    .trim()
    .min(1)
    .max(500)
    .default(
      'SHD Tự Học Tiếng Đức cung cấp đầy đủ nội dung chất lượng gồm đề thi mô phỏng chuẩn ÖSD, Goethe & TELC, luyện đề Lesen, Hören & bài mẫu Schreiben, Sprechen kết hợp nghe chép chính tả Diktat được phát triển bởi SHD Education.',
    ),
  primaryCtaLabel: z.string().trim().min(1).max(80).default('Đăng ký miễn phí ngay'),
  primaryCtaAction: z.enum(['open_auth', 'link']).default('open_auth'),
  primaryCtaHref: SafePublicUrlSchema.default('/de-thi'),
  secondaryCtaLabel: z.string().trim().max(80).default(''),
  secondaryCtaHref: SafePublicUrlSchema.default('/hoc-tap'),
  showFloatingBooks: z.boolean().default(true),
  showPillarsSection: z.boolean().default(true),
  pillarsSectionTitle: z.string().trim().min(1).max(140).default('Tự học Tiếng Đức của SHD có gì?'),
  pillarsSectionDescription: z
    .string()
    .trim()
    .min(1)
    .max(400)
    .default(
      'Kết hợp phòng thi mô phỏng sát thực tế, giải thích đáp án đối chiếu dẫn chứng verbatim và hệ thống rèn luyện 4 kỹ năng chuyên biệt.',
    ),
});
export type HomepageHeroConfig = z.infer<typeof HomepageHeroConfigSchema>;

export const DEFAULT_HOMEPAGE_HERO_CONFIG: HomepageHeroConfig = HomepageHeroConfigSchema.parse({});

/* ============================================================================
 * 2. M11.02 — TOP ANNOUNCEMENT BAR (`top_announcement_bar`)
 * ============================================================================ */
export const TopAnnouncementValueSchema = z
  .object({
    badgeEmoji: z.string().trim().max(16).default('✨'),
    text: z.string().trim().min(1, 'Nội dung thông báo không được để trống.').max(360),
    avatarUrl: OptionalSafePublicUrlSchema,
    ctaLabel: z.string().trim().min(1, 'Nhãn nút CTA không được để trống.').max(80),
    ctaHref: SafePublicUrlSchema,
    backgroundColor: HexColorSchema.default('#fef6ee'),
    textColor: HexColorSchema.default('#1e293b'),
    accentColor: HexColorSchema.default('#da2527'),
    startAt: OptionalScheduleDatetimeSchema,
    endAt: OptionalScheduleDatetimeSchema,
    timezone: z.string().trim().min(1).max(64).default('Asia/Ho_Chi_Minh'),
  })
  .superRefine((val, ctx) => {
    const startMs = val.startAt ? parseScheduleInstantMs(val.startAt, val.timezone) : null;
    if (val.startAt && startMs === null) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['startAt'],
        message: 'Thời gian bắt đầu không đúng định dạng ISO/lịch.',
      });
    }
    const endMs = val.endAt ? parseScheduleInstantMs(val.endAt, val.timezone) : null;
    if (val.endAt && endMs === null) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['endAt'],
        message: 'Thời gian kết thúc không đúng định dạng ISO/lịch.',
      });
    }
    if (startMs !== null && endMs !== null && startMs > endMs) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['endAt'],
        message: 'Thời gian kết thúc banner phải sau hoặc bằng thời gian bắt đầu.',
      });
    }
  });
export type TopAnnouncementValue = z.infer<typeof TopAnnouncementValueSchema>;

export const DEFAULT_TOP_ANNOUNCEMENT_VALUE: TopAnnouncementValue = TopAnnouncementValueSchema.parse({
  badgeEmoji: '✨',
  text: 'SHD Education khai giảng các lớp Tiếng Đức Cấp tốc & Tiêu chuẩn (A1 – B2) tại cơ sở Bình Thạnh & Online. Tặng kèm buổi học với Giáo viên bản ngữ!',
  avatarUrl: null,
  ctaLabel: 'Xem lịch khai giảng',
  ctaHref: '/de-thi',
  backgroundColor: '#fef6ee',
  textColor: '#1e293b',
  accentColor: '#da2527',
  startAt: null,
  endAt: null,
  timezone: 'Asia/Ho_Chi_Minh',
});

export type AnnouncementScheduleStatus = 'disabled' | 'scheduled' | 'active' | 'expired';

export interface AnnouncementScheduleEvaluation {
  status: AnnouncementScheduleStatus;
  currentlyVisible: boolean;
  startAtMs: number | null;
  endAtMs: number | null;
}

export function evaluateAnnouncementSchedule(
  isActive: boolean,
  value: Pick<TopAnnouncementValue, 'startAt' | 'endAt' | 'timezone'>,
  now: Date | number = Date.now(),
): AnnouncementScheduleEvaluation {
  const tz = value.timezone || 'Asia/Ho_Chi_Minh';
  const startAtMs = parseScheduleInstantMs(value.startAt, tz);
  const endAtMs = parseScheduleInstantMs(value.endAt, tz);
  const nowMs = typeof now === 'number' ? now : now.getTime();

  if (!isActive) {
    return { status: 'disabled', currentlyVisible: false, startAtMs, endAtMs };
  }
  if (startAtMs !== null && nowMs < startAtMs) {
    return { status: 'scheduled', currentlyVisible: false, startAtMs, endAtMs };
  }
  if (endAtMs !== null && nowMs > endAtMs) {
    return { status: 'expired', currentlyVisible: false, startAtMs, endAtMs };
  }
  return { status: 'active', currentlyVisible: true, startAtMs, endAtMs };
}

/* ============================================================================
 * 3. M11.03 — FLOATING SUPPORT BAR (`floating_support_bar`)
 * ============================================================================ */
export const FloatingSupportCardSchema = z.object({
  id: z.string().trim().min(1).max(40),
  titleLine1: z.string().trim().min(1).max(60),
  titleLine2: z.string().trim().max(60).default(''),
  badgeEmoji: z.string().trim().max(16).default('🎯'),
  gradientFrom: HexColorSchema.default('#da2527'),
  gradientTo: HexColorSchema.default('#b81e20'),
  href: SafePublicUrlSchema,
  openInNewTab: z.boolean().default(false),
  isActive: z.boolean().default(true),
});
export type FloatingSupportCard = z.infer<typeof FloatingSupportCardSchema>;

export const DEFAULT_FLOATING_SUPPORT_CARDS: FloatingSupportCard[] = [
  {
    id: 'card-review',
    titleLine1: 'Điểm &',
    titleLine2: 'Review',
    badgeEmoji: '🎯',
    gradientFrom: '#059669',
    gradientTo: '#047857',
    href: '/de-thi',
    openInNewTab: false,
    isActive: true,
  },
  {
    id: 'card-ausbildung',
    titleLine1: 'Du Học Nghề',
    titleLine2: 'có Lương',
    badgeEmoji: '🇩🇪',
    gradientFrom: '#da2527',
    gradientTo: '#b81e20',
    href: 'https://shdeducation.vn',
    openInNewTab: true,
    isActive: true,
  },
  {
    id: 'card-18b',
    titleLine1: 'Tốt Nghiệp ở Việt Nam',
    titleLine2: 'Làm việc tại Đức',
    badgeEmoji: '💼',
    gradientFrom: '#4f46e5',
    gradientTo: '#6d28d9',
    href: 'https://khoahoc.shdeducation.vn',
    openInNewTab: true,
    isActive: true,
  },
];

function splitCustomCardLines(label: string, defaultCard: FloatingSupportCard): { titleLine1: string; titleLine2: string } {
  const normalized = label.trim().replace(/\s+/gu, ' ');
  const defaultCombined = [defaultCard.titleLine1, defaultCard.titleLine2].filter(Boolean).join(' ').trim();
  if (normalized === defaultCombined) {
    return { titleLine1: defaultCard.titleLine1, titleLine2: defaultCard.titleLine2 };
  }
  return { titleLine1: normalized, titleLine2: '' };
}

export const FloatingSupportValueSchema = z
  .object({
    showModules: z.boolean().default(true),
    showMessenger: z.boolean().default(true),
    showZalo: z.boolean().default(true),
    messengerHref: SafePublicUrlSchema.default('https://www.messenger.com'),
    zaloHref: SafePublicUrlSchema.default('https://zalo.me'),
    primaryLabel: z.string().trim().min(1).max(60).default('Điểm & Review'),
    primaryHref: SafePublicUrlSchema.default('/de-thi'),
    secondaryLabel: z.string().trim().min(1).max(60).default('Du Học Nghề có Lương'),
    secondaryHref: SafePublicUrlSchema.default('https://shdeducation.vn'),
    tertiaryLabel: z.string().trim().min(1).max(80).default('Tốt Nghiệp ở Việt Nam Làm việc tại Đức'),
    tertiaryHref: SafePublicUrlSchema.default('https://khoahoc.shdeducation.vn'),
    cards: z.array(FloatingSupportCardSchema).min(1).max(6).optional(),
  })
  .transform((val) => {
    const legacyHrefFix = (href: string, fallback: string) =>
      isSafeInternalOrHttpsUrl(href) ? href : fallback;

    const cards =
      val.cards && val.cards.length > 0
        ? val.cards
        : [
            {
              ...DEFAULT_FLOATING_SUPPORT_CARDS[0]!,
              ...splitCustomCardLines(val.primaryLabel, DEFAULT_FLOATING_SUPPORT_CARDS[0]!),
              href: legacyHrefFix(val.primaryHref, '/de-thi'),
            },
            {
              ...DEFAULT_FLOATING_SUPPORT_CARDS[1]!,
              ...splitCustomCardLines(val.secondaryLabel, DEFAULT_FLOATING_SUPPORT_CARDS[1]!),
              href: legacyHrefFix(val.secondaryHref, 'https://shdeducation.vn'),
            },
            {
              ...DEFAULT_FLOATING_SUPPORT_CARDS[2]!,
              ...splitCustomCardLines(val.tertiaryLabel, DEFAULT_FLOATING_SUPPORT_CARDS[2]!),
              href: legacyHrefFix(val.tertiaryHref, 'https://khoahoc.shdeducation.vn'),
            },
          ];

    const joinCardLabel = (card: FloatingSupportCard | undefined, fallback: string) =>
      card ? [card.titleLine1, card.titleLine2].filter(Boolean).join(' ').trim() || fallback : fallback;

    return {
      ...val,
      primaryLabel: joinCardLabel(cards[0], val.primaryLabel),
      primaryHref: cards[0]?.href ?? val.primaryHref,
      secondaryLabel: joinCardLabel(cards[1], val.secondaryLabel),
      secondaryHref: cards[1]?.href ?? val.secondaryHref,
      tertiaryLabel: joinCardLabel(cards[2], val.tertiaryLabel),
      tertiaryHref: cards[2]?.href ?? val.tertiaryHref,
      cards,
    };
  });
export type FloatingSupportValue = z.infer<typeof FloatingSupportValueSchema>;

export const DEFAULT_FLOATING_SUPPORT_VALUE: FloatingSupportValue =
  FloatingSupportValueSchema.parse({});

/* ============================================================================
 * 4. M11.04 — CTA BLOCKS CONFIG (`cta_blocks_config`)
 * ============================================================================ */
const TrackingKeySchema = z
  .string()
  .trim()
  .min(1)
  .max(80)
  .regex(/^[a-z0-9_.-]+$/u, 'Tracking key chỉ gồm chữ thường, số và dấu _, -, .');

export const CtaBlocksConfigSchema = z.object({
  bottomCta: z
    .object({
      enabled: z.boolean().default(true),
      headlinePrefix: z
        .string()
        .trim()
        .min(1)
        .max(140)
        .default('Lưu tiến độ làm bài và học trọn vẹn'),
      headlineHighlight: z.string().trim().min(1).max(60).default('miễn phí.'),
      description: z
        .string()
        .trim()
        .min(1)
        .max(400)
        .default(
          'Tạo tài khoản miễn phí để tiếp tục bài thi đang làm dở trên mọi thiết bị, theo dõi lịch sử điểm số theo từng Teil và nhận gợi ý lộ trình phù hợp mục tiêu A1 – B2.',
        ),
      primaryLabel: z.string().trim().min(1).max(80).default('Đăng ký tài khoản miễn phí'),
      primaryAction: z.enum(['open_auth', 'link']).default('open_auth'),
      primaryHref: SafePublicUrlSchema.default('/tai-khoan'),
      secondaryLabel: z.string().trim().min(1).max(80).default('Làm test thử ngay'),
      secondaryHref: SafePublicUrlSchema.default('/de-thi'),
      trackingEvent: TrackingKeySchema.default('cta_home_bottom_register'),
      campaignKey: TrackingKeySchema.default('r1_free_onboarding'),
    })
    .default({
      enabled: true,
      headlinePrefix: 'Lưu tiến độ làm bài và học trọn vẹn',
      headlineHighlight: 'miễn phí.',
      description:
        'Tạo tài khoản miễn phí để tiếp tục bài thi đang làm dở trên mọi thiết bị, theo dõi lịch sử điểm số theo từng Teil và nhận gợi ý lộ trình phù hợp mục tiêu A1 – B2.',
      primaryLabel: 'Đăng ký tài khoản miễn phí',
      primaryAction: 'open_auth',
      primaryHref: '/tai-khoan',
      secondaryLabel: 'Làm test thử ngay',
      secondaryHref: '/de-thi',
      trackingEvent: 'cta_home_bottom_register',
      campaignKey: 'r1_free_onboarding',
    }),
  hubCta: z
    .object({
      enabled: z.boolean().default(true),
      title: z.string().trim().min(1).max(140).default('Mở rộng quyền truy cập bằng Code SHD'),
      description: z
        .string()
        .trim()
        .min(1)
        .max(400)
        .default(
          'Toàn bộ tính năng tự học cốt lõi được cung cấp 100% miễn phí. Học viên SHD Education có thể nhập mã kích hoạt từ cố vấn để mở khóa kho đề bổ trợ tại /tai-khoan.',
        ),
      primaryLabel: z.string().trim().min(1).max(80).default('Nhập Code kích hoạt'),
      primaryHref: SafePublicUrlSchema.default('/tai-khoan'),
      secondaryLabel: z.string().trim().min(1).max(80).default('Khám phá khóa học SHD'),
      secondaryHref: SafePublicUrlSchema.default('https://khoahoc.shdeducation.vn'),
      trackingEvent: TrackingKeySchema.default('cta_hub_giftcode_activate'),
      campaignKey: TrackingKeySchema.default('shd_non_commercial_hub'),
    })
    .default({
      enabled: true,
      title: 'Mở rộng quyền truy cập bằng Code SHD',
      description:
        'Toàn bộ tính năng tự học cốt lõi được cung cấp 100% miễn phí. Học viên SHD Education có thể nhập mã kích hoạt từ cố vấn để mở khóa kho đề bổ trợ tại /tai-khoan.',
      primaryLabel: 'Nhập Code kích hoạt',
      primaryHref: '/tai-khoan',
      secondaryLabel: 'Khám phá khóa học SHD',
      secondaryHref: 'https://khoahoc.shdeducation.vn',
      trackingEvent: 'cta_hub_giftcode_activate',
      campaignKey: 'shd_non_commercial_hub',
    }),
});
export type CtaBlocksConfig = z.infer<typeof CtaBlocksConfigSchema>;

export const DEFAULT_CTA_BLOCKS_CONFIG: CtaBlocksConfig = CtaBlocksConfigSchema.parse({});

/* ============================================================================
 * 5. M11.05 — NAVIGATION & FOOTER CONFIG (`navigation_footer_config`)
 * ============================================================================ */
export const NavMenuItemConfigSchema = z.object({
  id: z.string().trim().min(1).max(40),
  label: z.string().trim().min(1).max(80),
  href: SafePublicUrlSchema,
  menuKind: z.enum(['exam', 'sample', 'listening', 'reading', 'none']).default('none'),
  isVisible: z.boolean().default(true),
  order: z.number().int().min(1).max(20),
});
export type NavMenuItemConfig = z.infer<typeof NavMenuItemConfigSchema>;

export const EcosystemLinkSchema = z.object({
  id: z.string().trim().min(1).max(40),
  label: z.string().trim().min(1).max(100),
  href: SafeContactUrlSchema,
  isVisible: z.boolean().default(true),
});
export type EcosystemLink = z.infer<typeof EcosystemLinkSchema>;

export const DEFAULT_NAV_MENU_ITEMS: NavMenuItemConfig[] = [
  { id: 'exams', label: 'ÖSD & Goethe Online-Test', href: '/de-thi', menuKind: 'exam', isVisible: true, order: 1 },
  { id: 'listening', label: 'Luyện Hören', href: '/luyen-nghe', menuKind: 'listening', isVisible: true, order: 2 },
  { id: 'reading', label: 'Luyện Lesen', href: '/luyen-doc', menuKind: 'reading', isVisible: true, order: 3 },
  { id: 'dictation', label: 'Chép chính tả', href: '/chep-chinh-ta', menuKind: 'none', isVisible: true, order: 4 },
  { id: 'samples', label: 'Bài mẫu', href: '/bai-mau', menuKind: 'sample', isVisible: true, order: 5 },
];

export const DEFAULT_ECOSYSTEM_LINKS: EcosystemLink[] = [
  { id: 'shd-main', label: 'SHD Education (shdeducation.vn)', href: 'https://shdeducation.vn', isVisible: true },
  {
    id: 'shd-self-study',
    label: 'Cổng Tự học (tuhoctiengduc.shdeducation.vn)',
    href: 'https://tuhoctiengduc.shdeducation.vn',
    isVisible: true,
  },
  {
    id: 'shd-lms',
    label: 'Cổng Khóa học (khoahoc.shdeducation.vn)',
    href: 'https://khoahoc.shdeducation.vn',
    isVisible: true,
  },
];

export const NavigationFooterConfigSchema = z.object({
  navItems: z.array(NavMenuItemConfigSchema).min(1).max(12).default(() => [...DEFAULT_NAV_MENU_ITEMS]),
  footerTagline: z
    .string()
    .trim()
    .min(1)
    .max(360)
    .default(
      'Nền tảng tự học tiếng Đức miễn phí thuộc SHD Education: luyện đề ÖSD, Goethe, TELC chuẩn khảo thí, phát triển 4 kỹ năng và nghe chép chính tả Diktat.',
    ),
  hotline: z.string().trim().max(80).default(''),
  contactEmail: z
    .string()
    .trim()
    .max(120)
    .default('cskh@shdeducation.vn')
    .refine(
      (val) => !val || /^[^\s<>"'`\\]+@[^\s<>"'`\\]+\.[^\s<>"'`\\]+$/u.test(val),
      'Email liên hệ không hợp lệ.',
    ),
  address: z.string().trim().max(240).default(''),
  ecosystemLinks: z
    .array(EcosystemLinkSchema)
    .min(1)
    .max(8)
    .default(() => [...DEFAULT_ECOSYSTEM_LINKS]),
  privacyLabel: z.string().trim().min(1).max(80).default('Chính sách bảo mật'),
  privacyHref: SafeContactUrlSchema.default('/de-thi'),
  termsLabel: z.string().trim().min(1).max(80).default('Điều khoản sử dụng'),
  termsHref: SafeContactUrlSchema.default('/tai-khoan'),
  copyrightText: z
    .string()
    .trim()
    .min(1)
    .max(160)
    .default('© 2026 SHD Education. Phát triển cho cộng đồng tự học tiếng Đức.'),
});
export type NavigationFooterConfig = z.infer<typeof NavigationFooterConfigSchema>;

export const DEFAULT_NAVIGATION_FOOTER_CONFIG: NavigationFooterConfig =
  NavigationFooterConfigSchema.parse({});

export const UpdateSiteSettingPayloadSchema = z.discriminatedUnion('key', [
  z.object({
    key: z.literal('homepage_hero_config'),
    isActive: z.boolean(),
    value: HomepageHeroConfigSchema,
  }),
  z.object({
    key: z.literal('top_announcement_bar'),
    isActive: z.boolean(),
    value: TopAnnouncementValueSchema,
  }),
  z.object({
    key: z.literal('floating_support_bar'),
    isActive: z.boolean(),
    value: FloatingSupportValueSchema,
  }),
  z.object({
    key: z.literal('cta_blocks_config'),
    isActive: z.boolean(),
    value: CtaBlocksConfigSchema,
  }),
  z.object({
    key: z.literal('navigation_footer_config'),
    isActive: z.boolean(),
    value: NavigationFooterConfigSchema,
  }),
]);
export type UpdateSiteSettingPayload = z.infer<typeof UpdateSiteSettingPayloadSchema>;

export interface SiteSettingEnvelope<T> {
  key: SiteSettingKey;
  isActive: boolean;
  value: T;
  updatedAt: string;
  updatedBy: string | null;
}

export interface FullSiteSettingsBundle {
  homepageHeroConfig: SiteSettingEnvelope<HomepageHeroConfig>;
  topAnnouncementBar: SiteSettingEnvelope<TopAnnouncementValue> & {
    currentlyVisible: boolean;
    scheduleStatus: AnnouncementScheduleStatus;
  };
  floatingSupportBar: SiteSettingEnvelope<FloatingSupportValue>;
  ctaBlocksConfig: SiteSettingEnvelope<CtaBlocksConfig>;
  navigationFooterConfig: SiteSettingEnvelope<NavigationFooterConfig>;
}
