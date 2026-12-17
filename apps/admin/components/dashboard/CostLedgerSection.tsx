'use client';

import { Banknote, Pencil, Plus, ShieldCheck, Trash2, X } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import type { DashboardDataOriginFilter } from '../../lib/dashboard-analytics';
import {
  MARKETING_CHANNEL_LABELS,
  MARKETING_COST_CATEGORIES,
  MARKETING_COST_CATEGORY_LABELS,
  MARKETING_LEDGER_CHANNELS,
  PIPELINE_DISCLAIMER_LABEL,
  type MarketingCostCategory,
  type MarketingCostLedgerItem,
  type MarketingLedgerChannel,
} from '../../lib/marketing-cost-contract';
import type {
  GrowthAttributionAndCostBundle,
  MonthlyCplTrendPoint,
} from '../../lib/server/growth-attribution-analytics';
import type { EstimatedPipelineSummary } from '../../lib/server/pql-analytics-service';
import { EmptyState, StatusBadge } from '../ui';

function formatVnd(amount: number | null | undefined): string {
  if (amount === null || amount === undefined || !Number.isFinite(amount)) return 'N/A';
  return `${Math.round(amount).toLocaleString('vi-VN')} đ`;
}

function formatCompactVnd(amount: number | null | undefined): string {
  if (amount === null || amount === undefined || !Number.isFinite(amount)) return 'N/A';
  if (amount >= 1_000_000_000) return `${(amount / 1_000_000_000).toFixed(2)} tỷ đ`;
  if (amount >= 1_000_000) return `${(amount / 1_000_000).toFixed(1)} tr đ`;
  if (amount >= 1_000) return `${Math.round(amount / 1_000).toLocaleString('vi-VN')}k đ`;
  return `${Math.round(amount).toLocaleString('vi-VN')} đ`;
}

