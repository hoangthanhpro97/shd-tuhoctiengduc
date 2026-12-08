'use client';

import {
  DEFAULT_CTA_BLOCKS_CONFIG,
  DEFAULT_FLOATING_SUPPORT_VALUE,
  DEFAULT_HOMEPAGE_HERO_CONFIG,
  DEFAULT_NAVIGATION_FOOTER_CONFIG,
  DEFAULT_TOP_ANNOUNCEMENT_VALUE,
  evaluateAnnouncementSchedule,
  type CtaBlocksConfig,
  type FloatingSupportValue,
  type HomepageHeroConfig,
  type NavigationFooterConfig,
  type SiteSettingKey,
  type TopAnnouncementValue,
} from '@shd/contracts';
import {
  ArrowDown,
  ArrowUp,
  CalendarClock,
  CheckCircle2,
  Eye,
  History,
  LayoutTemplate,
  Link2,
  Megaphone,
  PanelRight,
  RotateCcw,
  Save,
  ShieldCheck,
} from 'lucide-react';
import { useState } from 'react';
import { hasPermission } from '../lib/permissions';
import { getRoleDisplayMeta, type AnyAdminRole } from '../lib/roles';
import type { AdminSiteSettingsPayload } from '../lib/server/settings-service';
import { FloatingCardsEditor } from './settings/FloatingCardsEditor';
import { SettingsPreviewPane, type CmsTabId } from './settings/SettingsPreviewPane';
import {
  AuditHistoryDrawer,
  ConfirmModal,
  ErrorBanner,
  StatusBadge,
  type AuditHistoryItem,
} from './ui';

const TABS: Array<{ id: CmsTabId; code: string; label: string; icon: typeof LayoutTemplate }> = [
  { id: 'homepage_hero_config', code: 'M11.01', label: 'Trang chủ Hero', icon: LayoutTemplate },
  { id: 'top_announcement_bar', code: 'M11.02', label: 'Banner & Lịch hẹn', icon: Megaphone },
  { id: 'floating_support_bar', code: 'M11.03', label: 'Floating Sidebar', icon: PanelRight },
  { id: 'cta_blocks_config', code: 'M11.04', label: 'CTA Blocks', icon: Link2 },
  { id: 'navigation_footer_config', code: 'M11.05', label: 'Menu & Footer 4 miền', icon: CalendarClock },
];

function toDatetimeLocalValue(raw: string | null | undefined): string {
  if (!raw) return '';
  const match = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2})/.exec(raw.trim());
  return match ? match[1]! : '';
}

function fromDatetimeLocalValue(localValue: string): string | null {
  const trimmed = localValue.trim();
  if (!trimmed) return null;
  return `${trimmed}:00+07:00`;
}

