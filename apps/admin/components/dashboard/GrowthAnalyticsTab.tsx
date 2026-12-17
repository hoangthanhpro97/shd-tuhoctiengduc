'use client';

import { ArrowRight, Lock, ShieldAlert, TrendingUp } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import type { DashboardDataOriginFilter, DashboardDateRange } from '../../lib/dashboard-analytics';
import type { GrowthAnalyticsData } from '../../lib/server/kpi-service';
import { EmptyState, StatusBadge } from '../ui';
import {
  CohortFunnelChart,
  DistributionBarChart,
  TrendComparisonChart,
  type TrendPoint,
} from '../ui/charts';
import { CostLedgerSection } from './CostLedgerSection';
import { ExecutiveKpiCard } from './ExecutiveKpiCard';
import { GrowthAttributionPanels } from './GrowthAttributionPanels';

export interface GrowthAnalyticsTabProps {
  analytics: GrowthAnalyticsData | null | undefined;
  range: DashboardDateRange;
  dataOrigin?: DashboardDataOriginFilter;
  isTeacher: boolean;
  isReadOnlyAuditor?: boolean;
  canManageCostLedger?: boolean;
  onCostMutated?: () => void;
}

type GrowthTrendMode = 'new_leads' | 'eligible_leads';

const LIFECYCLE_COLOR_MAP: Record<string, string> = {
  seed_under18: '#0284C7',
  ausbildung_ready: '#DA2527',
  university_18b: '#059669',
  skilled_worker_18b: '#111827',
  general_referral: '#D97706',
  unclassified: '#94A3B8',
};

const TIER_COLOR_MAP: Record<string, string> = {
  hot: '#DA2527',
  warm: '#D97706',
  nurture: '#0284C7',
  unclassified: '#94A3B8',
};

