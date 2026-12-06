'use client';

import type {
  AnnouncementScheduleEvaluation,
  CtaBlocksConfig,
  FloatingSupportValue,
  HomepageHeroConfig,
  NavigationFooterConfig,
  TopAnnouncementValue,
} from '@shd/contracts';
import { ArrowRight, Globe, Sparkles } from 'lucide-react';
import { StatusBadge } from '../ui';

export type CmsTabId =
  | 'homepage_hero_config'
  | 'top_announcement_bar'
  | 'floating_support_bar'
  | 'cta_blocks_config'
  | 'navigation_footer_config';

export function SettingsPreviewPane({
  activeTab,
  heroActive,
  heroValue,
  topActive,
  topValue,
  topSchedule,
  floatActive,
  floatValue,
  ctaActive,
  ctaValue,
  navActive,
  navValue,
}: {
  activeTab: CmsTabId;
  heroActive: boolean;
  heroValue: HomepageHeroConfig;
  topActive: boolean;
  topValue: TopAnnouncementValue;
  topSchedule: AnnouncementScheduleEvaluation;
  floatActive: boolean;
  floatValue: FloatingSupportValue;
  ctaActive: boolean;
  ctaValue: CtaBlocksConfig;
  navActive: boolean;
  navValue: NavigationFooterConfig;
}) {
  const scheduleBadge =
    topSchedule.status === 'active'
      ? { label: 'Đang hiển thị (Hiệu lực)', tone: 'success' as const }
      : topSchedule.status === 'scheduled'
        ? { label: 'Đã lên lịch chờ chạy', tone: 'info' as const }
        : topSchedule.status === 'expired'
          ? { label: 'Đã hết hạn lịch', tone: 'warning' as const }
          : { label: 'Đang tắt thủ công', tone: 'neutral' as const };

  return (
    <aside className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
      <div className="flex items-center justify-between border-b border-slate-100 pb-3">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
            Live Preview (`tuhoctiengduc`)
          </p>
          <h3 className="text-sm font-extrabold text-slate-900">Xem trước giao diện thực tế</h3>
        </div>
        <StatusBadge label="An toàn XSS" tone="success" dot />
      </div>

      {activeTab === 'homepage_hero_config' && (
        <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/70 p-4 text-center">
          <div className="flex items-center justify-between text-[11px]">
            <StatusBadge
              label={heroActive ? 'Hero đang bật' : 'Dùng mặc định hệ thống'}
              tone={heroActive ? 'success' : 'neutral'}
            />
            <span className="font-semibold text-slate-500">
              Floating Books: {heroValue.showFloatingBooks ? 'BẬT' : 'TẮT'}
            </span>
          </div>
          <div className="rounded-xl bg-white p-5 shadow-xs border border-slate-100">
            <p className="text-base font-black leading-snug text-slate-900">{heroValue.titleLine1}</p>
            <p className="text-base font-black leading-snug text-[#da2527]">{heroValue.titleLine2}</p>
            <p className="mt-0.5 text-sm font-semibold text-slate-700">{heroValue.titleLine3}</p>
            <p className="mt-3 text-[11px] leading-relaxed text-slate-600 line-clamp-3">
              {heroValue.description}
            </p>
            <div className="mt-4 flex flex-wrap justify-center gap-2">
              <span className="inline-flex items-center gap-1 rounded-lg bg-[#da2527] px-3.5 py-2 text-xs font-bold text-white">
                <span>{heroValue.primaryCtaLabel}</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </span>
              {heroValue.secondaryCtaLabel.trim() && (
                <span className="inline-flex items-center rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-700">
                  {heroValue.secondaryCtaLabel}
                </span>
              )}
            </div>
          </div>
          {heroValue.showPillarsSection && (
            <div className="rounded-lg border border-dashed border-slate-300 bg-white px-3 py-2 text-left">
              <p className="text-xs font-extrabold text-slate-800">{heroValue.pillarsSectionTitle}</p>
              <p className="mt-0.5 text-[11px] text-slate-500 line-clamp-2">
                {heroValue.pillarsSectionDescription}
              </p>
            </div>
          )}
        </div>
      )}

      {activeTab === 'top_announcement_bar' && (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <StatusBadge label={scheduleBadge.label} tone={scheduleBadge.tone} dot />
            <span className="font-mono text-[11px] text-slate-500">{topValue.timezone}</span>
          </div>
          <div
            className="rounded-xl border border-slate-200 px-4 py-3 text-xs font-medium shadow-xs"
            style={{ backgroundColor: topValue.backgroundColor, color: topValue.textColor }}
          >
            <div className="flex flex-wrap items-center gap-2.5">
              {topValue.avatarUrl && (
                <img
                  src={topValue.avatarUrl}
                  alt="Banner avatar"
                  className="h-6 w-6 rounded-full object-cover ring-1 ring-black/10"
                />
              )}
              <span>{topValue.badgeEmoji}</span>
              <span className="flex-1">{topValue.text}</span>
              <span
                className="inline-flex items-center rounded-full px-2.5 py-1 text-[11px] font-bold text-white"
                style={{ backgroundColor: topValue.accentColor }}
              >
                {topValue.ctaLabel}
              </span>
            </div>
          </div>
          {!topActive && (
            <p className="text-[11px] text-amber-700 font-semibold">
              Lưu ý: Nút bật/tắt thủ công đang TẮT nên banner sẽ ẩn trên Web công khai.
            </p>
          )}
        </div>
      )}

      {activeTab === 'floating_support_bar' && (
        <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4">
          <div className="flex items-center justify-between">
            <StatusBadge
              label={floatActive ? 'Sidebar đang BẬT' : 'Sidebar đang TẮT'}
              tone={floatActive ? 'success' : 'neutral'}
              dot
            />
            <span className="text-[11px] font-semibold text-slate-500">
              {floatValue.cards.filter((c) => c.isActive).length} thẻ hoạt động
            </span>
          </div>
          <div className="ml-auto flex max-w-[230px] flex-col gap-2">
            {floatValue.showModules &&
              floatValue.cards
                .filter((card) => card.isActive)
                .map((card) => (
                  <div
                    key={card.id}
                    className="flex items-center justify-between gap-2 rounded-xl px-3 py-2 text-white shadow-sm"
                    style={{
                      background: `linear-gradient(135deg, ${card.gradientFrom}, ${card.gradientTo})`,
                    }}
                  >
                    <div className="min-w-0 text-[11px] leading-tight">
                      <p className="truncate font-extrabold">{card.titleLine1}</p>
                      {card.titleLine2 && <p className="truncate opacity-90">{card.titleLine2}</p>}
                    </div>
                    <span className="text-sm">{card.badgeEmoji}</span>
                  </div>
                ))}
            <div className="flex justify-end gap-2 pt-1">
              {floatValue.showMessenger && (
                <span className="rounded-full bg-[#0084ff] px-2.5 py-1 text-[10px] font-bold text-white">
                  Messenger
                </span>
              )}
              {floatValue.showZalo && (
                <span className="rounded-full bg-[#0068ff] px-2.5 py-1 text-[10px] font-bold text-white">
                  Zalo
                </span>
              )}
            </div>
          </div>
        </div>
      )}

      {activeTab === 'cta_blocks_config' && (
        <div className="space-y-3">
          <StatusBadge
            label={ctaActive ? 'CTA Blocks Đang BẬT' : 'CTA Blocks Đang TẮT'}
            tone={ctaActive ? 'success' : 'neutral'}
          />
          {ctaValue.bottomCta.enabled && (
            <div className="rounded-xl bg-[#0f172a] p-4 text-white space-y-2">
              <p className="text-[10px] font-mono text-slate-400">
                {ctaValue.bottomCta.trackingEvent} · {ctaValue.bottomCta.campaignKey}
              </p>
              <p className="text-sm font-extrabold">
                {ctaValue.bottomCta.headlinePrefix}{' '}
                <span className="text-[#f87171]">{ctaValue.bottomCta.headlineHighlight}</span>
              </p>
              <p className="text-[11px] text-slate-300 line-clamp-2">
                {ctaValue.bottomCta.description}
              </p>
              <div className="flex flex-wrap gap-2 pt-1">
                <span className="rounded-lg bg-[#da2527] px-3 py-1.5 text-[11px] font-bold">
                  {ctaValue.bottomCta.primaryLabel}
                </span>
                <span className="rounded-lg border border-white/25 px-3 py-1.5 text-[11px] font-bold">
                  {ctaValue.bottomCta.secondaryLabel}
                </span>
              </div>
            </div>
          )}
          {ctaValue.hubCta.enabled && (
            <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-4 space-y-2">
              <p className="text-[10px] font-mono text-amber-800">
                {ctaValue.hubCta.trackingEvent} · Phi thương mại §5.1
              </p>
              <p className="text-xs font-extrabold text-slate-900">{ctaValue.hubCta.title}</p>
              <p className="text-[11px] text-slate-600 line-clamp-2">{ctaValue.hubCta.description}</p>
              <div className="flex flex-wrap gap-2">
                <span className="rounded-lg bg-slate-900 px-3 py-1.5 text-[11px] font-bold text-white">
                  {ctaValue.hubCta.primaryLabel}
                </span>
                <span className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-[11px] font-bold text-slate-700">
                  {ctaValue.hubCta.secondaryLabel}
                </span>
              </div>
            </div>
          )}
        </div>
      )}

      {activeTab === 'navigation_footer_config' && (
        <div className="space-y-3">
          <StatusBadge
            label={navActive ? 'Menu & Footer BẬT' : 'Dùng mặc định hệ thống'}
            tone={navActive ? 'success' : 'neutral'}
          />
          <div className="rounded-xl border border-slate-200 bg-white p-3">
            <p className="mb-2 text-[10px] font-bold uppercase tracking-wider text-slate-400">
              Top Navigation ({navValue.navItems.filter((n) => n.isVisible).length} mục hiển thị)
            </p>
            <div className="flex flex-wrap gap-1.5">
              {[...navValue.navItems]
                .sort((a, b) => a.order - b.order)
                .filter((item) => item.isVisible)
                .map((item) => (
                  <span
                    key={item.id}
                    className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-bold text-slate-700"
                  >
                    {item.label}
                  </span>
                ))}
            </div>
          </div>
          <div className="rounded-xl bg-[#0f172a] p-4 text-slate-300 space-y-2">
            <div className="flex items-center gap-1.5 text-xs font-bold text-white">
              <Sparkles className="h-3.5 w-3.5 text-[#f87171]" />
              <span>SHD Tự học tiếng Đức</span>
            </div>
            <p className="text-[11px] text-slate-400 line-clamp-2">{navValue.footerTagline}</p>
            {navValue.hotline && <p className="text-[11px] text-slate-400">Hotline: {navValue.hotline}</p>}
            {navValue.contactEmail && (
              <p className="text-[11px] text-slate-400">Email: {navValue.contactEmail}</p>
            )}
            <div className="pt-1 border-t border-slate-800 space-y-1">
              {navValue.ecosystemLinks
                .filter((link) => link.isVisible)
                .map((link) => (
                  <p key={link.id} className="flex items-center gap-1.5 text-[11px] text-sky-300">
                    <Globe className="h-3 w-3 shrink-0" />
                    <span className="truncate">{link.label}</span>
                  </p>
                ))}
            </div>
          </div>
        </div>
      )}
    </aside>
  );
}
