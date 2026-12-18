'use client';

import type { ActiveGiftPass, GiftCodeRedemptionItem } from '@shd/contracts';
import { CheckCircle2, Clock3, Gift, LoaderCircle } from 'lucide-react';
import { useState } from 'react';

function formatDateVi(value: string): string {
  const dt = new Date(value);
  if (Number.isNaN(dt.getTime())) return '—';
  return dt.toLocaleDateString('vi-VN', {
    timeZone: 'Asia/Ho_Chi_Minh',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
}

const STATUS_BADGE_MAP: Record<
  GiftCodeRedemptionItem['status'],
  { label: string; className: string }
> = {
  active: { label: 'Đang hiệu lực', className: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  expired: { label: 'Hết hạn', className: 'bg-slate-100 text-slate-600 border-slate-200' },
  revoked: { label: 'Đã thu hồi', className: 'bg-rose-50 text-rose-700 border-rose-200' },
};

export function GiftCodeCard({
  redemptions = [],
  activeGiftPass = null,
  onRedeemed,
}: {
  redemptions?: GiftCodeRedemptionItem[];
  activeGiftPass?: ActiveGiftPass | null;
  onRedeemed?: () => void | Promise<void>;
}) {
  const [code, setCode] = useState('');
  const [state, setState] = useState<'idle' | 'loading' | 'valid' | 'expired' | 'invalid'>('idle');
  const [feedbackMessage, setFeedbackMessage] = useState<string | null>(null);

  async function redeem() {
    setState('loading');
    setFeedbackMessage(null);
    const response = await fetch('/api/v1/account/gift-code', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ code }),
    });
    const payload = (await response.json().catch(() => ({}))) as {
      code?: string;
      daysGranted?: number;
      detail?: string;
    };
    if (response.ok) {
      setState('valid');
      setCode('');
      setFeedbackMessage(
        `Gift Code hợp lệ (+${payload.daysGranted ?? 7} ngày mở rộng). Quyền lợi đã được ghi nhận trên máy chủ.`,
      );
      await onRedeemed?.();
      return;
    }
    setState(payload.code === 'GIFT_CODE_EXPIRED' ? 'expired' : 'invalid');
    setFeedbackMessage(payload.detail ?? null);
  }

  return (
    <section className="rounded-2xl border border-amber-200 bg-amber-50/40 p-5 shadow-sm sm:p-6">
      <div className="flex items-start gap-3">
        <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-800">
          <Gift size={20} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[11px] font-bold uppercase tracking-wider text-amber-800">
            Quyền lợi học viên
          </p>
          <h2 className="mt-1 text-lg font-extrabold text-slate-900">
            Kích hoạt Gift Code SHD
          </h2>
          <p className="mt-1 text-xs leading-relaxed text-slate-600">
            Nền tảng tự học miễn phí 100% cho cộng đồng. Nhập mã từ cố vấn hoặc sự kiện SHD Education để ghi nhận quyền mở rộng theo chương trình học.
          </p>

          {activeGiftPass && (
            <div className="mt-3 flex flex-wrap items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
              <CheckCircle2 size={15} className="shrink-0 text-emerald-600" />
              <span className="font-bold">{activeGiftPass.giftCode}</span>
              <span>
                còn <strong>{activeGiftPass.daysRemaining} ngày</strong> (hết hạn{' '}
                {formatDateVi(activeGiftPass.expiresAt)})
              </span>
            </div>
          )}

          <div className="mt-4 flex flex-col gap-2 sm:flex-row">
            <input
              value={code}
              onChange={(event) => setCode(event.target.value.toUpperCase())}
              placeholder="SHD-XXXX-XXXX"
              aria-label="Gift Code"
              className="min-h-10 min-w-0 flex-1 rounded-xl border border-amber-300 bg-white px-3 text-sm font-semibold text-slate-900 outline-none focus:border-[#da2527]"
            />
            <button
              className="inline-flex min-h-10 shrink-0 items-center justify-center gap-2 rounded-xl bg-[#da2527] px-4 text-xs font-bold text-white transition hover:bg-[#b81e20] disabled:cursor-not-allowed disabled:opacity-60"
              type="button"
              disabled={!code.trim() || state === 'loading'}
              onClick={() => void redeem()}
            >
              {state === 'loading' ? <LoaderCircle className="animate-spin" size={15} /> : 'Kích hoạt'}
            </button>
          </div>

          {state === 'valid' && (
            <small className="mt-2 block text-xs font-medium text-emerald-700">
              {feedbackMessage ?? 'Gift Code hợp lệ. Quyền lợi đã được ghi nhận.'}
            </small>
          )}
          {state === 'expired' && (
            <small className="mt-2 block text-xs font-medium text-amber-800">
              {feedbackMessage ?? 'Mã đã hết hạn. Vui lòng kiểm tra lại chương trình.'}
            </small>
          )}
          {state === 'invalid' && (
            <small className="mt-2 block text-xs font-medium text-rose-700">
              {feedbackMessage ?? 'Gift Code không hợp lệ hoặc đã hết lượt sử dụng.'}
            </small>
          )}

          <div className="mt-5 border-t border-amber-200/70 pt-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                Lịch sử mã đã kích hoạt ({redemptions.length})
              </h3>
              <Clock3 size={14} className="text-slate-400" />
            </div>

            {redemptions.length === 0 ? (
              <p className="mt-2 text-xs text-slate-500">
                Chưa có Gift Code nào được kích hoạt trên phiên hiện tại.
              </p>
            ) : (
              <ul className="mt-2.5 space-y-2">
                {redemptions.map((item) => {
                  const badge = STATUS_BADGE_MAP[item.status] ?? STATUS_BADGE_MAP.expired;
                  return (
                    <li
                      key={item.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200/80 bg-white px-3 py-2 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-extrabold text-slate-900">{item.giftCode}</span>
                          <span className="font-semibold text-[#da2527]">+{item.daysGranted} ngày</span>
                        </div>
                        <p className="mt-0.5 truncate text-[11px] text-slate-500">
                          {item.description || 'Mã ưu đãi học viên SHD'} · Kích hoạt{' '}
                          {formatDateVi(item.redeemedAt)} · HSD {formatDateVi(item.expiresAt)}
                        </p>
                      </div>
                      <span
                        className={`shrink-0 rounded-full border px-2 py-0.5 text-[11px] font-bold ${badge.className}`}
                      >
                        {badge.label}
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
