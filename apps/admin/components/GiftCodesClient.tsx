'use client';

import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  Gift,
  Loader2,
  Plus,
  Power,
  RefreshCw,
} from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { isGiftCodeUsable, type GiftCodeRecord } from '../lib/gift-codes';
import { hasPermission } from '../lib/permissions';
import type { AnyAdminRole } from '../lib/roles';
import { MetricStrip, StatusBadge } from './ui';

export function GiftCodesClient({
  initialItems,
  userRole,
}: {
  initialItems: GiftCodeRecord[];
  userRole: AnyAdminRole;
}) {
  const router = useRouter();
  const [items, setItems] = useState<GiftCodeRecord[]>(initialItems);
  const [code, setCode] = useState('');
  const [description, setDescription] = useState('');
  const [daysGranted, setDaysGranted] = useState(7);
  const [maxUses, setMaxUses] = useState(100);
  const [expiresDate, setExpiresDate] = useState('');
  const [creating, setCreating] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [busyCode, setBusyCode] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const canManage = hasPermission(userRole, 'gift_codes:write');

  async function handleRefresh() {
    setRefreshing(true);
    setErrorMsg(null);
    try {
      const res = await fetch('/api/v1/gift-codes', { cache: 'no-store' });
      const data = (await res.json()) as { items?: GiftCodeRecord[]; detail?: string };
      if (!res.ok || !Array.isArray(data.items)) {
        setErrorMsg(data.detail ?? 'Không thể làm mới danh sách Gift Code.');
        return;
      }
      setItems(data.items);
      router.refresh();
    } catch {
      setErrorMsg('Lỗi mạng khi làm mới danh sách Gift Code.');
    } finally {
      setRefreshing(false);
    }
  }

  async function handleCreate(e: FormEvent) {
    e.preventDefault();
    if (!canManage) return;

    setCreating(true);
    setNotice(null);
    setErrorMsg(null);
    try {
      const expiresAt = expiresDate ? new Date(`${expiresDate}T23:59:59.000Z`).toISOString() : null;
      const res = await fetch('/api/v1/gift-codes', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          code: code.trim().toUpperCase(),
          description: description.trim(),
          daysGranted: Number(daysGranted),
          maxUses: Number(maxUses),
          expiresAt,
          isActive: true,
        }),
      });
      const data = (await res.json()) as { item?: GiftCodeRecord; detail?: string };
      if (!res.ok || !data.item) {
        setErrorMsg(data.detail ?? 'Không thể tạo mã quà tặng.');
        return;
      }
      setItems((prev) => [data.item!, ...prev]);
      setCode('');
      setDescription('');
      setExpiresDate('');
      setNotice(`Đã tạo Gift Code [${data.item.code}] trên hệ thống.`);
    } catch {
      setErrorMsg('Lỗi kết nối khi tạo Gift Code.');
    } finally {
      setCreating(false);
    }
  }

  async function toggleActive(item: GiftCodeRecord) {
    if (!canManage) return;

    setBusyCode(item.code);
    setNotice(null);
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/v1/gift-codes/${encodeURIComponent(item.code)}`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ isActive: !item.isActive }),
      });
      const data = (await res.json()) as { item?: GiftCodeRecord; detail?: string };
      if (!res.ok || !data.item) {
        setErrorMsg(data.detail ?? 'Không thể cập nhật trạng thái mã.');
        return;
      }
      setItems((prev) => prev.map((it) => (it.code === item.code ? data.item! : it)));
      setNotice(
        `Đã ${data.item.isActive ? 'kích hoạt' : 'tạm tắt'} mã [${data.item.code}].`,
      );
    } catch {
      setErrorMsg('Lỗi mạng khi cập nhật mã quà tặng.');
    } finally {
      setBusyCode(null);
    }
  }

  async function handleCopy(giftCode: string) {
    try {
      await navigator.clipboard.writeText(giftCode);
      setCopiedCode(giftCode);
      setTimeout(() => setCopiedCode(null), 2000);
    } catch {
      // Clipboard unsupported
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#E5E7EB] pb-5">
        <div>
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-2xl font-semibold tracking-tight text-[#111827]">
              Mã quà tặng (Gift Codes)
            </h1>
            <span className="rounded-md border border-[#E5E7EB] bg-[#FAFAFA] px-2.5 py-0.5 text-xs font-medium text-[#6B7280] tabular-nums">
              {items.length} mã
            </span>
          </div>
          <p className="mt-1 text-sm text-[#6B7280]">
            Đồng bộ thời gian thực với tính năng Kích hoạt Code trên Website Tự Học.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={refreshing}
            onClick={() => void handleRefresh()}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#E5E7EB] bg-white px-3.5 text-sm font-medium text-[#374151] hover:bg-[#FAFAFA] hover:text-[#111827] disabled:opacity-50 whitespace-nowrap"
          >
            <RefreshCw className={`h-4 w-4 text-[#6B7280] ${refreshing ? 'animate-spin' : ''}`} aria-hidden="true" />
            <span>Làm mới danh sách</span>
          </button>
        </div>
      </div>

      <MetricStrip
        colsClass="grid-cols-1 sm:grid-cols-3"
        items={[
          { label: 'Tổng số mã đã phát hành', value: items.length },
          {
            label: 'Đang hoạt động',
            value: items.filter((item) => isGiftCodeUsable(item)).length,
            tone: 'success',
          },
          {
            label: 'Tổng lượt đã sử dụng',
            value: items.reduce((sum, item) => sum + item.usedCount, 0),
          },
        ]}
      />

      {/* Q14: Minh bạch phạm vi R1 vs R2 cho M10 Gift Codes */}
      <div className="rounded-lg border border-[#E5E7EB] bg-[#FAFAFA] px-4 py-3 text-xs leading-relaxed text-[#374151]">
        <p className="font-semibold text-[#111827]">
          Phạm vi hiện tại — Quản lý mã &amp; giới hạn lượt dùng (Demo R1 · M10.01)
        </p>
        <p className="mt-0.5 text-[#6B7280]">
          Màn hình hiện hỗ trợ phát hành mã, đặt số ngày quyền lợi, hạn sử dụng và kiểm soát tổng lượt dùng. Sổ cái lịch sử đổi mã chi tiết (<code className="font-mono">redemptions</code>) và quản lý quyền lợi học viên bền vững (<code className="font-mono">entitlements</code>) sẽ được hoàn thiện ở giai đoạn R2 (<code className="font-mono">M10.02</code>–<code className="font-mono">M10.03</code>).
        </p>
      </div>

      {notice && (
        <div className="flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50/60 px-4 py-3 text-xs font-medium text-emerald-800">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}
      {errorMsg && (
        <div className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50/60 px-4 py-3 text-xs font-medium text-rose-800">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Create form */}
      {canManage ? (
        <form
          onSubmit={handleCreate}
          className="space-y-4 rounded-lg border border-[#E5E7EB] bg-white p-5"
        >
          <div className="flex items-center gap-2 text-sm font-semibold text-[#111827]">
            <Gift className="h-4 w-4 text-[#6B7280]" aria-hidden="true" />
            <span>Tạo mã Gift Code mới</span>
          </div>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
            <div className="md:col-span-3">
              <label className="mb-1 block text-xs font-medium text-[#374151]">
                Mã Code (tự viết HOA)
              </label>
              <input
                required
                value={code}
                onChange={(e) => setCode(e.target.value.toUpperCase())}
                placeholder="SHD-OPEN-2026"
                className="h-9 w-full rounded-lg border border-[#E5E7EB] bg-white px-3 font-mono text-xs font-semibold uppercase text-[#111827] outline-none focus:border-[#da2527]"
              />
            </div>

            <div className="md:col-span-4">
              <label className="mb-1 block text-xs font-medium text-[#374151]">Mô tả sự kiện</label>
              <input
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Ưu đãi sự kiện tư vấn du học Đức..."
                className="h-9 w-full rounded-lg border border-[#E5E7EB] bg-white px-3 text-xs text-[#111827] outline-none focus:border-[#da2527]"
              />
            </div>

            <div className="md:col-span-2">
              <label className="mb-1 block text-xs font-medium text-[#374151]">Số ngày Pro</label>
              <input
                type="number"
                min={1}
                max={3650}
                required
                value={daysGranted}
                onChange={(e) => setDaysGranted(Number(e.target.value) || 7)}
                className="h-9 w-full rounded-lg border border-[#E5E7EB] bg-white px-3 text-xs font-semibold text-[#111827] tabular-nums outline-none focus:border-[#da2527]"
              />
            </div>

            <div className="md:col-span-1">
              <label className="mb-1 block text-xs font-medium text-[#374151]">Giới hạn</label>
              <input
                type="number"
                min={1}
                max={100000}
                required
                value={maxUses}
                onChange={(e) => setMaxUses(Number(e.target.value) || 100)}
                className="h-9 w-full rounded-lg border border-[#E5E7EB] bg-white px-3 text-xs font-semibold text-[#111827] tabular-nums outline-none focus:border-[#da2527]"
              />
            </div>

            <div className="md:col-span-2">
              <label className="mb-1 block text-xs font-medium text-[#374151]">Ngày hết hạn</label>
              <input
                type="date"
                value={expiresDate}
                onChange={(e) => setExpiresDate(e.target.value)}
                className="h-9 w-full rounded-lg border border-[#E5E7EB] bg-white px-2.5 text-xs text-[#111827] tabular-nums outline-none focus:border-[#da2527]"
              />
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={creating || !code.trim()}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#da2527] px-4 text-sm font-semibold text-white hover:bg-[#b91c1c] disabled:opacity-50"
            >
              {creating ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" aria-hidden="true" />}
              <span>Phát hành Gift Code</span>
            </button>
          </div>
        </form>
      ) : (
        <div className="rounded-lg border border-[#E5E7EB] bg-[#FAFAFA] px-4 py-3 text-xs font-medium text-[#374151]">
          Chế độ Tư vấn viên: Bạn có thể tra cứu và sao chép các mã Gift Code còn hiệu lực để gửi cho học viên (chỉ Quản trị viên mới được tạo hoặc khóa mã).
        </div>
      )}

      {/* Gift codes table */}
      <section className="overflow-hidden rounded-lg border border-[#E5E7EB] bg-white">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[820px] text-left text-sm">
            <thead>
              <tr className="border-b border-[#E5E7EB] bg-[#FAFAFA] text-[11px] font-semibold uppercase tracking-wider text-[#6B7280]">
                <th className="px-4 py-3">Mã Code</th>
                <th className="px-4 py-3">Mô tả chương trình</th>
                <th className="px-4 py-3">Quyền lợi</th>
                <th className="px-4 py-3">Lượt sử dụng</th>
                <th className="px-4 py-3">Hạn dùng</th>
                <th className="px-4 py-3">Trạng thái</th>
                {canManage && <th className="px-4 py-3 text-right">Thao tác</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5E7EB]">
              {items.map((item) => {
                const usable = isGiftCodeUsable(item);
                const expired = Boolean(
                  item.expiresAt && new Date(item.expiresAt).getTime() <= Date.now(),
                );
                const pct = Math.min(100, Math.round((item.usedCount / Math.max(1, item.maxUses)) * 100));

                return (
                  <tr key={item.code} className="hover:bg-[#FAFAFA]">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        <span className="rounded-md border border-[#E5E7EB] bg-[#FAFAFA] px-2.5 py-0.5 font-mono text-xs font-semibold text-[#111827]">
                          {item.code}
                        </span>
                        <button
                          type="button"
                          onClick={() => void handleCopy(item.code)}
                          className="rounded-md p-1 text-[#6B7280] hover:bg-[#FAFAFA] hover:text-[#111827]"
                          title="Sao chép mã"
                        >
                          {copiedCode === item.code ? (
                            <Check className="h-3.5 w-3.5 text-emerald-600" />
                          ) : (
                            <Copy className="h-3.5 w-3.5" />
                          )}
                        </button>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-xs text-[#374151]">
                      {item.description || '—'}
                    </td>
                    <td className="px-4 py-3 text-xs font-semibold text-[#111827] tabular-nums">
                      {item.daysGranted} ngày Pro
                    </td>
                    <td className="px-4 py-3">
                      <div className="w-36 space-y-1">
                        <div className="flex justify-between text-[11px] font-medium text-[#374151] tabular-nums">
                          <span>
                            {item.usedCount} / {item.maxUses}
                          </span>
                          <span>{pct}%</span>
                        </div>
                        <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                          <div
                            className={`h-full ${pct >= 90 ? 'bg-[#da2527]' : 'bg-emerald-600'}`}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-xs text-[#6B7280] tabular-nums">
                      {item.expiresAt
                        ? new Date(item.expiresAt).toLocaleDateString('vi-VN')
                        : 'Không thời hạn'}
                    </td>
                    <td className="px-4 py-3">
                      {usable ? (
                        <StatusBadge label="Đang hoạt động" tone="success" />
                      ) : !item.isActive ? (
                        <StatusBadge label="Đã tắt" tone="neutral" />
                      ) : expired ? (
                        <StatusBadge label="Hết hạn" tone="danger" />
                      ) : (
                        <StatusBadge label="Hết lượt" tone="warning" />
                      )}
                    </td>
                    {canManage && (
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          disabled={busyCode === item.code}
                          onClick={() => void toggleActive(item)}
                          className="inline-flex h-8 items-center gap-1 rounded-lg border border-[#E5E7EB] bg-white px-2.5 text-xs font-medium text-[#374151] hover:bg-[#FAFAFA] hover:text-[#111827] whitespace-nowrap"
                        >
                          <Power className="h-3.5 w-3.5 text-[#6B7280]" aria-hidden="true" />
                          <span>{item.isActive ? 'Tạm tắt' : 'Bật lại'}</span>
                        </button>
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
