'use client';

import { CheckCircle2, Save, SlidersHorizontal } from 'lucide-react';
import { useState } from 'react';
import type {
  AdminSiteSettingsPayload,
  FloatingSupportValue,
  TopAnnouncementValue,
} from '../lib/server/settings-service';

export function SettingsClient({
  initialSettings,
}: {
  initialSettings: AdminSiteSettingsPayload;
}) {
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

  const [savingKey, setSavingKey] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function saveSetting(
    key: 'top_announcement_bar' | 'floating_support_bar',
    isActive: boolean,
    value: TopAnnouncementValue | FloatingSupportValue,
  ) {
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
        setError(payload.detail ?? 'Không thể lưu cấu hình.');
        return;
      }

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

      setNotice(
        `Đã lưu [${key}] lên Neon DB (${new Date().toLocaleTimeString('vi-VN')}). Web Tự Học sẽ cập nhật ngay khi tải lại.`,
      );
    } catch {
      setError('Lỗi mạng khi lưu cấu hình.');
    } finally {
      setSavingKey(null);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs font-bold uppercase tracking-wider text-[#da2527]">
          Quản trị Giao diện &amp; Banner Động
        </p>
        <h1 className="mt-1 text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">
          Cấu hình <code className="text-xl sm:text-2xl">site_settings</code> cho Web Tự Học
        </h1>
        <p className="mt-1 text-xs text-slate-500">
          Thay đổi tại đây được lưu vào bảng <code className="rounded bg-slate-100 px-1 py-0.5">site_settings</code> trên Neon PostgreSQL và đồng bộ qua API chỉ đọc <code className="rounded bg-slate-100 px-1 py-0.5">/api/v1/public/settings</code> của <code className="rounded bg-slate-100 px-1 py-0.5">apps/web</code>.
        </p>
      </div>

      {notice && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-bold text-emerald-800">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-bold text-[#da2527]">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Card 1: Top Announcement Bar */}
        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
          <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-4">
            <div className="flex items-center gap-2.5">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-rose-50 text-[#da2527]">
                <SlidersHorizontal className="h-4 w-4" />
              </span>
              <div>
                <h2 className="text-base font-extrabold text-slate-900">
                  Thanh thông báo đầu trang
                </h2>
                <p className="font-mono text-[11px] text-slate-400">top_announcement_bar</p>
              </div>
            </div>

            <label className="inline-flex cursor-pointer items-center gap-2 rounded-full border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-bold">
              <input
                type="checkbox"
                checked={topActive}
                onChange={(e) => setTopActive(e.target.checked)}
                className="h-4 w-4 accent-[#da2527]"
              />
              <span>{topActive ? 'Đang BẬT' : 'Đang TẮT'}</span>
            </label>
          </div>

          {/* Live mini preview */}
          <div className="mt-4">
            <p className="mb-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Xem trước trực tiếp
            </p>
            {topActive ? (
              <div
                className="rounded-xl border border-orange-200/70 px-4 py-2.5 text-xs font-medium"
                style={{
                  backgroundColor: topValue.backgroundColor,
                  color: topValue.textColor,
                }}
              >
                <span>{topValue.badgeEmoji} </span>
                <span>{topValue.text} </span>
                <span className="font-bold underline" style={{ color: topValue.accentColor }}>
                  {topValue.ctaLabel} →
                </span>
              </div>
            ) : (
              <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50 px-4 py-2.5 text-xs text-slate-400">
                Banner đang tắt — sẽ tự động ẩn trên Web Tự Học.
              </div>
            )}
          </div>

          <div className="mt-4 space-y-3.5 text-sm">
            <div>
              <label className="mb-1 block text-xs font-bold text-slate-700">
                Nội dung thông báo tuyển sinh
              </label>
              <textarea
                rows={3}
                value={topValue.text}
                onChange={(e) => setTopValue({ ...topValue, text: e.target.value })}
                className="w-full rounded-xl border border-slate-200 p-3 text-xs outline-none focus:border-[#da2527]"
              />
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">Nhãn nút CTA</label>
                <input
                  value={topValue.ctaLabel}
                  onChange={(e) => setTopValue({ ...topValue, ctaLabel: e.target.value })}
                  className="h-10 w-full rounded-xl border border-slate-200 px-3 text-xs outline-none focus:border-[#da2527]"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">Đường dẫn CTA</label>
                <input
                  value={topValue.ctaHref}
                  onChange={(e) => setTopValue({ ...topValue, ctaHref: e.target.value })}
                  className="h-10 w-full rounded-xl border border-slate-200 px-3 text-xs font-mono outline-none focus:border-[#da2527]"
                />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">Màu nền</label>
                <input
                  type="color"
                  value={topValue.backgroundColor}
                  onChange={(e) => setTopValue({ ...topValue, backgroundColor: e.target.value })}
                  className="h-9 w-full cursor-pointer rounded-lg border border-slate-200 p-1"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">Màu chữ</label>
                <input
                  type="color"
                  value={topValue.textColor}
                  onChange={(e) => setTopValue({ ...topValue, textColor: e.target.value })}
                  className="h-9 w-full cursor-pointer rounded-lg border border-slate-200 p-1"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">Màu nhấn CTA</label>
                <input
                  type="color"
                  value={topValue.accentColor}
                  onChange={(e) => setTopValue({ ...topValue, accentColor: e.target.value })}
                  className="h-9 w-full cursor-pointer rounded-lg border border-slate-200 p-1"
                />
              </div>
            </div>
          </div>

          <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-4">
            <span className="text-[11px] text-slate-400">
              Cập nhật: {new Date(topMeta.updatedAt).toLocaleString('vi-VN')}
              {topMeta.updatedBy ? ` · ${topMeta.updatedBy}` : ''}
            </span>
            <button
              type="button"
              disabled={savingKey === 'top_announcement_bar'}
              onClick={() => void saveSetting('top_announcement_bar', topActive, topValue)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#da2527] px-4 py-2 text-xs font-bold text-white hover:bg-[#b81e20] disabled:opacity-50"
            >
              <Save className="h-3.5 w-3.5" />
              <span>
                {savingKey === 'top_announcement_bar' ? 'Đang lưu...' : 'Lưu Top Announcement'}
              </span>
            </button>
          </div>
        </section>

        {/* Card 2: Floating Support Bar */}
        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
          <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-4">
            <div className="flex items-center gap-2.5">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-50 text-indigo-700">
                <SlidersHorizontal className="h-4 w-4" />
              </span>
              <div>
                <h2 className="text-base font-extrabold text-slate-900">
                  Dải nút nổi hỗ trợ bên phải
                </h2>
                <p className="font-mono text-[11px] text-slate-400">floating_support_bar</p>
              </div>
            </div>

            <label className="inline-flex cursor-pointer items-center gap-2 rounded-full border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-bold">
              <input
                type="checkbox"
                checked={floatActive}
                onChange={(e) => setFloatActive(e.target.checked)}
                className="h-4 w-4 accent-[#da2527]"
              />
              <span>{floatActive ? 'Đang BẬT' : 'Đang TẮT'}</span>
            </label>
          </div>

          <div className="mt-4 space-y-3.5 text-sm">
            <div className="flex flex-wrap gap-4 rounded-xl border border-slate-100 bg-slate-50 px-3.5 py-2.5 text-xs font-bold text-slate-700">
              <label className="inline-flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={floatValue.showModules}
                  onChange={(e) => setFloatValue({ ...floatValue, showModules: e.target.checked })}
                  className="accent-[#da2527]"
                />
                <span>Hiện 3 nút nổi</span>
              </label>
              <label className="inline-flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={floatValue.showMessenger}
                  onChange={(e) =>
                    setFloatValue({ ...floatValue, showMessenger: e.target.checked })
                  }
                  className="accent-[#da2527]"
                />
                <span>Hiện Messenger</span>
              </label>
              <label className="inline-flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={floatValue.showZalo}
                  onChange={(e) => setFloatValue({ ...floatValue, showZalo: e.target.checked })}
                  className="accent-[#da2527]"
                />
                <span>Hiện Zalo</span>
              </label>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">Nút xanh lá</label>
                <input
                  value={floatValue.primaryLabel}
                  onChange={(e) => setFloatValue({ ...floatValue, primaryLabel: e.target.value })}
                  className="h-10 w-full rounded-xl border border-slate-200 px-3 text-xs outline-none focus:border-[#da2527]"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">Link nút xanh</label>
                <input
                  value={floatValue.primaryHref}
                  onChange={(e) => setFloatValue({ ...floatValue, primaryHref: e.target.value })}
                  className="h-10 w-full rounded-xl border border-slate-200 px-3 font-mono text-xs outline-none focus:border-[#da2527]"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">Nút đỏ SHD</label>
                <input
                  value={floatValue.secondaryLabel}
                  onChange={(e) => setFloatValue({ ...floatValue, secondaryLabel: e.target.value })}
                  className="h-10 w-full rounded-xl border border-slate-200 px-3 text-xs outline-none focus:border-[#da2527]"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">Link nút đỏ</label>
                <input
                  value={floatValue.secondaryHref}
                  onChange={(e) => setFloatValue({ ...floatValue, secondaryHref: e.target.value })}
                  className="h-10 w-full rounded-xl border border-slate-200 px-3 font-mono text-xs outline-none focus:border-[#da2527]"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">Nút tím</label>
                <input
                  value={floatValue.tertiaryLabel}
                  onChange={(e) => setFloatValue({ ...floatValue, tertiaryLabel: e.target.value })}
                  className="h-10 w-full rounded-xl border border-slate-200 px-3 text-xs outline-none focus:border-[#da2527]"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">Link nút tím</label>
                <input
                  value={floatValue.tertiaryHref}
                  onChange={(e) => setFloatValue({ ...floatValue, tertiaryHref: e.target.value })}
                  className="h-10 w-full rounded-xl border border-slate-200 px-3 font-mono text-xs outline-none focus:border-[#da2527]"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">Link Messenger</label>
                <input
                  value={floatValue.messengerHref}
                  onChange={(e) => setFloatValue({ ...floatValue, messengerHref: e.target.value })}
                  className="h-10 w-full rounded-xl border border-slate-200 px-3 font-mono text-xs outline-none focus:border-[#da2527]"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">Link Zalo OA</label>
                <input
                  value={floatValue.zaloHref}
                  onChange={(e) => setFloatValue({ ...floatValue, zaloHref: e.target.value })}
                  className="h-10 w-full rounded-xl border border-slate-200 px-3 font-mono text-xs outline-none focus:border-[#da2527]"
                />
              </div>
            </div>
          </div>

          <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-4">
            <span className="text-[11px] text-slate-400">
              Cập nhật: {new Date(floatMeta.updatedAt).toLocaleString('vi-VN')}
              {floatMeta.updatedBy ? ` · ${floatMeta.updatedBy}` : ''}
            </span>
            <button
              type="button"
              disabled={savingKey === 'floating_support_bar'}
              onClick={() => void saveSetting('floating_support_bar', floatActive, floatValue)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#da2527] px-4 py-2 text-xs font-bold text-white hover:bg-[#b81e20] disabled:opacity-50"
            >
              <Save className="h-3.5 w-3.5" />
              <span>
                {savingKey === 'floating_support_bar' ? 'Đang lưu...' : 'Lưu Floating Bar'}
              </span>
            </button>
          </div>
        </section>
      </div>
    </div>
  );
}
