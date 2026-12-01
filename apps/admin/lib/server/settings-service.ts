import 'server-only';
import { z } from 'zod';
import type { AdminUser } from '../roles';
import { recordAdminAuditLog } from './audit';
import { getAdminPool } from './db';

export const TopAnnouncementValueSchema = z.object({
  badgeEmoji: z.string().max(16).default('✨'),
  text: z.string().trim().min(1).max(360),
  ctaLabel: z.string().trim().min(1).max(80),
  ctaHref: z.string().trim().min(1).max(200),
  backgroundColor: z.string().regex(/^#[0-9a-fA-F]{3,8}$/).default('#fef6ee'),
  textColor: z.string().regex(/^#[0-9a-fA-F]{3,8}$/).default('#1e293b'),
  accentColor: z.string().regex(/^#[0-9a-fA-F]{3,8}$/).default('#da2527'),
});

export const FloatingSupportValueSchema = z.object({
  showModules: z.boolean().default(true),
  showMessenger: z.boolean().default(true),
  showZalo: z.boolean().default(true),
  messengerHref: z.string().trim().min(1).max(300).default('https://www.messenger.com'),
  zaloHref: z.string().trim().min(1).max(300).default('https://zalo.me'),
  primaryLabel: z.string().trim().min(1).max(60).default('Điểm & Review'),
  primaryHref: z.string().trim().min(1).max(200).default('/de-thi'),
  secondaryLabel: z.string().trim().min(1).max(60).default('Du Học Nghề có Lương'),
  secondaryHref: z.string().trim().min(1).max(200).default('#shd-consult'),
  tertiaryLabel: z.string().trim().min(1).max(80).default('Tốt Nghiệp ở Việt Nam Làm việc tại Đức'),
  tertiaryHref: z.string().trim().min(1).max(200).default('/de-thi'),
});

export type TopAnnouncementValue = z.infer<typeof TopAnnouncementValueSchema>;
export type FloatingSupportValue = z.infer<typeof FloatingSupportValueSchema>;

export interface SiteSettingRecord<T> {
  key: 'top_announcement_bar' | 'floating_support_bar';
  isActive: boolean;
  value: T;
  updatedAt: string;
  updatedBy: string | null;
}

export interface AdminSiteSettingsPayload {
  topAnnouncementBar: SiteSettingRecord<TopAnnouncementValue>;
  floatingSupportBar: SiteSettingRecord<FloatingSupportValue>;
}

const DEFAULT_TOP_ANNOUNCEMENT: TopAnnouncementValue = {
  badgeEmoji: '✨',
  text: 'SHD Education khai giảng các lớp Tiếng Đức Cấp tốc & Tiêu chuẩn (A1 – B2) tại cơ sở Bình Thạnh & Online. Tặng kèm buổi học với Giáo viên bản ngữ!',
  ctaLabel: 'Xem lịch khai giảng',
  ctaHref: '/de-thi',
  backgroundColor: '#fef6ee',
  textColor: '#1e293b',
  accentColor: '#da2527',
};

const DEFAULT_FLOATING_SUPPORT: FloatingSupportValue = {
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

export async function getAdminSiteSettings(): Promise<AdminSiteSettingsPayload> {
  const res = await getAdminPool().query<{
    key: string;
    value: unknown;
    is_active: boolean;
    updated_at: Date | string;
    updated_by: string | null;
  }>(
    `SELECT key, value, is_active, updated_at, updated_by
       FROM site_settings
      WHERE key IN ('top_announcement_bar', 'floating_support_bar')`,
  );

  const byKey = new Map(res.rows.map((row) => [row.key, row]));
  const topRow = byKey.get('top_announcement_bar');
  const floatRow = byKey.get('floating_support_bar');

  const topParsed = TopAnnouncementValueSchema.safeParse(topRow?.value ?? DEFAULT_TOP_ANNOUNCEMENT);
  const floatParsed = FloatingSupportValueSchema.safeParse(floatRow?.value ?? DEFAULT_FLOATING_SUPPORT);

  return {
    topAnnouncementBar: {
      key: 'top_announcement_bar',
      isActive: topRow?.is_active ?? true,
      value: topParsed.success ? topParsed.data : DEFAULT_TOP_ANNOUNCEMENT,
      updatedAt: topRow?.updated_at
        ? new Date(topRow.updated_at).toISOString()
        : new Date().toISOString(),
      updatedBy: topRow?.updated_by ?? null,
    },
    floatingSupportBar: {
      key: 'floating_support_bar',
      isActive: floatRow?.is_active ?? true,
      value: floatParsed.success ? floatParsed.data : DEFAULT_FLOATING_SUPPORT,
      updatedAt: floatRow?.updated_at
        ? new Date(floatRow.updated_at).toISOString()
        : new Date().toISOString(),
      updatedBy: floatRow?.updated_by ?? null,
    },
  };
}

export async function updateAdminSiteSetting(
  input:
    | { key: 'top_announcement_bar'; isActive: boolean; value: unknown }
    | { key: 'floating_support_bar'; isActive: boolean; value: unknown },
  actor: AdminUser,
): Promise<AdminSiteSettingsPayload> {
  const validatedValue =
    input.key === 'top_announcement_bar'
      ? TopAnnouncementValueSchema.parse(input.value)
      : FloatingSupportValueSchema.parse(input.value);

  await getAdminPool().query(
    `INSERT INTO site_settings ("key", "value", "is_active", "updated_at", "updated_by")
     VALUES ($1, $2::jsonb, $3, now(), $4)
     ON CONFLICT ("key") DO UPDATE SET
       "value" = EXCLUDED."value",
       "is_active" = EXCLUDED."is_active",
       "updated_at" = now(),
       "updated_by" = EXCLUDED."updated_by"`,
    [input.key, JSON.stringify(validatedValue), input.isActive, actor.email],
  );

  await recordAdminAuditLog({
    actorEmail: actor.email,
    actorRole: actor.role,
    action: 'UPDATE_SITE_SETTING',
    targetType: 'site_settings',
    targetId: input.key,
    metadata: { isActive: input.isActive },
  });

  return getAdminSiteSettings();
}
