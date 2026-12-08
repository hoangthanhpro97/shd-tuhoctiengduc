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
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-[#da2527]">
            Quản trị Khuyến mãi &amp; Tài khoản Pro
          </p>
          <h1 className="mt-1 text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">
            Mã quà tặng (Gift Codes)
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Đồng bộ thời gian thực với tính năng Kích hoạt Code trên Website Tự Học.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <div className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-bold text-slate-700">
            Tổng số mã: <span className="text-[#da2527]">{items.length}</span>
          </div>
          <button
            type="button"
            disabled={refreshing}
            onClick={() => void handleRefresh()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            <span>Làm mới danh sách</span>
          </button>
        </div>
      </div>

      {/* Q14: Minh bạch phạm vi R1 vs R2 cho M10 Gift Codes */}
      <div className="rounded-2xl border border-sky-200 bg-sky-50/75 px-4 py-3 text-xs leading-relaxed text-sky-950">
        <p className="font-bold">
          Phạm vi hiện tại — Quản lý mã &amp; giới hạn lượt dùng (Demo R1 · M10.01)
        </p>
        <p className="mt-0.5 text-sky-900">
          Màn hình hiện hỗ trợ phát hành mã, đặt số ngày quyền lợi, hạn sử dụng và kiểm soát tổng lượt dùng. Sổ cái lịch sử đổi mã chi tiết (<code className="font-mono">redemptions</code>) và quản lý quyền lợi học viên bền vững (<code className="font-mono">entitlements</code>) sẽ được hoàn thiện ở giai đoạn R2 (<code className="font-mono">M10.02</code>–<code className="font-mono">M10.03</code>).
        </p>
      </div>

      {notice && (
        <div className="flex items-start gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-800">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}
      {errorMsg && (
        <div className="flex items-start gap-2 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-semibold text-rose-800">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Create form (Super Admin only) */}
      {canManage ? (
        <form
          onSubmit={handleCreate}
          className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs"
        >
          <div className="flex items-center gap-2 text-sm font-extrabold text-slate-900">
            <Gift className="h-4 w-4 text-[#da2527]" />
            <span>Tạo mã Gift Code mới</span>
          </div>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
            <div className="md:col-span-3">
              <label className="mb-1 block text-xs font-bold text-slate-700">
                Mã Code (tự viết HOA)
              </label>
              <input
                required
                value={code}
                onChange={(e) => setCode(e.target.value.toUpperCase())}
                placeholder="SHD-OPEN-2026"
                className="h-10 w-full rounded-xl border border-slate-200 px-3 font-mono text-xs font-bold uppercase outline-none focus:border-[#da2527]"
              />
            </div>

            <div className="md:col-span-4">
              <label className="mb-1 block text-xs font-bold text-slate-700">Mô tả sự kiện</label>
              <input
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Ưu đãi sự kiện tư vấn du học Đức..."
                className="h-10 w-full rounded-xl border border-slate-200 px-3 text-xs outline-none focus:border-[#da2527]"
              />
            </div>

            <div className="md:col-span-2">
              <label className="mb-1 block text-xs font-bold text-slate-700">Số ngày Pro</label>
              <input
                type="number"
                min={1}
                max={3650}
                required
                value={daysGranted}
                onChange={(e) => setDaysGranted(Number(e.target.value) || 7)}
                className="h-10 w-full rounded-xl border border-slate-200 px-3 text-xs font-bold outline-none focus:border-[#da2527]"
              />
            </div>

            <div className="md:col-span-1">
              <label className="mb-1 block text-xs font-bold text-slate-700">Giới hạn</label>
              <input
                type="number"
                min={1}
                max={100000}
                required
                value={maxUses}
                onChange={(e) => setMaxUses(Number(e.target.value) || 100)}
                className="h-10 w-full rounded-xl border border-slate-200 px-3 text-xs font-bold outline-none focus:border-[#da2527]"
              />
            </div>

            <div className="md:col-span-2">
              <label className="mb-1 block text-xs font-bold text-slate-700">Ngày hết hạn</label>
              <input
                type="date"
                value={expiresDate}
                onChange={(e) => setExpiresDate(e.target.value)}
                className="h-10 w-full rounded-xl border border-slate-200 px-2.5 text-xs outline-none focus:border-[#da2527]"
              />
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={creating || !code.trim()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#da2527] px-4 py-2.5 text-xs font-extrabold text-white shadow-xs hover:bg-[#b91c1c] disabled:opacity-50"
            >
              {creating ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
              <span>Phát hành Gift Code</span>
            </button>
          </div>
        </form>
      ) : (
        <div className="rounded-2xl border border-sky-200 bg-sky-50 px-4 py-3 text-xs font-bold text-sky-900">
          Chế độ Tư vấn viên: Bạn có thể tra cứu và sao chép các mã Gift Code còn hiệu lực để gửi cho học viên (chỉ Quản trị viên mới được tạo hoặc khóa mã).
        </div>
      )}

      {/* Gift codes table */}
      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[820px] text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                <th className="px-4 py-3">Mã Code</th>
                <th className="px-4 py-3">Mô tả chương trình</th>
                <th className="px-4 py-3">Quyền lợi</th>
                <th className="px-4 py-3">Lượt sử dụng</th>
                <th className="px-4 py-3">Hạn dùng</th>
                <th className="px-4 py-3">Trạng thái</th>
                {canManage && <th className="px-4 py-3 text-right">Thao tác</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {items.map((item) => {
                const usable = isGiftCodeUsable(item);
                const expired = Boolean(
                  item.expiresAt && new Date(item.expiresAt).getTime() <= Date.now(),
                );
                const pct = Math.min(100, Math.round((item.usedCount / Math.max(1, item.maxUses)) * 100));

                return (
                  <tr key={item.code} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        <span className="rounded-lg bg-slate-100 px-2.5 py-1 font-mono text-xs font-extrabold text-slate-900">
                          {item.code}
                        </span>
                        <button
                          type="button"
                          onClick={() => void handleCopy(item.code)}
                          className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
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
                    <td className="px-4 py-3 text-xs text-slate-700">
                      {item.description || '—'}
                    </td>
                    <td className="px-4 py-3 text-xs font-bold text-slate-900">
                      {item.daysGranted} ngày Pro
                    </td>
                    <td className="px-4 py-3">
                      <div className="w-36 space-y-1">
                        <div className="flex justify-between font-mono text-[11px] font-bold text-slate-700">
                          <span>
                            {item.usedCount} / {item.maxUses}
                          </span>
                          <span>{pct}%</span>
                        </div>
                        <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                          <div
                            className={`h-full ${pct >= 90 ? 'bg-rose-500' : 'bg-emerald-500'}`}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600">
                      {item.expiresAt
                        ? new Date(item.expiresAt).toLocaleDateString('vi-VN')
                        : 'Không thời hạn'}
                    </td>
                    <td className="px-4 py-3">
                      {usable ? (
                        <span className="inline-flex rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-bold text-emerald-700 ring-1 ring-emerald-200">
                          Đang hoạt động
                        </span>
                      ) : !item.isActive ? (
                        <span className="inline-flex rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-bold text-slate-600 ring-1 ring-slate-200">
                          Đã tắt
                        </span>
                      ) : expired ? (
                        <span className="inline-flex rounded-full bg-rose-50 px-2.5 py-0.5 text-xs font-bold text-rose-700 ring-1 ring-rose-200">
                          Hết hạn
                        </span>
                      ) : (
                        <span className="inline-flex rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-bold text-amber-800 ring-1 ring-amber-200">
                          Hết lượt
                        </span>
                      )}
                    </td>
                    {canManage && (
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          disabled={busyCode === item.code}
                          onClick={() => void toggleActive(item)}
                          className={`inline-flex items-center gap-1 rounded-xl border px-3 py-1.5 text-xs font-bold transition-colors ${
                            item.isActive
                              ? 'border-slate-200 bg-white text-slate-700 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700'
                              : 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                          }`}
                        >
                          <Power className="h-3.5 w-3.5" />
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
