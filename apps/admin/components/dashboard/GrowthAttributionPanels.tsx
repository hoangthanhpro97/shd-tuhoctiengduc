'use client';

import { ArrowRight, Globe, Megaphone, Smartphone } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import type { GrowthAttributionAndCostBundle } from '../../lib/server/growth-attribution-analytics';
import { EmptyState, StatusBadge } from '../ui';

function formatMoney(val: number | null | undefined): string {
  if (val === null || val === undefined || !Number.isFinite(val)) return 'N/A';
  return `${Math.round(val).toLocaleString('vi-VN')} đ`;
}

export function GrowthAttributionPanels({
  bundle,
  isReadOnlyAuditor,
}: {
  bundle: GrowthAttributionAndCostBundle;
  isReadOnlyAuditor: boolean;
}) {
  const [channelMetric, setChannelMetric] = useState<'leads' | 'visitors'>('leads');
  const {
    organicPaidBreakdown,
    channelGroupBreakdown,
    deviceBreakdown,
    sessionDepth,
    dailyChannelTrend,
    organicPaidFunnel,
    campaignScorecard,
  } = bundle;

  const { organic, paid } = organicPaidBreakdown;
  const maxTrendVal = Math.max(
    1,
    ...dailyChannelTrend.map((d) =>
      channelMetric === 'leads'
        ? d.organicLeads + d.paidLeads
        : d.organicVisitors + d.paidVisitors,
    ),
  );

  return (
    <div className="space-y-5">
      {/* 1. Macro Organic vs Paid Split + Session Depth + Channel Trend */}
      <section
        aria-label="Phân tách Tự nhiên Organic/GEO và Trả phí Paid/Ads"
        className="grid grid-cols-1 items-start gap-5 lg:grid-cols-12"
      >
        <div className="space-y-4 rounded-lg border border-[#E5E7EB] bg-white p-5 lg:col-span-6">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-[#111827]">
                Tách đôi Tự nhiên (Organic/GEO) vs Trả phí (Paid/Ads)
              </h2>
              <p className="mt-0.5 text-xs text-[#6B7280]">
                Đối chiếu chất lượng kích hoạt học thật, tỷ lệ chuyển đổi Lead &amp; độ sâu phiên (`pages/session`).
              </p>
            </div>
            <span className="rounded-md border border-[#E5E7EB] bg-[#FAFAFA] px-2.5 py-1 text-xs font-semibold text-[#111827] tabular-nums">
              Pages/Session: {sessionDepth.avgPagesPerSession ?? 'N/A'} ({sessionDepth.totalSessions} phiên)
            </span>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {/* Organic Card */}
            <div className="rounded-lg border border-emerald-200 bg-emerald-50/30 p-3.5">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-900">
                  <Globe className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
                  <span>Tự nhiên (Organic/GEO)</span>
                </span>
                {!isReadOnlyAuditor && (
                  <Link href="/leads?channel=organic" className="text-[11px] font-semibold text-emerald-800 hover:underline">
                    Lead Organic →
                  </Link>
                )}
              </div>
              <div className="mt-2.5 grid grid-cols-2 gap-2 text-xs tabular-nums">
                <div>
                  <p className="text-[11px] text-[#6B7280]">Khách truy cập</p>
                  <p className="font-bold text-[#111827]">{organic.visitorsCount.toLocaleString('vi-VN')}</p>
                </div>
                <div>
                  <p className="text-[11px] text-[#6B7280]">Activation học thật</p>
                  <p className="font-bold text-[#111827]">
                    {organic.activationRatePct !== null ? `${organic.activationRatePct}%` : 'N/A'}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] text-[#6B7280]">Lead / Đủ ĐK CRM</p>
                  <p className="font-bold text-emerald-800">
                    {organic.leadsCount} / {organic.eligibleLeadsCount}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] text-[#6B7280]">Hot PQL · Pages/Session</p>
                  <p className="font-bold text-[#111827]">
                    {organic.hotPqlCount} · {sessionDepth.organicPagesPerSession ?? 'N/A'}
                  </p>
                </div>
              </div>
            </div>

            {/* Paid Card */}
            <div className="rounded-lg border border-rose-200 bg-rose-50/30 p-3.5">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-rose-900">
                  <Megaphone className="h-3.5 w-3.5 text-[#DA2527]" aria-hidden="true" />
                  <span>Trả phí (Paid/Ads)</span>
                </span>
                {!isReadOnlyAuditor && (
                  <Link href="/leads?channel=paid" className="text-[11px] font-semibold text-[#DA2527] hover:underline">
                    Lead Paid →
                  </Link>
                )}
              </div>
              <div className="mt-2.5 grid grid-cols-2 gap-2 text-xs tabular-nums">
                <div>
                  <p className="text-[11px] text-[#6B7280]">Khách truy cập</p>
                  <p className="font-bold text-[#111827]">{paid.visitorsCount.toLocaleString('vi-VN')}</p>
                </div>
                <div>
                  <p className="text-[11px] text-[#6B7280]">Activation học thật</p>
                  <p className="font-bold text-[#111827]">
                    {paid.activationRatePct !== null ? `${paid.activationRatePct}%` : 'N/A'}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] text-[#6B7280]">Lead / Đủ ĐK CRM</p>
                  <p className="font-bold text-[#DA2527]">
                    {paid.leadsCount} / {paid.eligibleLeadsCount}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] text-[#6B7280]">Hot PQL · Pages/Session</p>
                  <p className="font-bold text-[#111827]">
                    {paid.hotPqlCount} · {sessionDepth.paidPagesPerSession ?? 'N/A'}
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* Split Funnel Bars */}
          <div className="space-y-2 border-t border-[#E5E7EB] pt-3">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-[#6B7280]">
              Phễu chuyển đổi tách Tự nhiên vs Trả phí
            </p>
            {organicPaidFunnel.map((step) => {
              const total = Math.max(1, step.totalCount);
              const orgPct = step.totalCount > 0 ? Math.round((step.organicCount / total) * 100) : 0;
              const paidPct = step.totalCount > 0 ? 100 - orgPct : 0;
              return (
                <div key={step.key} className="space-y-1 text-xs">
                  <div className="flex items-center justify-between tabular-nums">
                    <span className="font-medium text-[#374151]">{step.label}</span>
                    <span className="text-[#111827]">
                      <strong className="text-emerald-700">{step.organicCount}</strong> Tự nhiên ·{' '}
                      <strong className="text-[#DA2527]">{step.paidCount}</strong> Trả phí
                    </span>
                  </div>
                  <div className="flex h-2 w-full overflow-hidden rounded-full bg-slate-100">
                    {step.organicCount > 0 && (
                      <div className="bg-emerald-600" style={{ width: `${orgPct}%` }} />
                    )}
                    {step.paidCount > 0 && (
                      <div className="bg-[#DA2527]" style={{ width: `${paidPct}%` }} />
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Channel Trend Chart + 6 Channels + Device */}
        <div className="space-y-4 rounded-lg border border-[#E5E7EB] bg-white p-5 lg:col-span-6">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-[#111827]">
                Xu hướng Tự nhiên vs Trả phí theo ngày &amp; Thiết bị
              </h2>
              <p className="mt-0.5 text-xs text-[#6B7280]">
                Biểu đồ cột xếp chồng phân tách nguồn Tự nhiên và Trả phí trên từng ngày.
              </p>
            </div>
            <div className="inline-flex items-center gap-0.5 rounded-lg border border-[#E5E7EB] bg-[#FAFAFA] p-0.5">
              {(['leads', 'visitors'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  aria-pressed={channelMetric === m}
                  onClick={() => setChannelMetric(m)}
                  className={`rounded-md px-2.5 py-1 text-[11px] transition-colors ${
                    channelMetric === m
                      ? 'bg-white font-semibold text-[#111827] ring-1 ring-[#E5E7EB]'
                      : 'font-medium text-[#6B7280] hover:text-[#111827]'
                  }`}
                >
                  {m === 'leads' ? 'Lead' : 'Khách'}
                </button>
              ))}
            </div>
          </div>

          <div className="flex h-36 items-end gap-1.5 rounded-lg border border-[#E5E7EB] bg-[#FAFAFA] px-3 pb-2 pt-4">
            {dailyChannelTrend.slice(-14).map((pt) => {
              const orgVal = channelMetric === 'leads' ? pt.organicLeads : pt.organicVisitors;
              const paidVal = channelMetric === 'leads' ? pt.paidLeads : pt.paidVisitors;
              const orgH = Math.round((orgVal / maxTrendVal) * 88);
              const paidH = Math.round((paidVal / maxTrendVal) * 88);
              return (
                <div
                  key={pt.dayVn}
                  className="flex min-w-0 flex-1 flex-col items-center justify-end gap-1"
                  title={`${pt.dayVn}: ${orgVal} Tự nhiên, ${paidVal} Trả phí`}
                >
                  <div className="flex w-full max-w-6 flex-col justify-end overflow-hidden rounded-t">
                    {paidVal > 0 && (
                      <div className="w-full bg-[#DA2527]" style={{ height: `${Math.max(4, paidH)}px` }} />
                    )}
                    {orgVal > 0 && (
                      <div className="w-full bg-emerald-600" style={{ height: `${Math.max(4, orgH)}px` }} />
                    )}
                  </div>
                  <span className="truncate text-[9px] text-[#6B7280] tabular-nums">{pt.label}</span>
                </div>
              );
            })}
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5 rounded-lg border border-[#E5E7EB] p-3">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-[#6B7280]">
                6 Nhóm kênh (First/Last Attribution)
              </p>
              {channelGroupBreakdown.map((ch) => (
                <div key={ch.key} className="flex items-center justify-between text-xs tabular-nums">
                  <span className="truncate text-[#374151]">{ch.label}</span>
                  <span className="shrink-0 font-semibold text-[#111827]">
                    {ch.visitorsCount} V · {ch.leadsCount} L
                  </span>
                </div>
              ))}
            </div>

            <div className="space-y-1.5 rounded-lg border border-[#E5E7EB] p-3">
              <p className="inline-flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wide text-[#6B7280]">
                <Smartphone className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Phân bổ Thiết bị</span>
              </p>
              {deviceBreakdown.map((d) => (
                <div key={d.key} className="flex items-center justify-between text-xs tabular-nums">
                  <span className="truncate text-[#374151]">{d.label}</span>
                  <span className="shrink-0 font-semibold text-[#111827]">
                    {d.visitorsCount} ({d.pctVisitors ?? 0}%) · {d.leadsCount} L
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* 2. Campaign Scorecard */}
      <section
        aria-label="Bảng hiệu quả từng chiến dịch UTM"
        className="space-y-3 rounded-lg border border-[#E5E7EB] bg-white p-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-[#111827]">
              Campaign Scorecard — Hiệu quả từng Chiến dịch (`utm_campaign`)
            </h2>
            <p className="mt-0.5 text-xs text-[#6B7280]">
              Đối soát Chi phí Ads, Khách truy cập, Activation %, Lead định danh, CPQL &amp; Tỷ lệ PQL nóng theo từng chiến dịch.
            </p>
          </div>
        </div>

        {campaignScorecard.length === 0 ? (
          <EmptyState
            title="Chưa ghi nhận chiến dịch UTM nào trong nguồn dữ liệu"
            description="Khi học viên truy cập với ?utm_campaign=... hoặc Sổ chi phí có mã chiến dịch, bảng Scorecard sẽ tự động tổng hợp."
          />
        ) : (
          <div className="overflow-x-auto rounded-lg border border-[#E5E7EB]">
            <table className="min-w-full divide-y divide-[#E5E7EB] text-left text-xs">
              <thead className="bg-[#FAFAFA] text-[11px] font-semibold uppercase tracking-wide text-[#6B7280]">
                <tr>
                  <th className="px-3 py-2.5">Chiến dịch (`utm_campaign`)</th>
                  <th className="px-3 py-2.5 text-right">Chi phí Ads</th>
                  <th className="px-3 py-2.5 text-right">Khách</th>
                  <th className="px-3 py-2.5 text-right">Activation %</th>
                  <th className="px-3 py-2.5 text-right">Lead định danh</th>
                  <th className="px-3 py-2.5 text-right">CPQL (Đủ ĐK)</th>
                  <th className="px-3 py-2.5 text-right">Hot PQL (%)</th>
                  {!isReadOnlyAuditor && <th className="px-3 py-2.5 text-right">Drill-down</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5E7EB] bg-white">
                {campaignScorecard.map((row) => (
                  <tr key={row.utmCampaign} className="hover:bg-[#FAFAFA]">
                    <td className="px-3 py-2.5">
                      <p className="font-mono font-semibold text-[#111827]">{row.utmCampaign}</p>
                      <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-[#6B7280]">
                        <StatusBadge
                          tone={row.channelGroup === 'paid_ads' ? 'danger' : 'success'}
                          label={row.channelGroup === 'paid_ads' ? 'Paid Ads' : row.channelGroup}
                        />
                        {row.utmSource && <span>source: {row.utmSource}</span>}
                        <span className="tabular-nums">
                          (First: {row.firstTouchLeadsCount} · Last: {row.lastTouchLeadsCount})
                        </span>
                      </div>
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5 text-right font-semibold text-[#111827] tabular-nums">
                      {formatMoney(row.costVnd)}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5 text-right tabular-nums">
                      {row.visitorsCount.toLocaleString('vi-VN')}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5 text-right font-medium text-[#111827] tabular-nums">
                      {row.activationRatePct !== null ? `${row.activationRatePct}%` : 'N/A'}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5 text-right tabular-nums">
                      <span className="font-semibold text-[#111827]">{row.leadsCount}</span>{' '}
                      <span className="text-[11px] text-[#6B7280]">({row.eligibleLeadsCount} đủ ĐK)</span>
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5 text-right font-bold text-[#DA2527] tabular-nums">
                      {formatMoney(row.cpqlVnd)}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5 text-right tabular-nums">
                      {row.hotPqlRatePct !== null
                        ? `${row.hotPqlRatePct}% (${row.hotPqlCount}/${row.leadsCount})`
                        : 'N/A'}
                    </td>
                    {!isReadOnlyAuditor && (
                      <td className="whitespace-nowrap px-3 py-2.5 text-right">
                        <Link
                          href={`/leads?utmCampaign=${encodeURIComponent(row.utmCampaign)}`}
                          className="inline-flex items-center gap-1 text-xs font-semibold text-[#DA2527] hover:underline"
                        >
                          <span>Mở Lead</span>
                          <ArrowRight className="h-3 w-3" aria-hidden="true" />
                        </Link>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