export function GrowthAnalyticsTab({
  analytics,
  range,
  dataOrigin = 'demo',
  isTeacher,
  isReadOnlyAuditor = false,
  canManageCostLedger = false,
  onCostMutated,
}: GrowthAnalyticsTabProps) {
  const [trendMode, setTrendMode] = useState<GrowthTrendMode>('new_leads');

  if (isTeacher || !analytics) {
    return (
      <EmptyState
        title="Không có quyền truy cập phân tích Tăng trưởng & Lead"
        description="Tài khoản Giảng viên được tách biệt tuyệt đối khỏi dữ liệu Lead, SĐT và Consent."
      />
    );
  }

  const trendPoints: TrendPoint[] = analytics.dailyTrend.map((point) => ({
    key: point.dateKey,
    label: point.label,
    fullLabel: point.fullLabel,
    value: trendMode === 'new_leads' ? point.newLeads : point.eligibleLeads,
    previousValue:
      trendMode === 'new_leads' ? point.previousNewLeads : point.previousEligibleLeads,
  }));

  const lifecycleBars = analytics.lifecycleGroups.map((group) => ({
    key: group.key,
    label: group.label,
    value: group.count,
    meta: group.pct !== null ? `${group.pct}%` : undefined,
    color: LIFECYCLE_COLOR_MAP[group.key] ?? '#64748B',
  }));

  const tierBars = analytics.leadTiers.map((tier) => ({
    key: tier.key,
    label: tier.label,
    value: tier.count,
    meta: tier.pct !== null ? `${tier.pct}%` : undefined,
    color: TIER_COLOR_MAP[tier.key] ?? '#64748B',
  }));

  return (
    <div className="space-y-6">
      {/* Header compliance & isolation strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#E5E7EB] bg-[#FAFAFA] px-4 py-2.5 text-xs text-[#374151]">
        <div className="flex items-center gap-2">
          <TrendingUp className="h-3.5 w-3.5 text-[#6B7280]" aria-hidden="true" />
          <span>
            Phễu người học duy nhất, 5 nhóm vòng đời Lead và 6 chỉ số Consent/Phụ huynh độc lập (tách sạch hồ sơ mẫu Demo).
          </span>
        </div>
        {isReadOnlyAuditor && <StatusBadge dot tone="info" label="Chế độ kiểm toán chỉ đọc" />}
      </div>

      {/* Tier 1 — 5 Growth & Legal Consent KPIs */}
      <section aria-label="Chỉ số tăng trưởng và pháp lý Lead">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
          <ExecutiveKpiCard
            title="Lead mới định danh"
            value={analytics.newLeadsInPeriod}
            subLabel={`Tổng bộ lọc: ${analytics.totalLeads} Lead thật (tách sạch Demo)`}
            comparison={analytics.newLeadsComparison}
            tooltipText="Số Lead thật phát sinh từ người học định danh trong khung lọc, loại trừ hoàn toàn bảng dữ liệu mẫu trình diễn."
          />

          <ExecutiveKpiCard
            title="SĐT đã xác thực OTP"
            value={analytics.phoneVerifiedCount}
            subLabel={
              analytics.phoneVerifiedRatePct !== null
                ? `Chiếm ${analytics.phoneVerifiedRatePct}% tổng Lead`
                : 'Chưa phát sinh Lead trong kỳ'
            }
            comparison={analytics.phoneVerifiedComparison}
            tooltipText="Số Lead có số điện thoại đã xác thực mã OTP hợp lệ."
          />

          <ExecutiveKpiCard
            title="Lead đủ điều kiện tư vấn"
            value={analytics.eligibleForCrmCount}
            subLabel="Đủ SĐT + Consent tư vấn + ĐK <18"
            comparison={analytics.eligibleLeadsComparison}
            tooltipText="Lead thỏa mãn đồng thời cả 3 điều kiện: xác thực SĐT, đồng ý tư vấn (shd_career) chưa thu hồi và đủ 18+ hoặc đã có xác nhận phụ huynh."
          />

          <ExecutiveKpiCard
            title="Chờ xác nhận phụ huynh (<18)"
            value={analytics.under18PendingGuardianCount}
            subLabel={
              analytics.under18PendingGuardianCount > 0
                ? 'Đang tạm giữ trước khi tư vấn'
                : 'Không có hồ sơ <18 tồn đọng'
            }
            tooltipText="Số hồ sơ vị thành niên (<18 tuổi) chưa có trạng thái xác nhận hợp lệ từ phụ huynh."
          />

          <ExecutiveKpiCard
            title="Tỷ lệ đồng bộ CRM"
            value={
              analytics.crmConfigured && analytics.crmSyncRatePct !== null
                ? `${analytics.crmSyncRatePct}%`
                : 'N/A'
            }
            subLabel={analytics.crmStatusLabel}
            tooltipText="Tỷ lệ Lead được One Center CRM thật xác nhận tiếp nhận (loại bỏ hoàn toàn bản ghi mô phỏng OC-DEMO cũ)."
            isNa={!analytics.crmConfigured || analytics.crmSyncRatePct === null}
          />
        </div>
      </section>

      {/* Tier 2A — Full S1..S5 Cohort Funnel (6/12) + Daily New Leads Trend (6/12) */}
      <section
        aria-label="Phễu chuyển đổi và xu hướng Lead theo ngày"
        className="grid grid-cols-1 items-start gap-5 lg:grid-cols-12"
      >
        <div className="rounded-lg border border-[#E5E7EB] bg-white p-5 lg:col-span-6">
          <div className="mb-4 flex flex-wrap items-start justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-[#111827]">
                Phễu chuyển đổi người học duy nhất (S1→S5)
              </h2>
              <p className="mt-0.5 text-xs text-[#6B7280]">
                Cùng tập cohort phát sinh lượt thi trong kỳ lọc; bước S5 giữ N/A tới khi nối One Center CRM.
              </p>
            </div>
            {!isReadOnlyAuditor && (
              <Link
                href="/leads"
                className="inline-flex items-center gap-1 whitespace-nowrap text-xs font-semibold text-[#111827] hover:text-[#DA2527]"
              >
                <span>Mở Lead CRM</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            )}
          </div>

          <CohortFunnelChart
            steps={analytics.funnel}
            ariaLabel="Biểu đồ phễu chuyển đổi người học 5 bước"
          />
        </div>

        <div className="rounded-lg border border-[#E5E7EB] bg-white p-5 lg:col-span-6">
          <div className="mb-4 flex flex-wrap items-start justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-[#111827]">
                Xu hướng Lead mới định danh theo ngày
              </h2>
              <p className="mt-0.5 text-xs text-[#6B7280]">
                Khung ngày Asia/Ho_Chi_Minh (GMT+7); hiển thị Kỳ nền mới nếu kỳ trước bằng 0.
              </p>
            </div>

            <div
              role="group"
              aria-label="Chỉ số xu hướng Lead"
              className="inline-flex items-center gap-0.5 rounded-lg border border-[#E5E7EB] bg-[#FAFAFA] p-0.5"
            >
              <button
                type="button"
                aria-pressed={trendMode === 'new_leads'}
                onClick={() => setTrendMode('new_leads')}
                className={`rounded-md px-2.5 py-1 text-[11px] transition-colors ${
                  trendMode === 'new_leads'
                    ? 'bg-white font-semibold text-[#111827] ring-1 ring-[#E5E7EB]'
                    : 'font-medium text-[#6B7280] hover:text-[#111827]'
                }`}
              >
                Lead mới
              </button>
              <button
                type="button"
                aria-pressed={trendMode === 'eligible_leads'}
                onClick={() => setTrendMode('eligible_leads')}
                className={`rounded-md px-2.5 py-1 text-[11px] transition-colors ${
                  trendMode === 'eligible_leads'
                    ? 'bg-white font-semibold text-[#111827] ring-1 ring-[#E5E7EB]'
                    : 'font-medium text-[#6B7280] hover:text-[#111827]'
                }`}
              >
                Đủ điều kiện CRM
              </button>
            </div>
          </div>

          <TrendComparisonChart
            points={trendPoints}
            metricLabel={
              trendMode === 'new_leads' ? 'Lead mới định danh' : 'Lead đủ điều kiện tư vấn'
            }
            unitLabel="lead"
            ariaLabel="Biểu đồ xu hướng Lead mới theo ngày"
            showPreviousSeries={range !== 'all' && analytics.hasPreviousTrendData}
          />
        </div>
      </section>

      {/* Tier 2B — Lifecycle Groups (6/12) + Tier & 6 Independent Consent Metrics (6/12) */}
      <section
        aria-label="Phân nhóm vòng đời và trạng thái Consent"
        className="grid grid-cols-1 items-start gap-5 lg:grid-cols-12"
      >
        <div className="space-y-4 rounded-lg border border-[#E5E7EB] bg-white p-5 lg:col-span-6">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-[#111827]">
                Phân bố 5 nhóm Vòng đời khách hàng (Lead Lifecycle)
              </h2>
              <p className="mt-0.5 text-xs text-[#6B7280]">
                Hồ sơ thiếu dữ liệu tuổi hoặc định hướng được giữ minh bạch ở nhóm Chưa phân nhóm.
              </p>
            </div>
            {!isReadOnlyAuditor && (
              <Link
                href="/leads"
                className="inline-flex items-center gap-1 whitespace-nowrap text-xs font-semibold text-[#DA2527] hover:underline"
              >
                <span>Lọc theo nhóm</span>
                <ArrowRight className="h-3 w-3" aria-hidden="true" />
              </Link>
            )}
          </div>

          <DistributionBarChart
            items={lifecycleBars}
            ariaLabel="Biểu đồ phân bố 5 nhóm vòng đời khách hàng"
            emptyTitle="Chưa có Lead trong phân nhóm vòng đời"
          />

          <div className="border-t border-[#E5E7EB] pt-4">
            <h3 className="text-xs font-semibold text-[#111827]">
              Tín hiệu học thuật &amp; Nhu cầu nóng ({analytics.totalLeadSignalsCount})
            </h3>
            {analytics.leadSignals.length > 0 ? (
              <div className="mt-2.5 flex flex-wrap gap-2">
                {analytics.leadSignals.map((sig) => (
                  <span
                    key={sig.signalType}
                    className="inline-flex items-center gap-1.5 rounded-md border border-[#E5E7EB] bg-[#FAFAFA] px-2.5 py-1 text-xs text-[#374151] tabular-nums"
                  >
                    <span>{sig.label}</span>
                    <strong className="font-semibold text-[#111827]">{sig.count}</strong>
                  </span>
                ))}
              </div>
            ) : (
              <p className="mt-1.5 text-xs text-[#6B7280]">
                Chưa phát sinh tín hiệu học thuật hoặc đăng ký tư vấn nóng trong khung thời gian lọc.
              </p>
            )}
          </div>
        </div>

        <div className="space-y-4 rounded-lg border border-[#E5E7EB] bg-white p-5 lg:col-span-6">
          <div>
            <h2 className="text-sm font-semibold text-[#111827]">
              Phân tầng chất lượng &amp; 6 chỉ số Consent / Bảo vệ &lt;18
            </h2>
            <p className="mt-0.5 text-xs text-[#6B7280]">
              Tách biệt hoàn toàn Đồng ý học tập và Đồng ý tư vấn/tiếp thị, không gộp chung chỉ số.
            </p>
          </div>

          <DistributionBarChart
            items={tierBars}
            ariaLabel="Biểu đồ phân tầng chất lượng Lead"
            emptyTitle="Chưa có Lead để phân tầng"
          />

          {analytics.examTimelines.length > 0 && (
            <div className="border-t border-[#E5E7EB] pt-3.5">
              <p className="text-xs font-semibold text-[#111827]">Mốc thi dự kiến</p>
              <div className="mt-2 flex flex-wrap gap-2">
                {analytics.examTimelines.map((tl) => (
                  <span
                    key={tl.key}
                    className="inline-flex items-center gap-1.5 rounded-md border border-[#E5E7EB] bg-[#FAFAFA] px-2.5 py-1 text-xs text-[#374151] tabular-nums"
                  >
                    <span>{tl.label}</span>
                    <strong className="font-semibold text-[#111827]">
                      {tl.count}
                      {tl.pct !== null ? ` (${tl.pct}%)` : ''}
                    </strong>
                  </span>
                ))}
              </div>
            </div>
          )}

          <div className="grid grid-cols-2 gap-2.5 border-t border-[#E5E7EB] pt-4 sm:grid-cols-3">
            <div className="rounded-lg border border-[#E5E7EB] bg-[#FAFAFA] p-3">
              <p className="text-[11px] font-medium text-[#6B7280]">Đồng ý học tập</p>
              <p className="mt-1 text-lg font-semibold text-[#111827] tabular-nums">
                {analytics.educationConsentCount.toLocaleString('vi-VN')}
              </p>
            </div>
            <div className="rounded-lg border border-[#E5E7EB] bg-[#FAFAFA] p-3">
              <p className="text-[11px] font-medium text-[#6B7280]">Đồng ý tư vấn</p>
              <p className="mt-1 text-lg font-semibold text-[#111827] tabular-nums">
                {analytics.careerMarketingConsentCount.toLocaleString('vi-VN')}
              </p>
            </div>
            <div className="rounded-lg border border-[#E5E7EB] bg-[#FAFAFA] p-3">
              <p className="text-[11px] font-medium text-[#6B7280]">Thu hồi đồng ý</p>
              <p className="mt-1 text-lg font-semibold text-[#DA2527] tabular-nums">
                {analytics.careerConsentRevokedCount.toLocaleString('vi-VN')}
              </p>
            </div>
            <div className="rounded-lg border border-[#E5E7EB] bg-[#FAFAFA] p-3">
              <p className="text-[11px] font-medium text-[#6B7280]">Từ chối tiếp thị</p>
              <p className="mt-1 text-lg font-semibold text-[#111827] tabular-nums">
                {analytics.marketingOptOutCount.toLocaleString('vi-VN')}
              </p>
            </div>
            <div className="rounded-lg border border-[#E5E7EB] bg-[#FAFAFA] p-3">
              <p className="text-[11px] font-medium text-[#6B7280]">Chờ PH &lt;18</p>
              <p className="mt-1 text-lg font-semibold text-amber-700 tabular-nums">
                {analytics.under18PendingGuardianCount.toLocaleString('vi-VN')}
              </p>
            </div>
            <div className="rounded-lg border border-[#E5E7EB] bg-[#FAFAFA] p-3">
              <p className="text-[11px] font-medium text-[#6B7280]">PH đã xác nhận / 18+</p>
              <p className="mt-1 text-lg font-semibold text-emerald-700 tabular-nums">
                {analytics.guardianVerifiedOrAdultCount.toLocaleString('vi-VN')}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#E5E7EB] bg-white px-3 py-2 text-xs text-[#374151] tabular-nums">
            <span className="inline-flex items-center gap-1.5">
              <ShieldAlert className="h-3.5 w-3.5 text-[#6B7280]" aria-hidden="true" />
              <span>Tỷ lệ thu hồi / từ chối tiếp thị:</span>
            </span>
            <strong>
              {analytics.revocationOrOptOutRatePct !== null
                ? `${analytics.revocationOrOptOutRatePct}% (${analytics.revocationOrOptOutCount}/${analytics.totalLeads})`
                : 'N/A'}
            </strong>
          </div>
        </div>
      </section>

      {/* Tier 2C — Dual-Touch Organic vs Paid + Campaign Scorecard + 3-Tier CPL & Cost Ledger */}
      {analytics.attributionAndCost && (
        <>
          <GrowthAttributionPanels
            bundle={analytics.attributionAndCost}
            isReadOnlyAuditor={isReadOnlyAuditor}
          />
          <CostLedgerSection
            attributionAndCost={analytics.attributionAndCost}
            estimatedPipeline={analytics.estimatedPipeline ?? null}
            dataOrigin={dataOrigin}
            canManageCostLedger={canManageCostLedger}
            isReadOnlyAuditor={isReadOnlyAuditor}
            onMutated={onCostMutated}
          />
        </>
      )}

      {/* Tier 3 — Blocked / R2 Growth Metrics */}
      <section
        aria-label="Chỉ số tăng trưởng chờ tích hợp R2"
        className="rounded-lg border border-[#E5E7EB] bg-white p-5"
      >
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-[#111827]">
              Chỉ số Marketing &amp; Doanh thu chờ tích hợp ngoài (R2 / Phase 3)
            </h2>
            <p className="mt-0.5 text-xs text-[#6B7280]">
              Mọi chỉ số chưa có kết nối GA4 / One Center CRM / Event Tracking đều hiển thị N/A, tuyệt đối không dùng số ước lượng.
            </p>
          </div>
          <span className="inline-flex items-center gap-1 text-xs font-medium text-[#6B7280]">
            <Lock className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Ngoài phạm vi kết nối R1</span>
          </span>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {analytics.blockedR2Metrics.map((item) => (
            <div key={item.key} className="rounded-lg border border-[#E5E7EB] bg-[#FAFAFA] p-3.5">
              <div className="flex items-start justify-between gap-2">
                <p className="text-xs font-medium text-[#374151]">{item.label}</p>
                <span className="shrink-0 whitespace-nowrap rounded bg-white px-2 py-0.5 text-xs font-semibold text-[#6B7280] ring-1 ring-[#E5E7EB]">
                  {item.valueLabel}
                </span>
              </div>
              <div className="mt-2">
                <StatusBadge dot tone="neutral" label={item.statusLabel} />
              </div>
              <p className="mt-1.5 text-[11px] leading-relaxed text-[#6B7280]">{item.detail}</p>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