export function SettingsClient({
  initialSettings,
  userRole = 'admin',
}: {
  initialSettings: AdminSiteSettingsPayload;
  userRole?: AnyAdminRole;
}) {
  const canWrite = hasPermission(userRole, 'settings:write');
  const readOnly = !canWrite;
  const roleDisplayLabel = getRoleDisplayMeta(userRole).label;

  const [activeTab, setActiveTab] = useState<CmsTabId>('homepage_hero_config');

  const [heroActive, setHeroActive] = useState(initialSettings.homepageHeroConfig.isActive);
  const [heroValue, setHeroValue] = useState<HomepageHeroConfig>(
    initialSettings.homepageHeroConfig.value,
  );
  const [heroMeta, setHeroMeta] = useState({
    updatedAt: initialSettings.homepageHeroConfig.updatedAt,
    updatedBy: initialSettings.homepageHeroConfig.updatedBy,
  });

  const [topActive, setTopActive] = useState(initialSettings.topAnnouncementBar.isActive);
  const [topValue, setTopValue] = useState<TopAnnouncementValue>(
    initialSettings.topAnnouncementBar.value,
  );
  const [topMeta, setTopMeta] = useState({
    updatedAt: initialSettings.topAnnouncementBar.updatedAt,
    updatedBy: initialSettings.topAnnouncementBar.updatedBy,
  });

  const [floatActive, setFloatActive] = useState(initialSettings.floatingSupportBar.isActive);
  const [floatValue, setFloatValue] = useState<FloatingSupportValue>(
    initialSettings.floatingSupportBar.value,
  );
  const [floatMeta, setFloatMeta] = useState({
    updatedAt: initialSettings.floatingSupportBar.updatedAt,
    updatedBy: initialSettings.floatingSupportBar.updatedBy,
  });

  const [ctaActive, setCtaActive] = useState(initialSettings.ctaBlocksConfig.isActive);
  const [ctaValue, setCtaValue] = useState<CtaBlocksConfig>(initialSettings.ctaBlocksConfig.value);
  const [ctaMeta, setCtaMeta] = useState({
    updatedAt: initialSettings.ctaBlocksConfig.updatedAt,
    updatedBy: initialSettings.ctaBlocksConfig.updatedBy,
  });

  const [navActive, setNavActive] = useState(initialSettings.navigationFooterConfig.isActive);
  const [navValue, setNavValue] = useState<NavigationFooterConfig>(
    initialSettings.navigationFooterConfig.value,
  );
  const [navMeta, setNavMeta] = useState({
    updatedAt: initialSettings.navigationFooterConfig.updatedAt,
    updatedBy: initialSettings.navigationFooterConfig.updatedBy,
  });

  const [auditLogs, setAuditLogs] = useState(initialSettings.auditLogs ?? []);
  const [auditOpen, setAuditOpen] = useState(false);
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);

  const [savingKey, setSavingKey] = useState<SiteSettingKey | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const topSchedule = evaluateAnnouncementSchedule(topActive, topValue);

  function hydratePayload(payload: AdminSiteSettingsPayload) {
    setHeroActive(payload.homepageHeroConfig.isActive);
    setHeroValue(payload.homepageHeroConfig.value);
    setHeroMeta({
      updatedAt: payload.homepageHeroConfig.updatedAt,
      updatedBy: payload.homepageHeroConfig.updatedBy,
    });

    setTopActive(payload.topAnnouncementBar.isActive);
    setTopValue(payload.topAnnouncementBar.value);
    setTopMeta({
      updatedAt: payload.topAnnouncementBar.updatedAt,
      updatedBy: payload.topAnnouncementBar.updatedBy,
    });

    setFloatActive(payload.floatingSupportBar.isActive);
    setFloatValue(payload.floatingSupportBar.value);
    setFloatMeta({
      updatedAt: payload.floatingSupportBar.updatedAt,
      updatedBy: payload.floatingSupportBar.updatedBy,
    });

    setCtaActive(payload.ctaBlocksConfig.isActive);
    setCtaValue(payload.ctaBlocksConfig.value);
    setCtaMeta({
      updatedAt: payload.ctaBlocksConfig.updatedAt,
      updatedBy: payload.ctaBlocksConfig.updatedBy,
    });

    setNavActive(payload.navigationFooterConfig.isActive);
    setNavValue(payload.navigationFooterConfig.value);
    setNavMeta({
      updatedAt: payload.navigationFooterConfig.updatedAt,
      updatedBy: payload.navigationFooterConfig.updatedBy,
    });

    setAuditLogs(payload.auditLogs ?? []);
  }

  async function saveSetting(
    key: SiteSettingKey,
    isActive: boolean,
    value:
      | HomepageHeroConfig
      | TopAnnouncementValue
      | FloatingSupportValue
      | CtaBlocksConfig
      | NavigationFooterConfig,
  ) {
    if (readOnly) return;
    setSavingKey(key);
    setNotice(null);
    setError(null);

    try {
      const res = await fetch('/api/v1/settings', {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ key, isActive, value }),
      });
      const payload = (await res.json()) as AdminSiteSettingsPayload & { detail?: string };
      if (!res.ok) {
        setError(payload.detail ?? 'Không thể lưu cấu hình Website CMS.');
        return;
      }

      hydratePayload(payload);
      const savedTabLabel = TABS.find((t) => t.id === key)?.label ?? 'Website CMS';
      setNotice(
        `Đã lưu cấu hình [${savedTabLabel}] lúc ${new Date().toLocaleTimeString('vi-VN')}. Website Tự Học đã tự động đồng bộ.`,
      );
    } catch {
      setError('Lỗi mạng khi lưu cấu hình.');
    } finally {
      setSavingKey(null);
    }
  }

  function applyResetToActiveTab() {
    setConfirmResetOpen(false);
    setError(null);
    if (activeTab === 'homepage_hero_config') {
      setHeroActive(true);
      setHeroValue(DEFAULT_HOMEPAGE_HERO_CONFIG);
      return;
    }
    if (activeTab === 'top_announcement_bar') {
      setTopActive(true);
      setTopValue(DEFAULT_TOP_ANNOUNCEMENT_VALUE);
      return;
    }
    if (activeTab === 'floating_support_bar') {
      setFloatActive(true);
      setFloatValue(DEFAULT_FLOATING_SUPPORT_VALUE);
      return;
    }
    if (activeTab === 'cta_blocks_config') {
      setCtaActive(true);
      setCtaValue(DEFAULT_CTA_BLOCKS_CONFIG);
      return;
    }
    setNavActive(true);
    setNavValue(DEFAULT_NAVIGATION_FOOTER_CONFIG);
  }

  function moveNavItem(index: number, delta: -1 | 1) {
    const sorted = [...navValue.navItems].sort((a, b) => a.order - b.order);
    const target = index + delta;
    if (target < 0 || target >= sorted.length) return;
    const [item] = sorted.splice(index, 1);
    if (!item) return;
    sorted.splice(target, 0, item);
    setNavValue({
      ...navValue,
      navItems: sorted.map((entry, idx) => ({ ...entry, order: idx + 1 })),
    });
  }

  const auditDrawerItems: AuditHistoryItem[] = auditLogs.map((entry) => ({
    id: entry.id,
    action: entry.action,
    actorEmail: entry.actorEmail,
    actorRole: entry.actorRole,
    createdAt: entry.createdAt,
    targetType: entry.targetType,
    targetId: entry.targetId,
    summary: `Key: ${entry.targetId} · isActive=${String(entry.metadata?.isActive ?? '—')}`,
  }));

  const currentMeta =
    activeTab === 'homepage_hero_config'
      ? heroMeta
      : activeTab === 'top_announcement_bar'
        ? topMeta
        : activeTab === 'floating_support_bar'
          ? floatMeta
          : activeTab === 'cta_blocks_config'
            ? ctaMeta
            : navMeta;

  const activeTabLabel = TABS.find((t) => t.id === activeTab)?.label ?? 'Website CMS';

  function handleSaveCurrentTab() {
    if (activeTab === 'homepage_hero_config') return saveSetting(activeTab, heroActive, heroValue);
    if (activeTab === 'top_announcement_bar') return saveSetting(activeTab, topActive, topValue);
    if (activeTab === 'floating_support_bar') return saveSetting(activeTab, floatActive, floatValue);
    if (activeTab === 'cta_blocks_config') return saveSetting(activeTab, ctaActive, ctaValue);
    return saveSetting(activeTab, navActive, navValue);
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-bold uppercase tracking-wider text-[#da2527]">
              M11 · Website CMS Toàn phần
            </span>
            <StatusBadge label="Phi thương mại §5.1" tone="info" />
            {readOnly && <StatusBadge label="Chỉ đọc (Auditor)" tone="warning" dot />}
          </div>
          <h1 className="mt-1 text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">
            Quản trị giao diện Website Tự Học
          </h1>
          <p className="mt-1 text-xs text-slate-500">
            Đồng bộ trực tiếp sang Website Tự Học · mọi đường dẫn đều được kiểm tra hợp lệ và an toàn trước khi lưu.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setAuditOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
          >
            <History className="h-4 w-4 text-slate-500" />
            <span>Nhật ký chỉnh sửa ({auditLogs.length})</span>
          </button>
          {!readOnly && (
            <button
              type="button"
              onClick={() => setConfirmResetOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
            >
              <RotateCcw className="h-4 w-4 text-slate-500" />
              <span>Khôi phục mặc định tab</span>
            </button>
          )}
        </div>
      </div>

      {/* Non-commercial compliance & ReadOnly notice */}
      {readOnly && (
        <div className="flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs font-semibold text-amber-900">
          <Eye className="h-4 w-4 shrink-0 text-amber-700" />
          <span>
            Bạn đang đăng nhập với vai trò <strong>{roleDisplayLabel}</strong> — chỉ được phép xem cấu hình và nhật ký chỉnh sửa, không thể lưu thay đổi.
          </span>
        </div>
      )}

      {notice && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-bold text-emerald-800">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {error && (
        <ErrorBanner
          title="Không thể cập nhật cấu hình CMS"
          message={error}
          onDismiss={() => setError(null)}
        />
      )}

      {/* 5 Tabs Navigation */}
      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3" role="tablist">
        {TABS.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => {
                setActiveTab(tab.id);
                setNotice(null);
                setError(null);
              }}
              className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-bold transition-colors ${
                active
                  ? 'bg-[#da2527] text-white shadow-xs'
                  : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              <Icon className="h-4 w-4" />
              <span className={active ? 'text-rose-100' : 'text-slate-400'}>{tab.code}</span>
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* Main Editor + Live Preview Grid */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        <section className="xl:col-span-7 rounded-2xl border border-slate-200 bg-white p-6 shadow-xs space-y-5">
          {/* Tab 1: Homepage Hero */}
          {activeTab === 'homepage_hero_config' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <div>
                  <h2 className="text-base font-extrabold text-slate-900">
                    M11.01 · Hero Trang chủ &amp; Bố cục Trải nghiệm
                  </h2>
                  <p className="text-[11px] text-slate-500">
                    Tiêu đề chính, nút hành động và 4 thẻ trụ cột trang chủ
                  </p>
                </div>
                <label className="inline-flex cursor-pointer items-center gap-2 rounded-full border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-bold">
                  <input
                    type="checkbox"
                    disabled={readOnly}
                    checked={heroActive}
                    onChange={(e) => setHeroActive(e.target.checked)}
                    className="h-4 w-4 accent-[#da2527]"
                  />
                  <span>{heroActive ? 'Đang BẬT' : 'Đang TẮT'}</span>
                </label>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <label className="block text-xs font-bold text-slate-700">
                  Tiêu đề dòng 1
                  <input
                    type="text"
                    disabled={readOnly}
                    value={heroValue.titleLine1}
                    onChange={(e) => setHeroValue({ ...heroValue, titleLine1: e.target.value })}
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-medium"
                  />
                </label>
                <label className="block text-xs font-bold text-slate-700">
                  Tiêu đề dòng 2 (Đỏ nổi bật)
                  <input
                    type="text"
                    disabled={readOnly}
                    value={heroValue.titleLine2}
                    onChange={(e) => setHeroValue({ ...heroValue, titleLine2: e.target.value })}
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-medium"
                  />
                </label>
                <label className="block text-xs font-bold text-slate-700">
                  Tiêu đề dòng 3
                  <input
                    type="text"
                    disabled={readOnly}
                    value={heroValue.titleLine3}
                    onChange={(e) => setHeroValue({ ...heroValue, titleLine3: e.target.value })}
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-medium"
                  />
                </label>
              </div>

              <label className="block text-xs font-bold text-slate-700">
                Đoạn mô tả Hero
                <textarea
                  rows={3}
                  disabled={readOnly}
                  value={heroValue.description}
                  onChange={(e) => setHeroValue({ ...heroValue, description: e.target.value })}
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs leading-relaxed"
                />
              </label>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <label className="block text-xs font-bold text-slate-700">
                  Nhãn CTA chính
                  <input
                    type="text"
                    disabled={readOnly}
                    value={heroValue.primaryCtaLabel}
                    onChange={(e) => setHeroValue({ ...heroValue, primaryCtaLabel: e.target.value })}
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
                  />
                </label>
                <label className="block text-xs font-bold text-slate-700">
                  Hành động CTA chính
                  <select
                    disabled={readOnly}
                    value={heroValue.primaryCtaAction}
                    onChange={(e) =>
                      setHeroValue({
                        ...heroValue,
                        primaryCtaAction: e.target.value === 'link' ? 'link' : 'open_auth',
                      })
                    }
                    className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs"
                  >
                    <option value="open_auth">Mở popup Đăng ký miễn phí</option>
                    <option value="link">Điều hướng liên kết</option>
                  </select>
                </label>
                <label className="block text-xs font-bold text-slate-700">
                  Link CTA chính (khi điều hướng)
                  <input
                    type="text"
                    disabled={readOnly}
                    value={heroValue.primaryCtaHref}
                    onChange={(e) => setHeroValue({ ...heroValue, primaryCtaHref: e.target.value })}
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-xs"
                  />
                </label>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="block text-xs font-bold text-slate-700">
                  Nhãn CTA phụ (để trống nếu ẩn)
                  <input
                    type="text"
                    disabled={readOnly}
                    value={heroValue.secondaryCtaLabel}
                    onChange={(e) => setHeroValue({ ...heroValue, secondaryCtaLabel: e.target.value })}
                    placeholder="Ví dụ: Khám phá kho đề"
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
                  />
                </label>
                <label className="block text-xs font-bold text-slate-700">
                  Link CTA phụ (`/` hoặc `https://`)
                  <input
                    type="text"
                    disabled={readOnly}
                    value={heroValue.secondaryCtaHref}
                    onChange={(e) => setHeroValue({ ...heroValue, secondaryCtaHref: e.target.value })}
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-xs"
                  />
                </label>
              </div>

              <div className="flex flex-wrap gap-4 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs font-bold text-slate-700">
                <label className="inline-flex items-center gap-2">
                  <input
                    type="checkbox"
                    disabled={readOnly}
                    checked={heroValue.showFloatingBooks}
                    onChange={(e) =>
                      setHeroValue({ ...heroValue, showFloatingBooks: e.target.checked })
                    }
                    className="h-4 w-4 accent-[#da2527]"
                  />
                  <span>Hiệu ứng sách trôi nổi 3 lớp</span>
                </label>
                <label className="inline-flex items-center gap-2">
                  <input
                    type="checkbox"
                    disabled={readOnly}
                    checked={heroValue.showPillarsSection}
                    onChange={(e) =>
                      setHeroValue({ ...heroValue, showPillarsSection: e.target.checked })
                    }
                    className="h-4 w-4 accent-[#da2527]"
                  />
                  <span>Hiển thị khối 4 trụ cột &quot;SHD có gì?&quot;</span>
                </label>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="block text-xs font-bold text-slate-700">
                  Tiêu đề khối 4 trụ cột
                  <input
                    type="text"
                    disabled={readOnly}
                    value={heroValue.pillarsSectionTitle}
                    onChange={(e) =>
                      setHeroValue({ ...heroValue, pillarsSectionTitle: e.target.value })
                    }
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
                  />
                </label>
                <label className="block text-xs font-bold text-slate-700">
                  Mô tả khối 4 trụ cột
                  <input
                    type="text"
                    disabled={readOnly}
                    value={heroValue.pillarsSectionDescription}
                    onChange={(e) =>
                      setHeroValue({ ...heroValue, pillarsSectionDescription: e.target.value })
                    }
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
                  />
                </label>
              </div>
            </div>
          )}

          {/* Tab 2: Top Announcement Bar & Schedule */}
          {activeTab === 'top_announcement_bar' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <div>
                  <h2 className="text-base font-extrabold text-slate-900">
                    M11.02 · Thanh Thông báo Đầu trang &amp; Lịch Hiển thị
                  </h2>
                  <p className="text-[11px] text-slate-500">
                    Nội dung banner trên cùng, liên kết và lịch bật/tắt tự động
                  </p>
                </div>
                <label className="inline-flex cursor-pointer items-center gap-2 rounded-full border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-bold">
                  <input
                    type="checkbox"
                    disabled={readOnly}
                    checked={topActive}
                    onChange={(e) => setTopActive(e.target.checked)}
                    className="h-4 w-4 accent-[#da2527]"
                  />
                  <span>{topActive ? 'Đang BẬT' : 'Đang TẮT'}</span>
                </label>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
                <label className="block text-xs font-bold text-slate-700 sm:col-span-3">
                  Badge Emoji
                  <input
                    type="text"
                    disabled={readOnly}
                    value={topValue.badgeEmoji}
                    onChange={(e) => setTopValue({ ...topValue, badgeEmoji: e.target.value })}
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
                  />
                </label>
                <label className="block text-xs font-bold text-slate-700 sm:col-span-9">
                  Avatar / Thumbnail URL (tùy chọn, `/` hoặc `https://`)
                  <input
                    type="text"
                    disabled={readOnly}
                    value={topValue.avatarUrl ?? ''}
                    onChange={(e) =>
                      setTopValue({ ...topValue, avatarUrl: e.target.value.trim() || null })
                    }
                    placeholder="/images/banner-icon.png hoặc https://cdn..."
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-xs"
                  />
                </label>
              </div>

              <label className="block text-xs font-bold text-slate-700">
                Nội dung thông báo
                <textarea
                  rows={2}
                  disabled={readOnly}
                  value={topValue.text}
                  onChange={(e) => setTopValue({ ...topValue, text: e.target.value })}
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
                />
              </label>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="block text-xs font-bold text-slate-700">
                  Nhãn nút CTA
                  <input
                    type="text"
                    disabled={readOnly}
                    value={topValue.ctaLabel}
                    onChange={(e) => setTopValue({ ...topValue, ctaLabel: e.target.value })}
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
                  />
                </label>
                <label className="block text-xs font-bold text-slate-700">
                  Link CTA (`/` hoặc `https://`)
                  <input
                    type="text"
                    disabled={readOnly}
                    value={topValue.ctaHref}
                    onChange={(e) => setTopValue({ ...topValue, ctaHref: e.target.value })}
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-xs"
                  />
                </label>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <label className="block text-xs font-bold text-slate-700">
                  Màu nền
                  <input
                    type="text"
                    disabled={readOnly}
                    value={topValue.backgroundColor}
                    onChange={(e) => setTopValue({ ...topValue, backgroundColor: e.target.value })}
                    className="mt-1 w-full rounded-xl border border-slate-200 px-2.5 py-2 font-mono text-xs"
                  />
                </label>
                <label className="block text-xs font-bold text-slate-700">
                  Màu chữ
                  <input
                    type="text"
                    disabled={readOnly}
                    value={topValue.textColor}
                    onChange={(e) => setTopValue({ ...topValue, textColor: e.target.value })}
                    className="mt-1 w-full rounded-xl border border-slate-200 px-2.5 py-2 font-mono text-xs"
                  />
                </label>
                <label className="block text-xs font-bold text-slate-700">
                  Màu nút
                  <input
                    type="text"
                    disabled={readOnly}
                    value={topValue.accentColor}
                    onChange={(e) => setTopValue({ ...topValue, accentColor: e.target.value })}
                    className="mt-1 w-full rounded-xl border border-slate-200 px-2.5 py-2 font-mono text-xs"
                  />
                </label>
              </div>

              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-extrabold text-slate-800">
                    Lịch hẹn tự động theo múi giờ <code className="text-[#da2527]">Asia/Ho_Chi_Minh</code>
                  </span>
                  <StatusBadge
                    label={
                      topSchedule.status === 'active'
                        ? 'Trong khung giờ hiệu lực'
                        : topSchedule.status === 'scheduled'
                          ? 'Chưa tới giờ bắt đầu'
                          : topSchedule.status === 'expired'
                            ? 'Đã quá hạn kết thúc'
                            : 'Đang tắt'
                    }
                    tone={topSchedule.status === 'active' ? 'success' : 'warning'}
                  />
                </div>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <label className="block text-xs font-bold text-slate-700">
                    Bắt đầu hiển thị (để trống = ngay lập tức)
                    <input
                      type="datetime-local"
                      disabled={readOnly}
                      value={toDatetimeLocalValue(topValue.startAt)}
                      onChange={(e) =>
                        setTopValue({ ...topValue, startAt: fromDatetimeLocalValue(e.target.value) })
                      }
                      className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs"
                    />
                  </label>
                  <label className="block text-xs font-bold text-slate-700">
                    Kết thúc hiển thị (để trống = không giới hạn)
                    <input
                      type="datetime-local"
                      disabled={readOnly}
                      value={toDatetimeLocalValue(topValue.endAt)}
                      onChange={(e) =>
                        setTopValue({ ...topValue, endAt: fromDatetimeLocalValue(e.target.value) })
                      }
                      className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs"
                    />
                  </label>
                </div>
                {!readOnly && (topValue.startAt || topValue.endAt) && (
                  <button
                    type="button"
                    onClick={() => setTopValue({ ...topValue, startAt: null, endAt: null })}
                    className="text-xs font-bold text-[#da2527] hover:underline"
                  >
                    Xóa lịch hẹn (hiển thị liên tục)
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Tab 3: Floating Support Bar */}
          {activeTab === 'floating_support_bar' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <div>
                  <h2 className="text-base font-extrabold text-slate-900">
                    M11.03 · Thanh Hỗ trợ Nổi &amp; Thứ tự Thẻ
                  </h2>
                  <p className="text-[11px] text-slate-500">
                    Thanh thẻ nổi bên phải màn hình và thứ tự hiển thị
                  </p>
                </div>
                <label className="inline-flex cursor-pointer items-center gap-2 rounded-full border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-bold">
                  <input
                    type="checkbox"
                    disabled={readOnly}
                    checked={floatActive}
                    onChange={(e) => setFloatActive(e.target.checked)}
                    className="h-4 w-4 accent-[#da2527]"
                  />
                  <span>{floatActive ? 'Đang BẬT' : 'Đang TẮT'}</span>
                </label>
              </div>

              <div className="flex flex-wrap gap-4 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs font-bold text-slate-700">
                <label className="inline-flex items-center gap-2">
                  <input
                    type="checkbox"
                    disabled={readOnly}
                    checked={floatValue.showModules}
                    onChange={(e) => setFloatValue({ ...floatValue, showModules: e.target.checked })}
                    className="h-4 w-4 accent-[#da2527]"
                  />
                  <span>Hiển thị nhóm thẻ nổi</span>
                </label>
                <label className="inline-flex items-center gap-2">
                  <input
                    type="checkbox"
                    disabled={readOnly}
                    checked={floatValue.showMessenger}
                    onChange={(e) =>
                      setFloatValue({ ...floatValue, showMessenger: e.target.checked })
                    }
                    className="h-4 w-4 accent-[#da2527]"
                  />
                  <span>Nút Messenger</span>
                </label>
                <label className="inline-flex items-center gap-2">
                  <input
                    type="checkbox"
                    disabled={readOnly}
                    checked={floatValue.showZalo}
                    onChange={(e) => setFloatValue({ ...floatValue, showZalo: e.target.checked })}
                    className="h-4 w-4 accent-[#da2527]"
                  />
                  <span>Nút Zalo</span>
                </label>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="block text-xs font-bold text-slate-700">
                  Link Messenger (`https://...`)
                  <input
                    type="text"
                    disabled={readOnly}
                    value={floatValue.messengerHref}
                    onChange={(e) => setFloatValue({ ...floatValue, messengerHref: e.target.value })}
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-xs"
                  />
                </label>
                <label className="block text-xs font-bold text-slate-700">
                  Link Zalo (`https://...`)
                  <input
                    type="text"
                    disabled={readOnly}
                    value={floatValue.zaloHref}
                    onChange={(e) => setFloatValue({ ...floatValue, zaloHref: e.target.value })}
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-xs"
                  />
                </label>
              </div>

              <FloatingCardsEditor
                cards={floatValue.cards}
                readOnly={readOnly}
                onChange={(cards) => setFloatValue({ ...floatValue, cards })}
              />
            </div>
          )}

          {/* Tab 4: CTA Blocks */}
          {activeTab === 'cta_blocks_config' && (
            <div className="space-y-5">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <div>
                  <h2 className="text-base font-extrabold text-slate-900">
                    M11.04 · CTA Điều hướng &amp; Kích hoạt Code (Phi thương mại §5.1)
                  </h2>
                  <p className="text-[11px] text-slate-500">
                    Khối kêu gọi hành động trên trang chủ, bài mẫu và trang kích hoạt code
                  </p>
                </div>
                <label className="inline-flex cursor-pointer items-center gap-2 rounded-full border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-bold">
                  <input
                    type="checkbox"
                    disabled={readOnly}
                    checked={ctaActive}
                    onChange={(e) => setCtaActive(e.target.checked)}
                    className="h-4 w-4 accent-[#da2527]"
                  />
                  <span>{ctaActive ? 'Đang BẬT' : 'Đang TẮT'}</span>
                </label>
              </div>

              <div className="flex items-center gap-2 rounded-xl border border-sky-200 bg-sky-50 px-3.5 py-2.5 text-xs font-semibold text-sky-900">
                <ShieldCheck className="h-4 w-4 shrink-0 text-sky-700" />
                <span>
                  Quy chuẩn Proposal §5.1: nền tảng Tự học không đặt giá hay thanh toán; chỉ hỗ trợ CTA đăng ký miễn phí, nhập Code học viên và dẫn cổng `khoahoc.shdeducation.vn`.
                </span>
              </div>

              {/* Bottom CTA */}
              <div className="space-y-3 rounded-xl border border-slate-200 p-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-700">
                    1. Khối CTA cuối trang chủ
                  </h3>
                  <label className="inline-flex items-center gap-1.5 text-xs font-bold">
                    <input
                      type="checkbox"
                      disabled={readOnly}
                      checked={ctaValue.bottomCta.enabled}
                      onChange={(e) =>
                        setCtaValue({
                          ...ctaValue,
                          bottomCta: { ...ctaValue.bottomCta, enabled: e.target.checked },
                        })
                      }
                      className="h-3.5 w-3.5 accent-[#da2527]"
                    />
                    <span>Hiển thị</span>
                  </label>
                </div>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                  <label className="block text-xs font-bold text-slate-700 sm:col-span-2">
                    Tiêu đề chính
                    <input
                      type="text"
                      disabled={readOnly}
                      value={ctaValue.bottomCta.headlinePrefix}
                      onChange={(e) =>
                        setCtaValue({
                          ...ctaValue,
                          bottomCta: { ...ctaValue.bottomCta, headlinePrefix: e.target.value },
                        })
                      }
                      className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-1.5 text-xs"
                    />
                  </label>
                  <label className="block text-xs font-bold text-slate-700">
                    Từ nhấn mạnh
                    <input
                      type="text"
                      disabled={readOnly}
                      value={ctaValue.bottomCta.headlineHighlight}
                      onChange={(e) =>
                        setCtaValue({
                          ...ctaValue,
                          bottomCta: { ...ctaValue.bottomCta, headlineHighlight: e.target.value },
                        })
                      }
                      className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-1.5 text-xs"
                    />
                  </label>
                </div>
                <textarea
                  rows={2}
                  disabled={readOnly}
                  value={ctaValue.bottomCta.description}
                  onChange={(e) =>
                    setCtaValue({
                      ...ctaValue,
                      bottomCta: { ...ctaValue.bottomCta, description: e.target.value },
                    })
                  }
                  className="w-full rounded-lg border border-slate-200 px-3 py-1.5 text-xs"
                />
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <label className="block text-xs font-bold text-slate-700">
                    Nút chính
                    <input
                      type="text"
                      disabled={readOnly}
                      value={ctaValue.bottomCta.primaryLabel}
                      onChange={(e) =>
                        setCtaValue({
                          ...ctaValue,
                          bottomCta: { ...ctaValue.bottomCta, primaryLabel: e.target.value },
                        })
                      }
                      className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-1.5 text-xs"
                    />
                  </label>
                  <label className="block text-xs font-bold text-slate-700">
                    Nút phụ &amp; Link
                    <div className="mt-1 grid grid-cols-2 gap-1.5">
                      <input
                        type="text"
                        disabled={readOnly}
                        value={ctaValue.bottomCta.secondaryLabel}
                        onChange={(e) =>
                          setCtaValue({
                            ...ctaValue,
                            bottomCta: { ...ctaValue.bottomCta, secondaryLabel: e.target.value },
                          })
                        }
                        className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs"
                      />
                      <input
                        type="text"
                        disabled={readOnly}
                        value={ctaValue.bottomCta.secondaryHref}
                        onChange={(e) =>
                          setCtaValue({
                            ...ctaValue,
                            bottomCta: { ...ctaValue.bottomCta, secondaryHref: e.target.value },
                          })
                        }
                        className="rounded-lg border border-slate-200 px-2.5 py-1.5 font-mono text-xs"
                      />
                    </div>
                  </label>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <label className="block text-[11px] font-bold text-slate-600">
                    Tracking Event (non-PII)
                    <input
                      type="text"
                      disabled={readOnly}
                      value={ctaValue.bottomCta.trackingEvent}
                      onChange={(e) =>
                        setCtaValue({
                          ...ctaValue,
                          bottomCta: { ...ctaValue.bottomCta, trackingEvent: e.target.value },
                        })
                      }
                      className="mt-1 w-full rounded-lg border border-slate-200 px-2.5 py-1.5 font-mono text-xs"
                    />
                  </label>
                  <label className="block text-[11px] font-bold text-slate-600">
                    Campaign Key
                    <input
                      type="text"
                      disabled={readOnly}
                      value={ctaValue.bottomCta.campaignKey}
                      onChange={(e) =>
                        setCtaValue({
                          ...ctaValue,
                          bottomCta: { ...ctaValue.bottomCta, campaignKey: e.target.value },
                        })
                      }
                      className="mt-1 w-full rounded-lg border border-slate-200 px-2.5 py-1.5 font-mono text-xs"
                    />
                  </label>
                </div>
              </div>

              {/* Hub CTA */}
              <div className="space-y-3 rounded-xl border border-slate-200 p-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-700">
                    2. Khối CTA Học viên / Mở rộng Code SHD
                  </h3>
                  <label className="inline-flex items-center gap-1.5 text-xs font-bold">
                    <input
                      type="checkbox"
                      disabled={readOnly}
                      checked={ctaValue.hubCta.enabled}
                      onChange={(e) =>
                        setCtaValue({
                          ...ctaValue,
                          hubCta: { ...ctaValue.hubCta, enabled: e.target.checked },
                        })
                      }
                      className="h-3.5 w-3.5 accent-[#da2527]"
                    />
                    <span>Hiển thị</span>
                  </label>
                </div>
                <input
                  type="text"
                  disabled={readOnly}
                  value={ctaValue.hubCta.title}
                  onChange={(e) =>
                    setCtaValue({
                      ...ctaValue,
                      hubCta: { ...ctaValue.hubCta, title: e.target.value },
                    })
                  }
                  className="w-full rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-bold"
                />
                <textarea
                  rows={2}
                  disabled={readOnly}
                  value={ctaValue.hubCta.description}
                  onChange={(e) =>
                    setCtaValue({
                      ...ctaValue,
                      hubCta: { ...ctaValue.hubCta, description: e.target.value },
                    })
                  }
                  className="w-full rounded-lg border border-slate-200 px-3 py-1.5 text-xs"
                />
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <label className="block text-xs font-bold text-slate-700">
                    Nút chính &amp; Link
                    <div className="mt-1 grid grid-cols-2 gap-1.5">
                      <input
                        type="text"
                        disabled={readOnly}
                        value={ctaValue.hubCta.primaryLabel}
                        onChange={(e) =>
                          setCtaValue({
                            ...ctaValue,
                            hubCta: { ...ctaValue.hubCta, primaryLabel: e.target.value },
                          })
                        }
                        className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs"
                      />
                      <input
                        type="text"
                        disabled={readOnly}
                        value={ctaValue.hubCta.primaryHref}
                        onChange={(e) =>
                          setCtaValue({
                            ...ctaValue,
                            hubCta: { ...ctaValue.hubCta, primaryHref: e.target.value },
                          })
                        }
                        className="rounded-lg border border-slate-200 px-2.5 py-1.5 font-mono text-xs"
                      />
                    </div>
                  </label>
                  <label className="block text-xs font-bold text-slate-700">
                    Nút phụ &amp; Link
                    <div className="mt-1 grid grid-cols-2 gap-1.5">
                      <input
                        type="text"
                        disabled={readOnly}
                        value={ctaValue.hubCta.secondaryLabel}
                        onChange={(e) =>
                          setCtaValue({
                            ...ctaValue,
                            hubCta: { ...ctaValue.hubCta, secondaryLabel: e.target.value },
                          })
                        }
                        className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs"
                      />
                      <input
                        type="text"
                        disabled={readOnly}
                        value={ctaValue.hubCta.secondaryHref}
                        onChange={(e) =>
                          setCtaValue({
                            ...ctaValue,
                            hubCta: { ...ctaValue.hubCta, secondaryHref: e.target.value },
                          })
                        }
                        className="rounded-lg border border-slate-200 px-2.5 py-1.5 font-mono text-xs"
                      />
                    </div>
                  </label>
                </div>
              </div>
            </div>
          )}

          {/* Tab 5: Navigation & Footer */}
          {activeTab === 'navigation_footer_config' && (
            <div className="space-y-5">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <div>
                  <h2 className="text-base font-extrabold text-slate-900">
                    M11.05 · Menu Đầu trang &amp; Footer Hệ sinh thái 4 miền
                  </h2>
                  <p className="text-[11px] text-slate-500">
                    Menu đầu trang, thông tin liên hệ và liên kết hệ sinh thái SHD
                  </p>
                </div>
                <label className="inline-flex cursor-pointer items-center gap-2 rounded-full border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-bold">
                  <input
                    type="checkbox"
                    disabled={readOnly}
                    checked={navActive}
                    onChange={(e) => setNavActive(e.target.checked)}
                    className="h-4 w-4 accent-[#da2527]"
                  />
                  <span>{navActive ? 'Đang BẬT' : 'Đang TẮT'}</span>
                </label>
              </div>

              <div className="space-y-2">
                <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-700">
                  Menu Điều hướng Top Header (Ẩn/Hiện &amp; Thứ tự)
                </h3>
                {[...navValue.navItems]
                  .sort((a, b) => a.order - b.order)
                  .map((item, idx, arr) => (
                    <div
                      key={item.id}
                      className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-slate-50/70 p-2.5"
                    >
                      <input
                        type="checkbox"
                        disabled={readOnly}
                        checked={item.isVisible}
                        onChange={(e) =>
                          setNavValue({
                            ...navValue,
                            navItems: navValue.navItems.map((entry) =>
                              entry.id === item.id
                                ? { ...entry, isVisible: e.target.checked }
                                : entry,
                            ),
                          })
                        }
                        className="h-4 w-4 accent-[#da2527]"
                      />
                      <input
                        type="text"
                        disabled={readOnly}
                        value={item.label}
                        onChange={(e) =>
                          setNavValue({
                            ...navValue,
                            navItems: navValue.navItems.map((entry) =>
                              entry.id === item.id ? { ...entry, label: e.target.value } : entry,
                            ),
                          })
                        }
                        className="min-w-[160px] flex-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-bold"
                      />
                      <input
                        type="text"
                        disabled={readOnly}
                        value={item.href}
                        onChange={(e) =>
                          setNavValue({
                            ...navValue,
                            navItems: navValue.navItems.map((entry) =>
                              entry.id === item.id ? { ...entry, href: e.target.value } : entry,
                            ),
                          })
                        }
                        className="w-36 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs"
                      />
                      {!readOnly && (
                        <div className="flex gap-1">
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() => moveNavItem(idx, -1)}
                            className="rounded border border-slate-200 bg-white p-1 text-slate-600 disabled:opacity-40"
                          >
                            <ArrowUp className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={idx === arr.length - 1}
                            onClick={() => moveNavItem(idx, 1)}
                            className="rounded border border-slate-200 bg-white p-1 text-slate-600 disabled:opacity-40"
                          >
                            <ArrowDown className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <label className="block text-xs font-bold text-slate-700">
                  Hotline
                  <input
                    type="text"
                    disabled={readOnly}
                    value={navValue.hotline}
                    onChange={(e) => setNavValue({ ...navValue, hotline: e.target.value })}
                    placeholder="1900 xxxx"
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
                  />
                </label>
                <label className="block text-xs font-bold text-slate-700">
                  Email liên hệ
                  <input
                    type="text"
                    disabled={readOnly}
                    value={navValue.contactEmail}
                    onChange={(e) => setNavValue({ ...navValue, contactEmail: e.target.value })}
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-xs"
                  />
                </label>
                <label className="block text-xs font-bold text-slate-700">
                  Địa chỉ cơ sở
                  <input
                    type="text"
                    disabled={readOnly}
                    value={navValue.address}
                    onChange={(e) => setNavValue({ ...navValue, address: e.target.value })}
                    placeholder="Bình Thạnh, TP.HCM"
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
                  />
                </label>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="block text-xs font-bold text-slate-700">
                  Mô tả thương hiệu Footer
                  <input
                    type="text"
                    disabled={readOnly}
                    value={navValue.footerTagline}
                    onChange={(e) => setNavValue({ ...navValue, footerTagline: e.target.value })}
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
                  />
                </label>
                <label className="block text-xs font-bold text-slate-700">
                  Bản quyền Footer
                  <input
                    type="text"
                    disabled={readOnly}
                    value={navValue.copyrightText}
                    onChange={(e) => setNavValue({ ...navValue, copyrightText: e.target.value })}
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
                  />
                </label>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="block text-xs font-bold text-slate-700">
                  Link Chính sách bảo mật
                  <input
                    type="text"
                    disabled={readOnly}
                    value={navValue.privacyHref}
                    onChange={(e) => setNavValue({ ...navValue, privacyHref: e.target.value })}
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-xs"
                  />
                </label>
                <label className="block text-xs font-bold text-slate-700">
                  Link Điều khoản sử dụng
                  <input
                    type="text"
                    disabled={readOnly}
                    value={navValue.termsHref}
                    onChange={(e) => setNavValue({ ...navValue, termsHref: e.target.value })}
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-xs"
                  />
                </label>
              </div>

              <div className="space-y-2">
                <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-700">
                  Liên kết Hệ sinh thái 4 miền (Proposal §5.1)
                </h3>
                {navValue.ecosystemLinks.map((link) => (
                  <div key={link.id} className="grid grid-cols-1 gap-2 sm:grid-cols-12 items-center">
                    <label className="sm:col-span-1 flex justify-center">
                      <input
                        type="checkbox"
                        disabled={readOnly}
                        checked={link.isVisible}
                        onChange={(e) =>
                          setNavValue({
                            ...navValue,
                            ecosystemLinks: navValue.ecosystemLinks.map((entry) =>
                              entry.id === link.id
                                ? { ...entry, isVisible: e.target.checked }
                                : entry,
                            ),
                          })
                        }
                        className="h-4 w-4 accent-[#da2527]"
                      />
                    </label>
                    <input
                      type="text"
                      disabled={readOnly}
                      value={link.label}
                      onChange={(e) =>
                        setNavValue({
                          ...navValue,
                          ecosystemLinks: navValue.ecosystemLinks.map((entry) =>
                            entry.id === link.id ? { ...entry, label: e.target.value } : entry,
                          ),
                        })
                      }
                      className="sm:col-span-5 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs"
                    />
                    <input
                      type="text"
                      disabled={readOnly}
                      value={link.href}
                      onChange={(e) =>
                        setNavValue({
                          ...navValue,
                          ecosystemLinks: navValue.ecosystemLinks.map((entry) =>
                            entry.id === link.id ? { ...entry, href: e.target.value } : entry,
                          ),
                        })
                      }
                      className="sm:col-span-6 rounded-lg border border-slate-200 px-2.5 py-1.5 font-mono text-xs"
                    />
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Save Footer */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
            <span className="text-[11px] text-slate-400">
              Cập nhật cuối: {new Date(currentMeta.updatedAt).toLocaleString('vi-VN')} bởi{' '}
              {currentMeta.updatedBy ?? 'hệ thống mặc định'}
            </span>
            {!readOnly && (
              <button
                type="button"
                disabled={savingKey === activeTab}
                onClick={handleSaveCurrentTab}
                className="inline-flex items-center gap-2 rounded-xl bg-[#da2527] px-5 py-2.5 text-xs font-extrabold text-white shadow-xs transition-colors hover:bg-[#b81e20] disabled:opacity-50"
              >
                <Save className="h-4 w-4" />
                <span>
                  {savingKey === activeTab ? 'Đang lưu cấu hình...' : `Lưu cấu hình [${activeTabLabel}]`}
                </span>
              </button>
            )}
          </div>
        </section>

        <div className="xl:col-span-5">
          <SettingsPreviewPane
            activeTab={activeTab}
            heroActive={heroActive}
            heroValue={heroValue}
            topActive={topActive}
            topValue={topValue}
            topSchedule={topSchedule}
            floatActive={floatActive}
            floatValue={floatValue}
            ctaActive={ctaActive}
            ctaValue={ctaValue}
            navActive={navActive}
            navValue={navValue}
          />
        </div>
      </div>

      <ConfirmModal
        open={confirmResetOpen}
        title="Khôi phục cấu hình mặc định của tab?"
        description={`Thao tác này điền lại cấu hình chuẩn phi thương mại mặc định vào trình chỉnh sửa cho [${activeTabLabel}]. Bạn vẫn cần bấm Lưu để cập nhật hệ thống.`}
        confirmLabel="Điền lại mặc định"
        cancelLabel="Giữ nguyên"
        onConfirm={applyResetToActiveTab}
        onCancel={() => setConfirmResetOpen(false)}
      />

      <AuditHistoryDrawer
        open={auditOpen}
        title="Nhật ký cập nhật Website CMS"
        subtitle="Mọi thao tác lưu cấu hình giao diện đều được ghi nhận vĩnh viễn trong nhật ký kiểm soát hệ thống."
        items={auditDrawerItems}
        onClose={() => setAuditOpen(false)}
      />
    </div>
  );
}