function CplScaleTrendSvg({ points }: { points: MonthlyCplTrendPoint[] }) {
  const valid = points.filter(
    (p) =>
      p.mediaCplVnd !== null || p.blendedCplVnd !== null || p.fullyLoadedCplVnd !== null,
  );
  if (valid.length === 0) {
    return (
      <div className="rounded-lg border border-dashed border-[#E5E7EB] bg-[#FAFAFA] px-4 py-8 text-center text-xs text-[#6B7280]">
        Chưa có đồng thời dữ liệu chi phí và Lead theo tháng để vẽ biểu đồ xu hướng 3 tầng CPL.
      </div>
    );
  }

  const width = 620;
  const height = 210;
  const padL = 56;
  const padR = 20;
  const padT = 18;
  const padB = 34;
  const chartW = width - padL - padR;
  const chartH = height - padT - padB;

  const maxY = Math.max(
    1,
    ...valid.flatMap((p) => [
      p.fullyLoadedCplVnd ?? 0,
      p.blendedCplVnd ?? 0,
      p.mediaCplVnd ?? 0,
    ]),
  );

  const xPos = (idx: number) =>
    valid.length === 1 ? padL + chartW / 2 : padL + (idx / (valid.length - 1)) * chartW;
  const yPos = (val: number) => padT + chartH - (val / maxY) * chartH;

  const buildPath = (selector: (p: MonthlyCplTrendPoint) => number | null) => {
    const coords = valid
      .map((p, idx) => {
        const v = selector(p);
        return v === null ? null : `${xPos(idx).toFixed(1)},${yPos(v).toFixed(1)}`;
      })
      .filter((x): x is string => x !== null);
    if (coords.length === 0) return '';
    return coords.map((pt, i) => `${i === 0 ? 'M' : 'L'}${pt}`).join(' ');
  };

  const fullyPath = buildPath((p) => p.fullyLoadedCplVnd);
  const blendedPath = buildPath((p) => p.blendedCplVnd);
  const mediaPath = buildPath((p) => p.mediaCplVnd);

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center gap-4 text-[11px] text-[#374151]">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-[#111827]" aria-hidden="true" />
          <span>Fully-Loaded CPL</span>
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-indigo-600" aria-hidden="true" />
          <span>Blended CPL</span>
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-[#DA2527]" aria-hidden="true" />
          <span>Media CPL</span>
        </span>
      </div>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full overflow-visible"
        role="img"
        aria-label="Biểu đồ xu hướng giảm chi phí CPL 3 tầng theo quy mô Lead"
      >
        {[0, 0.5, 1].map((ratio) => {
          const val = Math.round(maxY * ratio);
          const y = yPos(val);
          return (
            <g key={ratio}>
              <line
                x1={padL}
                x2={width - padR}
                y1={y}
                y2={y}
                stroke="#E5E7EB"
                strokeDasharray={ratio === 0 ? undefined : '3 3'}
              />
              <text
                x={padL - 8}
                y={y + 4}
                textAnchor="end"
                fontSize="10"
                fill="#6B7280"
              >
                {formatCompactVnd(val).replace(' đ', '')}
              </text>
            </g>
          );
        })}

        {fullyPath && (
          <path d={fullyPath} fill="none" stroke="#111827" strokeWidth="2.2" strokeLinecap="round" />
        )}
        {blendedPath && (
          <path d={blendedPath} fill="none" stroke="#4F46E5" strokeWidth="2" strokeLinecap="round" />
        )}
        {mediaPath && (
          <path d={mediaPath} fill="none" stroke="#DA2527" strokeWidth="2" strokeLinecap="round" />
        )}

        {valid.map((p, idx) => {
          const x = xPos(idx);
          return (
            <g key={p.periodMonth}>
              {p.fullyLoadedCplVnd !== null && (
                <circle cx={x} cy={yPos(p.fullyLoadedCplVnd)} r="3.5" fill="#111827" />
              )}
              {p.blendedCplVnd !== null && (
                <circle cx={x} cy={yPos(p.blendedCplVnd)} r="3.5" fill="#4F46E5" />
              )}
              {p.mediaCplVnd !== null && (
                <circle cx={x} cy={yPos(p.mediaCplVnd)} r="3.5" fill="#DA2527" />
              )}
              <text x={x} y={height - 14} textAnchor="middle" fontSize="10" fill="#374151">
                {p.periodMonth}
              </text>
              <text x={x} y={height - 2} textAnchor="middle" fontSize="9" fill="#6B7280">
                {p.totalLeads} lead
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}

interface CostFormState {
  id: string | null;
  periodMonth: string;
  costCategory: MarketingCostCategory;
  channelGroup: MarketingLedgerChannel;
  utmCampaign: string;
  utmSource: string;
  title: string;
  amountVnd: string;
  notes: string;
}

function defaultFormState(editItem?: MarketingCostLedgerItem | null): CostFormState {
  const currentMonth = new Date().toISOString().slice(0, 7);
  if (editItem) {
    return {
      id: editItem.id,
      periodMonth: editItem.periodMonth,
      costCategory: editItem.costCategory,
      channelGroup: editItem.channelGroup,
      utmCampaign: editItem.utmCampaign ?? '',
      utmSource: editItem.utmSource ?? '',
      title: editItem.title,
      amountVnd: String(editItem.amountVnd),
      notes: editItem.notes ?? '',
    };
  }
  return {
    id: null,
    periodMonth: currentMonth,
    costCategory: 'media_ads',
    channelGroup: 'paid_ads',
    utmCampaign: '',
    utmSource: '',
    title: '',
    amountVnd: '',
    notes: '',
  };
}

export function CostLedgerSection({
  attributionAndCost,
  estimatedPipeline,
  dataOrigin,
  canManageCostLedger,
  isReadOnlyAuditor,
  onMutated,
}: {
  attributionAndCost: GrowthAttributionAndCostBundle;
  estimatedPipeline: EstimatedPipelineSummary | null;
  dataOrigin: DashboardDataOriginFilter;
  canManageCostLedger: boolean;
  isReadOnlyAuditor: boolean;
  onMutated?: () => void;
}) {
  const { cplSummary, monthlyCplTrend, recentCostEntries } = attributionAndCost;
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState<CostFormState>(() => defaultFormState());
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  function openCreateModal() {
    setErrorMsg(null);
    setForm(defaultFormState(null));
    setModalOpen(true);
  }

  function openEditModal(entry: MarketingCostLedgerItem) {
    setErrorMsg(null);
    setForm(defaultFormState(entry));
    setModalOpen(true);
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setErrorMsg(null);
    try {
      const payload = {
        periodMonth: form.periodMonth.trim(),
        dataOrigin,
        costCategory: form.costCategory,
        channelGroup: form.channelGroup,
        utmCampaign: form.utmCampaign.trim() || null,
        utmSource: form.utmSource.trim() || null,
        title: form.title.trim(),
        amountVnd: Number(form.amountVnd),
        notes: form.notes.trim() || null,
      };
      const url = form.id
        ? `/api/v1/marketing/costs/${form.id}`
        : '/api/v1/marketing/costs';
      const method = form.id ? 'PATCH' : 'POST';
      const res = await fetch(url, {
        method,
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = (await res.json().catch(() => null)) as { detail?: string } | null;
      if (!res.ok) {
        setErrorMsg(data?.detail ?? 'Không thể lưu khoản chi vào Sổ chi phí.');
        return;
      }
      setModalOpen(false);
      onMutated?.();
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(entry: MarketingCostLedgerItem) {
    setDeletingId(entry.id);
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/v1/marketing/costs/${entry.id}`, {
        method: 'DELETE',
      });
      const data = (await res.json().catch(() => null)) as { detail?: string } | null;
      if (!res.ok) {
        setErrorMsg(data?.detail ?? 'Không thể xóa khoản chi.');
        return;
      }
      onMutated?.();
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <div className="space-y-5">
      {/* 3-Tier CPL Strip & CPL Scale Curve + Estimated Pipeline */}
      <section
        aria-label="Hiệu quả chi phí 3 tầng CPL và giá trị Pipeline ước tính"
        className="grid grid-cols-1 items-start gap-5 lg:grid-cols-12"
      >
        <div className="space-y-4 rounded-lg border border-[#E5E7EB] bg-white p-5 lg:col-span-7">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-[#111827]">
                Kinh tế học Đơn vị — 3 Tầng CPL &amp; Xu hướng theo Quy mô
              </h2>
              <p className="mt-0.5 text-xs text-[#6B7280]">
                Tách bạch chi phí Ads trực tiếp, Blended (Ads + SEO/GEO) và Fully-Loaded (toàn phần vận hành).
              </p>
            </div>
            <span className="inline-flex items-center gap-1 rounded-md border border-[#E5E7EB] bg-[#FAFAFA] px-2.5 py-1 text-xs font-semibold text-[#111827] tabular-nums">
              <Banknote className="h-3.5 w-3.5 text-[#DA2527]" aria-hidden="true" />
              <span>Tổng chi: {formatCompactVnd(cplSummary.totalCostVnd)}</span>
            </span>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="rounded-lg border border-[#E5E7EB] bg-[#FAFAFA] p-3.5">
              <p className="text-[11px] font-medium text-[#6B7280]">1. Media CPL (Ads / Paid Lead)</p>
              <p className="mt-1 text-lg font-bold text-[#DA2527] tabular-nums">
                {formatVnd(cplSummary.mediaCplVnd)}
              </p>
              <p className="mt-0.5 text-[11px] text-[#6B7280] tabular-nums">
                CPQL đủ ĐK: <strong className="text-[#111827]">{formatVnd(cplSummary.mediaCpqlVnd)}</strong> ·{' '}
                {cplSummary.paidLeadsCount} lead Paid
              </p>
            </div>

            <div className="rounded-lg border border-[#E5E7EB] bg-[#FAFAFA] p-3.5">
              <p className="text-[11px] font-medium text-[#6B7280]">2. Blended CPL (Ads + SEO)</p>
              <p className="mt-1 text-lg font-bold text-indigo-700 tabular-nums">
                {formatVnd(cplSummary.blendedCplVnd)}
              </p>
              <p className="mt-0.5 text-[11px] text-[#6B7280] tabular-nums">
                Chi: {formatCompactVnd(cplSummary.mediaAdsCostVnd + cplSummary.contentSeoCostVnd)} /{' '}
                {cplSummary.totalLeadsAllCount} tổng Lead
              </p>
            </div>

            <div className="rounded-lg border border-[#E5E7EB] bg-[#FAFAFA] p-3.5">
              <p className="text-[11px] font-medium text-[#6B7280]">3. Fully-Loaded CPL (Toàn phần)</p>
              <p className="mt-1 text-lg font-bold text-[#111827] tabular-nums">
                {formatVnd(cplSummary.fullyLoadedCplVnd)}
              </p>
              <p className="mt-0.5 text-[11px] text-[#6B7280] tabular-nums">
                Hạ tầng + Nhân sự + Cố định: {formatCompactVnd(cplSummary.totalOpsCostVnd)}
              </p>
            </div>
          </div>

          <CplScaleTrendSvg points={monthlyCplTrend} />
        </div>

        {/* Estimated Pipeline Card (Explicitly Internal Estimate!) */}
        <div className="space-y-4 rounded-lg border border-[#E5E7EB] bg-white p-5 lg:col-span-5">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-[#111827]">
                Giá trị Pipeline ước tính theo nhóm sản phẩm
              </h2>
              <p className="mt-0.5 text-xs text-[#6B7280]">
                Tính từ danh sách Hot Lead &amp; chấm điểm PQL thực tế trên hệ thống.
              </p>
            </div>
            <StatusBadge dot tone="warning" label="Ước tính nội bộ" />
          </div>

          {estimatedPipeline ? (
            <>
              <div className="grid grid-cols-2 gap-3">
                <div className="rounded-lg border border-[#E5E7EB] bg-[#FAFAFA] p-3">
                  <p className="text-[11px] font-medium text-[#6B7280]">Tổng Pipeline Ước tính</p>
                  <p className="mt-1 text-lg font-bold text-[#111827] tabular-nums">
                    {formatCompactVnd(estimatedPipeline.totalEstimatedPipelineVnd)}
                  </p>
                </div>
                <div className="rounded-lg border border-[#E5E7EB] bg-[#FAFAFA] p-3">
                  <p className="text-[11px] font-medium text-[#6B7280]">Từ riêng nhóm Hot PQL</p>
                  <p className="mt-1 text-lg font-bold text-emerald-700 tabular-nums">
                    {formatCompactVnd(estimatedPipeline.totalHotPqlValueVnd)}
                  </p>
                </div>
              </div>

              <div className="divide-y divide-[#E5E7EB] rounded-lg border border-[#E5E7EB]">
                {estimatedPipeline.buckets.map((b) => (
                  <div key={b.key} className="flex items-center justify-between gap-2 px-3 py-2.5 text-xs">
                    <div className="min-w-0">
                      <p className="font-semibold text-[#111827]">{b.label}</p>
                      <p className="text-[11px] text-[#6B7280] tabular-nums">
                        {b.leadCount} lead ({b.hotPqlCount} Hot PQL) · Giả định {b.conversionAssumptionPct}% x{' '}
                        {formatCompactVnd(b.unitTicketVnd)}
                      </p>
                    </div>
                    <span className="shrink-0 font-bold text-[#111827] tabular-nums">
                      {formatCompactVnd(b.estimatedPipelineVnd)}
                    </span>
                  </div>
                ))}
              </div>

              <p className="rounded-md border border-amber-200 bg-amber-50/60 px-3 py-2 text-[11px] text-amber-900">
                * {PIPELINE_DISCLAIMER_LABEL}
              </p>
            </>
          ) : (
            <EmptyState
              title="Chưa có dữ liệu Pipeline ước tính"
              description="Cần hồ sơ Lead & kết quả chấm điểm PQL trong nguồn dữ liệu đang chọn."
            />
          )}
        </div>
      </section>

      {/* Cost Ledger Management Table */}
      <section
        aria-label="Sổ nhập chi phí chiến dịch và vận hành"
        className="space-y-4 rounded-lg border border-[#E5E7EB] bg-white p-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-[#111827]">
              Sổ Chi phí Chiến dịch &amp; Vận hành (`marketing_cost_ledger`)
            </h2>
            <p className="mt-0.5 text-xs text-[#6B7280]">
              Ghi nhận theo tháng và cô lập theo nguồn `{dataOrigin}`; bảo vệ bởi RPC `SECURITY DEFINER` &amp; Nhật ký Audit.
            </p>
          </div>

          <div className="flex items-center gap-2">
            {isReadOnlyAuditor && (
              <span className="inline-flex items-center gap-1 rounded-md border border-[#E5E7EB] bg-[#FAFAFA] px-2.5 py-1 text-xs font-medium text-[#6B7280]">
                <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Kiểm toán viên chỉ đọc</span>
              </span>
            )}
            {canManageCostLedger && (
              <button
                type="button"
                onClick={openCreateModal}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#DA2527] px-3 text-xs font-semibold text-white transition-colors hover:bg-[#b81e20]"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Nhập khoản chi</span>
              </button>
            )}
          </div>
        </div>

        {errorMsg && (
          <p role="alert" className="rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
            {errorMsg}
          </p>
        )}

        {recentCostEntries.length === 0 ? (
          <EmptyState
            title={`Chưa có khoản chi nào trong nguồn ${dataOrigin}`}
            description="Quản trị viên có thể bấm Nhập khoản chi để khai báo ngân sách Ads, SEO/GEO, hạ tầng và nhân sự vận hành."
          />
        ) : (
          <div className="overflow-x-auto rounded-lg border border-[#E5E7EB]">
            <table className="min-w-full divide-y divide-[#E5E7EB] text-left text-xs">
              <thead className="bg-[#FAFAFA] text-[11px] font-semibold uppercase tracking-wide text-[#6B7280]">
                <tr>
                  <th className="px-3 py-2.5">Kỳ tháng</th>
                  <th className="px-3 py-2.5">Khoản chi</th>
                  <th className="px-3 py-2.5">Phân nhóm</th>
                  <th className="px-3 py-2.5">Chiến dịch UTM / Kênh</th>
                  <th className="px-3 py-2.5 text-right">Số tiền (VNĐ)</th>
                  <th className="px-3 py-2.5">Cập nhật bởi</th>
                  {canManageCostLedger && <th className="px-3 py-2.5 text-right">Thao tác</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5E7EB] bg-white">
                {recentCostEntries.map((entry) => (
                  <tr key={entry.id} className="hover:bg-[#FAFAFA]">
                    <td className="whitespace-nowrap px-3 py-2.5 font-mono font-semibold text-[#111827] tabular-nums">
                      {entry.periodMonth}
                    </td>
                    <td className="px-3 py-2.5">
                      <p className="font-semibold text-[#111827]">{entry.title}</p>
                      {entry.notes && (
                        <p className="text-[11px] text-[#6B7280]">{entry.notes}</p>
                      )}
                    </td>
                    <td className="px-3 py-2.5">
                      <StatusBadge
                        tone={entry.costCategory === 'media_ads' ? 'danger' : 'neutral'}
                        label={MARKETING_COST_CATEGORY_LABELS[entry.costCategory]}
                      />
                    </td>
                    <td className="px-3 py-2.5 text-[#374151]">
                      <div>{MARKETING_CHANNEL_LABELS[entry.channelGroup]}</div>
                      {entry.utmCampaign && (
                        <div className="font-mono text-[11px] text-[#6B7280]">
                          utm_campaign: {entry.utmCampaign}
                        </div>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5 text-right font-bold text-[#111827] tabular-nums">
                      {formatVnd(entry.amountVnd)}
                    </td>
                    <td className="px-3 py-2.5 text-[11px] text-[#6B7280]">
                      {entry.updatedBy}
                    </td>
                    {canManageCostLedger && (
                      <td className="whitespace-nowrap px-3 py-2.5 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openEditModal(entry)}
                            aria-label={`Sửa ${entry.title}`}
                            className="inline-flex h-7 items-center gap-1 rounded border border-[#E5E7EB] bg-white px-2 text-[11px] font-medium text-[#374151] hover:bg-[#FAFAFA]"
                          >
                            <Pencil className="h-3 w-3" aria-hidden="true" />
                            <span>Sửa</span>
                          </button>
                          <button
                            type="button"
                            disabled={deletingId === entry.id}
                            onClick={() => void handleDelete(entry)}
                            aria-label={`Xóa ${entry.title}`}
                            className="inline-flex h-7 items-center gap-1 rounded border border-rose-200 bg-white px-2 text-[11px] font-medium text-rose-700 hover:bg-rose-50 disabled:opacity-50"
                          >
                            <Trash2 className="h-3 w-3" aria-hidden="true" />
                            <span>Xóa</span>
                          </button>
                        </div>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4" role="dialog" aria-modal="true">
          <div className="fixed inset-0 bg-slate-900/40" onClick={() => setModalOpen(false)} />
          <form
            onSubmit={(e) => void handleSubmit(e)}
            className="relative z-10 w-full max-w-lg space-y-4 rounded-xl border border-[#E5E7EB] bg-white p-5 shadow-xl"
          >
            <div className="flex items-center justify-between border-b border-[#E5E7EB] pb-3">
              <h3 className="text-sm font-semibold text-[#111827]">
                {form.id ? 'Cập nhật khoản chi Sổ Chi phí' : 'Nhập khoản chi mới vào Sổ Chi phí'}
              </h3>
              <button type="button" onClick={() => setModalOpen(false)} className="text-[#6B7280]">
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="block space-y-1 text-xs font-medium text-[#374151]">
                <span>Kỳ tháng (YYYY-MM)</span>
                <input
                  required
                  pattern="^[0-9]{4}-(0[1-9]|1[0-2])$"
                  value={form.periodMonth}
                  onChange={(e) => setForm((p) => ({ ...p, periodMonth: e.target.value }))}
                  className="w-full rounded-lg border border-[#E5E7EB] px-3 py-1.5 text-xs"
                />
              </label>

              <label className="block space-y-1 text-xs font-medium text-[#374151]">
                <span>Tầng / Nhóm chi phí</span>
                <select
                  value={form.costCategory}
                  onChange={(e) =>
                    setForm((p) => ({ ...p, costCategory: e.target.value as MarketingCostCategory }))
                  }
                  className="w-full rounded-lg border border-[#E5E7EB] px-3 py-1.5 text-xs"
                >
                  {MARKETING_COST_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {MARKETING_COST_CATEGORY_LABELS[cat]}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block space-y-1 text-xs font-medium text-[#374151]">
                <span>Kênh gắn kèm</span>
                <select
                  value={form.channelGroup}
                  onChange={(e) =>
                    setForm((p) => ({ ...p, channelGroup: e.target.value as MarketingLedgerChannel }))
                  }
                  className="w-full rounded-lg border border-[#E5E7EB] px-3 py-1.5 text-xs"
                >
                  {MARKETING_LEDGER_CHANNELS.map((ch) => (
                    <option key={ch} value={ch}>
                      {MARKETING_CHANNEL_LABELS[ch]}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block space-y-1 text-xs font-medium text-[#374151]">
                <span>Số tiền (VNĐ)</span>
                <input
                  required
                  type="number"
                  min={0}
                  step={1000}
                  value={form.amountVnd}
                  onChange={(e) => setForm((p) => ({ ...p, amountVnd: e.target.value }))}
                  placeholder="VD: 15000000"
                  className="w-full rounded-lg border border-[#E5E7EB] px-3 py-1.5 text-xs tabular-nums"
                />
              </label>
            </div>

            <label className="block space-y-1 text-xs font-medium text-[#374151]">
              <span>Tên khoản chi</span>
              <input
                required
                minLength={2}
                maxLength={180}
                value={form.title}
                onChange={(e) => setForm((p) => ({ ...p, title: e.target.value }))}
                placeholder="VD: Facebook Ads A1 Ausbildung T12"
                className="w-full rounded-lg border border-[#E5E7EB] px-3 py-1.5 text-xs"
              />
            </label>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="block space-y-1 text-xs font-medium text-[#374151]">
                <span>utm_campaign (nếu là Media Ads)</span>
                <input
                  value={form.utmCampaign}
                  onChange={(e) => setForm((p) => ({ ...p, utmCampaign: e.target.value }))}
                  placeholder="VD: ausbildung_b1_t12"
                  className="w-full rounded-lg border border-[#E5E7EB] px-3 py-1.5 text-xs"
                />
              </label>

              <label className="block space-y-1 text-xs font-medium text-[#374151]">
                <span>utm_source (tùy chọn)</span>
                <input
                  value={form.utmSource}
                  onChange={(e) => setForm((p) => ({ ...p, utmSource: e.target.value }))}
                  placeholder="VD: facebook / google"
                  className="w-full rounded-lg border border-[#E5E7EB] px-3 py-1.5 text-xs"
                />
              </label>
            </div>

            <label className="block space-y-1 text-xs font-medium text-[#374151]">
              <span>Ghi chú kiểm soát (tùy chọn)</span>
              <textarea
                rows={2}
                value={form.notes}
                onChange={(e) => setForm((p) => ({ ...p, notes: e.target.value }))}
                className="w-full rounded-lg border border-[#E5E7EB] px-3 py-1.5 text-xs"
              />
            </label>

            {errorMsg && (
              <p role="alert" className="rounded bg-rose-50 px-2.5 py-1.5 text-xs text-rose-800">
                {errorMsg}
              </p>
            )}

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-lg border border-[#E5E7EB] bg-white px-3.5 py-1.5 text-xs font-medium text-[#374151]"
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={saving}
                className="rounded-lg bg-[#DA2527] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#b81e20] disabled:opacity-50"
              >
                {saving ? 'Đang lưu...' : form.id ? 'Lưu thay đổi' : 'Ghi Sổ chi phí'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
