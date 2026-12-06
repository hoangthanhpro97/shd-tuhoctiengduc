'use client';

import type { FloatingSupportCard } from '@shd/contracts';
import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react';

export function FloatingCardsEditor({
  cards,
  readOnly,
  onChange,
}: {
  cards: FloatingSupportCard[];
  readOnly: boolean;
  onChange: (next: FloatingSupportCard[]) => void;
}) {
  function moveCard(index: number, delta: -1 | 1) {
    const target = index + delta;
    if (target < 0 || target >= cards.length) return;
    const copy = [...cards];
    const [item] = copy.splice(index, 1);
    if (!item) return;
    copy.splice(target, 0, item);
    onChange(copy);
  }

  function updateCard(index: number, patch: Partial<FloatingSupportCard>) {
    onChange(cards.map((card, i) => (i === index ? { ...card, ...patch } : card)));
  }

  function addCard() {
    if (cards.length >= 6) return;
    onChange([
      ...cards,
      {
        id: `card-${Date.now().toString(36)}`,
        titleLine1: 'Luyện Đề Nhanh',
        titleLine2: 'Chuẩn Goethe · ÖSD',
        badgeEmoji: '📚',
        gradientFrom: '#1f7cf3',
        gradientTo: '#0c56c7',
        href: '/de-thi',
        openInNewTab: false,
        isActive: true,
      },
    ]);
  }

  function removeCard(index: number) {
    if (cards.length <= 1) return;
    onChange(cards.filter((_, i) => i !== index));
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-700">
            Danh sách thẻ nổi theo thứ tự hiển thị ({cards.length}/6)
          </h3>
          <p className="text-[11px] text-slate-500">
            Chỉ chấp nhận đường dẫn nội bộ (`/`) hoặc `https://`; không dùng anchor neo trôi (`#...`).
          </p>
        </div>
        {!readOnly && cards.length < 6 && (
          <button
            type="button"
            onClick={addCard}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Thêm thẻ</span>
          </button>
        )}
      </div>

      {cards.map((card, index) => (
        <div
          key={card.id}
          className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-2.5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="inline-flex h-6 w-6 items-center justify-center rounded-md bg-white text-xs font-black text-slate-700 ring-1 ring-slate-200">
                #{index + 1}
              </span>
              <label className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-700">
                <input
                  type="checkbox"
                  checked={card.isActive}
                  disabled={readOnly}
                  onChange={(e) => updateCard(index, { isActive: e.target.checked })}
                  className="h-3.5 w-3.5 accent-[#da2527]"
                />
                <span>Hiển thị thẻ</span>
              </label>
              <label className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600">
                <input
                  type="checkbox"
                  checked={card.openInNewTab}
                  disabled={readOnly}
                  onChange={(e) => updateCard(index, { openInNewTab: e.target.checked })}
                  className="h-3.5 w-3.5 accent-[#da2527]"
                />
                <span>Mở tab mới</span>
              </label>
            </div>

            {!readOnly && (
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  disabled={index === 0}
                  onClick={() => moveCard(index, -1)}
                  title="Đưa lên trên"
                  className="rounded-md border border-slate-200 bg-white p-1.5 text-slate-600 hover:bg-slate-100 disabled:opacity-40"
                >
                  <ArrowUp className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  disabled={index === cards.length - 1}
                  onClick={() => moveCard(index, 1)}
                  title="Đưa xuống dưới"
                  className="rounded-md border border-slate-200 bg-white p-1.5 text-slate-600 hover:bg-slate-100 disabled:opacity-40"
                >
                  <ArrowDown className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  disabled={cards.length <= 1}
                  onClick={() => removeCard(index)}
                  title="Xóa thẻ"
                  className="rounded-md border border-rose-200 bg-white p-1.5 text-rose-600 hover:bg-rose-50 disabled:opacity-40"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-12">
            <div className="sm:col-span-2">
              <label className="block text-[11px] font-semibold text-slate-600">
                Icon
                <input
                  type="text"
                  disabled={readOnly}
                  value={card.badgeEmoji}
                  onChange={(e) => updateCard(index, { badgeEmoji: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-center text-xs"
                />
              </label>
            </div>
            <div className="sm:col-span-5">
              <label className="block text-[11px] font-semibold text-slate-600">
                Dòng 1 (Đậm)
                <input
                  type="text"
                  disabled={readOnly}
                  value={card.titleLine1}
                  onChange={(e) => updateCard(index, { titleLine1: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
                />
              </label>
            </div>
            <div className="sm:col-span-5">
              <label className="block text-[11px] font-semibold text-slate-600">
                Dòng 2 (Phụ)
                <input
                  type="text"
                  disabled={readOnly}
                  value={card.titleLine2}
                  onChange={(e) => updateCard(index, { titleLine2: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
                />
              </label>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-12">
            <div className="sm:col-span-6">
              <label className="block text-[11px] font-semibold text-slate-600">
                Đích liên kết (`/` hoặc `https://`)
                <input
                  type="text"
                  disabled={readOnly}
                  value={card.href}
                  onChange={(e) => updateCard(index, { href: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs"
                />
              </label>
            </div>
            <div className="sm:col-span-3">
              <label className="block text-[11px] font-semibold text-slate-600">
                Màu gradient đầu
                <input
                  type="text"
                  disabled={readOnly}
                  value={card.gradientFrom}
                  onChange={(e) => updateCard(index, { gradientFrom: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2 py-1.5 font-mono text-xs"
                />
              </label>
            </div>
            <div className="sm:col-span-3">
              <label className="block text-[11px] font-semibold text-slate-600">
                Màu gradient cuối
                <input
                  type="text"
                  disabled={readOnly}
                  value={card.gradientTo}
                  onChange={(e) => updateCard(index, { gradientTo: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2 py-1.5 font-mono text-xs"
                />
              </label>
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}
