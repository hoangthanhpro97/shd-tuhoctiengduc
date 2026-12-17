'use client';

import { ArrowRight, Download, Target } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import {
  buildExecutiveConsoleCsv,
  buildTrendSeriesCsv,
  triggerCsvDownload,
} from '../../lib/csv-export';
import type { DashboardDateRange, DashboardTabKey } from '../../lib/dashboard-analytics';
import type { AnyAdminRole } from '../../lib/roles';
import type { DashboardKpiData } from '../../lib/server/kpi-service';
import { StatusBadge } from '../ui';
import { CohortFunnelChart, TrendComparisonChart, type TrendPoint } from '../ui/charts';
import { DashboardActionCenterCard } from './DashboardActionCenterCard';
import { ExecutiveKpiCard } from './ExecutiveKpiCard';

export interface AdminOverviewWorkspaceProps {
  data: DashboardKpiData;
  range: DashboardDateRange;
  userRole?: AnyAdminRole;
  onSelectTab?: (tab: DashboardTabKey) => void;
  /** @deprecated Technical missing-results reconciliation lives on Academic tab (05. Học thuật). */
  onOpenMissingResults?: () => void;
}

type ExecutiveTrendMetric = 'learning_active' | 'leads' | 'attempts';

const TREND_METRIC_META: Record<
  ExecutiveTrendMetric,
  { buttonLabel: string; metricLabel: string; unitLabel: string }
> = {
  learning_active: {
    buttonLabel: 'Người học hoạt động',
    metricLabel: 'Người học hoạt động theo ngày',
    unitLabel: 'người',
  },
  leads: {
    buttonLabel: 'Lead',
    metricLabel: 'Lead định danh mới theo ngày',
    unitLabel: 'lead',
  },
  attempts: {
    buttonLabel: 'Lượt làm bài',
    metricLabel: 'Lượt làm bài thi theo ngày',
    unitLabel: 'lượt',
  },
};

const LIFECYCLE_CHIP_DOTS: Record<string, string> = {
  seed_under18: 'bg-sky-500',
  ausbildung_ready: 'bg-[#DA2527]',
  university_18b: 'bg-emerald-600',
  skilled_worker_18b: 'bg-[#111827]',
  general_referral: 'bg-amber-500',
};

/**
 * Executive Growth Console (`01. Tổng quan`) for `admin` and read-only `auditor`.
 * Structured in 4 business tiers:
 * - Tier 0: Compact 1-row Proposal V4.1 60-day benchmark progress bar + Global UTF-8 BOM CSV export.
 * - Tier 1: 6 Meta+Stripe style Business KPI cards with % vs previous, Sparkline, sub-line, and drill-down `>`.
 * - Tier 2 (8:4): Switchable Trend chart (`Learning Active / Lead / Attempts`) + chart CSV vs `Ưu tiên Kinh doanh hôm nay`.
 * - Tier 3 (6:6): Unique Cohort Funnel + 5 Lifecycle groups vs Top content/exams driving engagement & Lead.
 * Zero IT/metadata or infrastructure panels on Overview (moved to tabs 05/06/07).
 */
export function AdminOverviewWorkspace({
  data,
  range,
  userRole = 'admin',
  onSelectTab,
}: AdminOverviewWorkspaceProps) {
  const [trendMetric, setTrendMetric] = useState<ExecutiveTrendMetric>('learning_active');

  const learningActivePoints: TrendPoint[] = data.executive.learningActiveTrend.map((pt) => ({
    key: pt.dateKey,
    label: pt.label,
    fullLabel: pt.fullLabel,
    value: pt.learningActiveUsers,
    previousValue: pt.previousLearningActiveUsers,
  }));

  const leadPoints: TrendPoint[] = (data.growthAnalytics?.dailyTrend ?? []).map((pt) => ({
    key: pt.dateKey,
    label: pt.label,
    fullLabel: pt.fullLabel,
    value: pt.newLeads,
    previousValue: pt.previousNewLeads,
  }));

  const attemptPoints: TrendPoint[] = data.executive.learningTrend.map((pt) => ({
    key: pt.dateKey,
    label: pt.label,
    fullLabel: pt.fullLabel,
    value: pt.attempts,
    previousValue: pt.previousAttempts,
  }));

  const activeTrendPoints =
    trendMetric === 'learning_active'
      ? learningActivePoints
      : trendMetric === 'leads'
        ? leadPoints
        : attemptPoints;

  const showPreviousSeries =
    range !== 'all' &&
    (trendMetric === 'learning_active'
      ? data.executive.hasPreviousLearningActiveTrendData
      : trendMetric === 'leads'
        ? Boolean(data.growthAnalytics?.hasPreviousTrendData)
        : data.executive.hasPreviousTrendData);

  const trendMeta = TREND_METRIC_META[trendMetric];

  const visitorsSparkline = data.learnerAnalytics?.dailyTrend.map((pt) => pt.visitors);
  const learningActiveSparkline = data.executive.learningActiveTrend.map(
    (pt) => pt.learningActiveUsers,
  );
  const leadsSparkline = data.growthAnalytics?.dailyTrend.map((pt) => pt.newLeads);
  const eligibleLeadsSparkline = data.growthAnalytics?.dailyTrend.map((pt) => pt.eligibleLeads);
  const consentNetSparkline = data.executive.learningActiveTrend.map((pt) => pt.consentNet);

  const benchmarks = data.executive.proposalBenchmarks;
  const allBenchmarksOnTrack =
    benchmarks.length > 0 && benchmarks.every((item) => item.status === 'on_track');

  const learningActiveSub =
    data.executive.learningActiveUsers !== null
      ? `Mới: ${(data.executive.newLearningUsers ?? 0).toLocaleString('vi-VN')} · Quay lại: ${(data.executive.returningLearningUsers ?? 0).toLocaleString('vi-VN')}`
      : 'Chờ dữ liệu Learning Event';

  const visitorsSub = `${(data.learnerAnalytics?.multiDayVisitorsInPeriod ?? 0).toLocaleString('vi-VN')} quay lại nhiều ngày · ${data.academic.totalAttempts.toLocaleString('vi-VN')} lượt thi`;

  const leadSub = `Học → Lead: ${data.executive.learnToLeadRatePct !== null ? `${data.executive.learnToLeadRatePct}%` : 'N/A'} · OTP: ${(data.conversion?.phoneVerifiedCount ?? 0).toLocaleString('vi-VN')}`;

  const hotAndEligibleSub = `Hot: ${(data.conversion?.hotProgramLeads ?? 0).toLocaleString('vi-VN')} · Chờ xử lý: ${data.executive.eligiblePendingCount.toLocaleString('vi-VN')} · Chờ PH <18: ${(data.conversion?.under18PendingGuardianLeads ?? 0).toLocaleString('vi-VN')}`;

  const consentSub = `Cấp mới: +${data.executive.consentGrantedInRange.toLocaleString('vi-VN')} · Thu hồi: -${data.executive.consentRevokedInRange.toLocaleString('vi-VN')}`;

  const structuredLifecycleGroups = (data.advisorWorkspace?.lifecycleGroups ?? []).filter(
    (g) => g.key !== 'unclassified',
  );
  const unclassifiedLifecycleCount =
    data.advisorWorkspace?.lifecycleGroups.find((g) => g.key === 'unclassified')?.count ?? 0;

  function handleExportGlobalCsv() {
    const csv = buildExecutiveConsoleCsv(data, userRole);
    const dayTag = data.generatedAt.slice(0, 10);
    triggerCsvDownload(`shd-executive-overview-${range}-${dayTag}.csv`, csv);
  }

  function handleExportTrendCsv() {
    const csv = buildTrendSeriesCsv({
      metricTitle: trendMeta.metricLabel,
      actorRole: userRole,
      points: activeTrendPoints.map((pt) => ({
        dateKey: pt.key,
        fullLabel: pt.fullLabel,
        value: pt.value,
        previousValue: pt.previousValue,
      })),
    });
    const dayTag = data.generatedAt.slice(0, 10);
    triggerCsvDownload(`shd-trend-${trendMetric}-${range}-${dayTag}.csv`, csv);
  }

  const cplData = data.executive.cplAndPipeline;
  const formatCompactMoney = (val: number | null | undefined): string => {
    if (val === null || val === undefined || !Number.isFinite(val)) return 'N/A';
    if (val >= 1_000_000_000) return `${(val / 1_000_000_000).toFixed(2)} tỷ`;
    if (val >= 1_000_000) return `${(val / 1_000_000).toFixed(1)} tr`;
    if (val >= 1_000) return `${Math.round(val / 1_000).toLocaleString('vi-VN')}k đ`;
    return `${Math.round(val).toLocaleString('vi-VN')} đ`;
  };
  const card6HasData = Boolean(
    cplData &&
      (cplData.fullyLoadedCplVnd !== null ||
        cplData.totalCostVnd > 0 ||
        (cplData.estimatedPipelineVnd ?? 0) > 0),
  );
  const card6Value = cplData
    ? cplData.fullyLoadedCplVnd !== null
      ? formatCompactMoney(cplData.fullyLoadedCplVnd)
      : cplData.totalCostVnd > 0
        ? formatCompactMoney(cplData.totalCostVnd)
        : 'N/A'
    : 'N/A';
  const card6SubLabel = cplData
    ? `Media CPL: ${formatCompactMoney(cplData.mediaCplVnd)} · Blended: ${formatCompactMoney(cplData.blendedCplVnd)} · Pipeline Ước tính nội bộ: ${formatCompactMoney(cplData.estimatedPipelineVnd)} (${cplData.organicLeadsCount} Tự nhiên / ${cplData.paidLeadsCount} Paid)`
    : 'Chưa phát sinh dữ liệu Sổ chi phí · Mở tab 02. Tăng trưởng để nhập chi phí';

  return (
    <div className="space-y-5">
      {/* Tầng 0 — Compact 1-row Proposal V4.1 60-day Targets Bar + Global Export CSV */}
      <section
        aria-label="Mục tiêu Proposal V4.1 (60 ngày)"
        className="flex flex-wrap items-center justify-between gap-2.5 rounded-lg border border-[#E5E7EB] bg-white px-3.5 py-2 xl:flex-nowrap"
      >
        <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-1.5">
          <div className="flex items-center gap-1.5 whitespace-nowrap">
            <Target className="h-3.5 w-3.5 shrink-0 text-[#DA2527]" aria-hidden="true" />
            <span className="text-xs font-semibold text-[#111827]">
              Mục tiêu Proposal V4.1 (60 ngày)
            </span>
            <StatusBadge
              dot
              tone={allBenchmarksOnTrack ? 'success' : 'warning'}
              label={allBenchmarksOnTrack ? 'Đạt chuẩn' : 'Cần đẩy mạnh'}
              className="whitespace-nowrap"
            />
          </div>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs tabular-nums">
            {benchmarks.map((bm) => (
              <div key={bm.key} className="flex items-center gap-1.5 whitespace-nowrap">
                <span className="text-[11px] font-medium text-[#6B7280]">{bm.label}</span>
                <span className="text-xs font-semibold text-[#111827]">
                  {bm.current !== null ? bm.current.toLocaleString('vi-VN') : 'N/A'}/
                  {bm.target.toLocaleString('vi-VN')}
                </span>
                <div
                  className="hidden h-1.5 w-12 overflow-hidden rounded-full bg-slate-100 lg:block"
                  aria-hidden="true"
                >
                  <div
                    className={`h-full rounded-full ${
                      bm.status === 'on_track' ? 'bg-emerald-600' : 'bg-[#DA2527]'
                    }`}
                    style={{ width: `${Math.min(100, Math.max(0, bm.pct))}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>

        <button
          type="button"
          onClick={handleExportGlobalCsv}
          className="inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-[#E5E7EB] bg-[#FAFAFA] px-3 text-xs font-semibold text-[#111827] transition-colors hover:border-[#DA2527] hover:bg-white hover:text-[#DA2527]"
        >
          <Download className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Xuất CSV</span>
        </button>
      </section>

      {/* Tầng 1 — 6 Meta+Stripe Business KPI Cards */}
      <section aria-label="6 chỉ số điều hành kinh doanh trọng yếu">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
          <ExecutiveKpiCard
            title="Khách truy cập duy nhất"
            value={data.executive.uniqueVisitors ?? 'N/A'}
            isNa={data.executive.uniqueVisitors === null}
            comparison={data.executive.uniqueVisitorsComparison}
            sparklineValues={visitorsSparkline}
            subLabel={visitorsSub}
            onDrillDown={onSelectTab ? () => onSelectTab('learners') : undefined}
            drillDownLabel="Xem chi tiết Khách truy cập ở tab 03. Học viên"
            tooltipText="Số lượng khách truy cập duy nhất (Unique Visitors) trên nền tảng Web tự học trong kỳ lọc, kèm số quay lại nhiều ngày và tổng lượt thi."
          />

          <ExecutiveKpiCard
            title="Người học hoạt động (Learning Active)"
            value={data.executive.learningActiveUsers ?? 'N/A'}
            isNa={data.executive.learningActiveUsers === null}
            comparison={data.executive.learningActiveComparison}
            sparklineValues={learningActiveSparkline}
            subLabel={learningActiveSub}
            onDrillDown={onSelectTab ? () => onSelectTab('engagement') : undefined}
            drillDownLabel="Xem chi tiết Người học hoạt động ở tab 04. Hành vi học"
            tooltipText="Chỉ đếm người học phát sinh sự kiện học/thi thật (lesson_*, diktat_completed, audio_played, exam_*, ...), loại bỏ lượt bấm CTA/mở trang. Phân rã người mới vs quay lại."
          />

          <ExecutiveKpiCard
            title="Lead định danh"
            value={data.conversion?.totalLeads ?? 0}
            comparison={data.executive.totalLeadsComparison}
            sparklineValues={leadsSparkline}
            subLabel={leadSub}
            drillDownHref="/leads"
            drillDownLabel="Mở danh sách Lead định danh"
            tooltipText="Tổng số Lead định danh thật (loại trừ dữ liệu mẫu Demo), kèm tỷ lệ chuyển đổi Học -> Lead và số Lead đã xác thực SĐT OTP."
          />

          <ExecutiveKpiCard
            title="Lead đủ ĐK & Hot Lead"
            value={data.conversion?.eligibleForCrmCount ?? 0}
            comparison={data.executive.eligibleLeadsComparison}
            sparklineValues={eligibleLeadsSparkline}
            subLabel={hotAndEligibleSub}
            drillDownHref={
              (data.conversion?.hotProgramLeads ?? 0) > 0
                ? '/leads?tier=hot'
                : '/leads?consentStatus=granted'
            }
            drillDownLabel="Mở Lead đủ điều kiện và Hot Lead"
            tooltipText="Lead đạt đủ cả 3 điều kiện (SĐT OTP + Consent tư vấn shd_career + 18+ hoặc Phụ huynh duyệt), phân rã số Hot Lead, chờ xử lý và chờ PH <18."
          />

          <ExecutiveKpiCard
            title="Tài sản Consent ròng"
            value={
              data.executive.netConsentAsset > 0
                ? `+${data.executive.netConsentAsset.toLocaleString('vi-VN')}`
                : data.executive.netConsentAsset.toLocaleString('vi-VN')
            }
            comparison={data.executive.netConsentComparison}
            sparklineValues={consentNetSparkline}
            subLabel={consentSub}
            drillDownHref="/leads?consentStatus=granted"
            drillDownLabel="Kiểm tra trạng thái Consent trên Lead CRM"
            tooltipText="Biến động tài sản đồng ý tư vấn (shd_career) ròng trong kỳ: số hồ sơ cấp mới trừ số hồ sơ thu hồi hoặc bật chặn tiếp thị."
          />

          <ExecutiveKpiCard
            title="Hiệu quả Chi phí & Pipeline"
            value={card6Value}
            isNa={!card6HasData}
            subLabel={card6SubLabel}
            onDrillDown={onSelectTab ? () => onSelectTab('growth') : undefined}
            drillDownLabel="Mở Sổ chi phí 3 tầng CPL & Pipeline ở tab 02. Tăng trưởng"
            tooltipText="Fully-Loaded CPL toàn phần, đối chiếu Media CPL / Blended CPL, tách Tự nhiên vs Paid và Giá trị Pipeline (Ước tính nội bộ, không đồng nhất doanh thu chốt One Center CRM)."
          />
        </div>
      </section>

      {data.executive.pqlOverview && (
        <section
          aria-label="Tổng quan Tài sản Dữ liệu và PQL tự động"
          className="rounded-lg border border-[#E5E7EB] bg-white px-4 py-3.5"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3 text-xs">
              <span className="font-semibold text-[#111827]">
                Tài sản Dữ liệu &amp; PQL tự động:
              </span>
              <span className="rounded border border-[#E5E7EB] bg-[#FAFAFA] px-2 py-0.5 font-semibold text-[#111827] tabular-nums">
                Độ giàu 4 lớp TB: {data.executive.pqlOverview.avgRichnessPercent ?? 0}% (Đủ 4/4:{' '}
                {data.executive.pqlOverview.full4LayerRatePct ?? 0}%)
              </span>
              <span className="rounded border border-rose-200 bg-rose-50 px-2 py-0.5 font-semibold text-[#DA2527] tabular-nums">
                Hot PQL: {data.executive.pqlOverview.hotPqlCount}
              </span>
              {data.executive.pqlOverview.segments.map((seg) => (
                <Link
                  key={seg.key}
                  href={`/leads?pqlSegment=${seg.key}`}
                  className="rounded border border-[#E5E7EB] bg-white px-2 py-0.5 text-[11px] font-medium text-[#374151] hover:border-[#DA2527] hover:text-[#DA2527] tabular-nums"
                >
                  {seg.label}: <strong>{seg.count}</strong>
                </Link>
              ))}
            </div>
            {onSelectTab && (
              <button
                type="button"
                onClick={() => onSelectTab('learners')}
                className="inline-flex items-center gap-1 whitespace-nowrap text-xs font-semibold text-[#DA2527] hover:underline"
              >
                <span>Phân tích 4 lớp &amp; PQL</span>
                <ArrowRight className="h-3 w-3" aria-hidden="true" />
              </button>
            )}
          </div>
        </section>
      )}

      {/* Tầng 2 (8 : 4) — Switchable TrendComparisonChart + Chart CSV (Left) & Ưu tiên Kinh doanh hôm nay (Right) */}
      <section
        aria-label="Xu hướng tăng trưởng và ưu tiên kinh doanh hôm nay"
        className="grid grid-cols-1 items-start gap-5 lg:grid-cols-12"
      >
        <div className="rounded-lg border border-[#E5E7EB] bg-white p-5 lg:col-span-8">
          <div className="mb-4 flex flex-wrap items-start justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-[#111827]">
                Xu hướng Tăng trưởng &amp; Học tập
              </h2>
              <p className="mt-0.5 text-xs text-[#6B7280]">{data.executive.trendGranularityNote}</p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div
                role="group"
                aria-label="Chỉ số vẽ xu hướng kinh doanh"
                className="inline-flex flex-wrap items-center gap-0.5 rounded-lg border border-[#E5E7EB] bg-[#FAFAFA] p-0.5"
              >
                {(['learning_active', 'leads', 'attempts'] as const).map((key) => {
                  const selected = trendMetric === key;
                  return (
                    <button
                      key={key}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => setTrendMetric(key)}
                      className={`rounded-md px-2.5 py-1 text-[11px] transition-colors ${
                        selected
                          ? 'bg-white font-semibold text-[#111827] ring-1 ring-[#E5E7EB]'
                          : 'font-medium text-[#6B7280] hover:text-[#111827]'
                      }`}
                    >
                      {TREND_METRIC_META[key].buttonLabel}
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                aria-label="Xuất CSV xu hướng"
                onClick={handleExportTrendCsv}
                className="inline-flex h-7 items-center gap-1 whitespace-nowrap rounded-md border border-[#E5E7EB] bg-white px-2.5 text-[11px] font-semibold text-[#374151] transition-colors hover:border-[#DA2527] hover:text-[#DA2527]"
              >
                <Download className="h-3 w-3" aria-hidden="true" />
                <span>Xuất CSV</span>
              </button>
            </div>
          </div>

          <TrendComparisonChart
            points={activeTrendPoints}
            metricLabel={trendMeta.metricLabel}
            unitLabel={trendMeta.unitLabel}
            ariaLabel={`Biểu đồ ${trendMeta.metricLabel}`}
            showPreviousSeries={showPreviousSeries}
          />
        </div>

        <DashboardActionCenterCard
          title="Ưu tiên Kinh doanh hôm nay"
          subtitle="Chỉ giữ đầu việc tăng trưởng và tuân thủ, tách sạch tác vụ IT/học liệu sang tab chuyên môn."
          items={data.executive.actionItems}
          onOpenMissingResults={() => undefined}
          className="lg:col-span-4"
        />
      </section>

      {/* Tầng 3 (6 : 6) — Unique Cohort Funnel + 5 Lifecycle Groups (Left) & Top Engaging Content (Right) */}
      <section
        aria-label="Phễu chuyển đổi Cohort và nội dung kéo tương tác"
        className="grid grid-cols-1 items-start gap-5 lg:grid-cols-12"
      >
        <div className="rounded-lg border border-[#E5E7EB] bg-white p-5 lg:col-span-6">
          <div className="mb-4 flex flex-wrap items-start justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-[#111827]">
                Phễu chuyển đổi Unique Cohort
              </h2>
              <p className="mt-0.5 text-xs text-[#6B7280]">
                Tính trên người học duy nhất cùng khung thời gian và chuẩn thi; loại trừ dữ liệu mẫu Demo.
              </p>
            </div>
            <Link
              href="/leads"
              className="inline-flex items-center gap-1 whitespace-nowrap text-xs font-semibold text-[#111827] hover:text-[#DA2527]"
            >
              <span>Chi tiết Lead</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>

          <CohortFunnelChart
            ariaLabel="Phễu chuyển đổi Unique Cohort"
            steps={(data.conversion?.funnel ?? []).slice(0, 4)}
          />

          <div className="mt-4 border-t border-[#E5E7EB] pt-3.5">
            <div className="mb-2 flex items-center justify-between gap-2">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[#6B7280]">
                Cơ cấu 5 nhóm Vòng đời
              </p>
              {unclassifiedLifecycleCount > 0 && (
                <Link
                  href="/leads?lifecycleGroup=unclassified"
                  className="text-[11px] font-medium text-[#6B7280] hover:text-[#DA2527] tabular-nums"
                >
                  {unclassifiedLifecycleCount} chưa phân nhóm
                </Link>
              )}
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {structuredLifecycleGroups.map((grp) => (
                <Link
                  key={grp.key}
                  href={`/leads?lifecycleGroup=${grp.key}`}
                  className="flex items-center justify-between gap-2 rounded-md border border-[#E5E7EB] bg-[#FAFAFA] px-2.5 py-1.5 text-xs transition-colors hover:border-[#DA2527] hover:bg-white"
                >
                  <span className="inline-flex min-w-0 items-center gap-1.5 text-[#374151]">
                    <span
                      className={`h-2 w-2 shrink-0 rounded-full ${LIFECYCLE_CHIP_DOTS[grp.key] ?? 'bg-slate-400'}`}
                      aria-hidden="true"
                    />
                    <span className="truncate">{grp.label}</span>
                  </span>
                  <span className="shrink-0 font-semibold text-[#111827] tabular-nums">
                    {grp.count.toLocaleString('vi-VN')}
                  </span>
                </Link>
              ))}
            </div>
          </div>
        </div>

        <div className="rounded-lg border border-[#E5E7EB] bg-white p-5 lg:col-span-6">
          <div className="mb-4 flex flex-wrap items-start justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-[#111827]">
                Top nội dung/đề thi kéo tương tác &amp; Lead
              </h2>
              <p className="mt-0.5 text-xs text-[#6B7280]">
                Xếp hạng bộ đề và bài học có tương tác cao và tỷ lệ chuyển đổi về hồ sơ Lead.
              </p>
            </div>
            {onSelectTab ? (
              <button
                type="button"
                onClick={() => onSelectTab('content')}
                className="inline-flex items-center gap-1 whitespace-nowrap text-xs font-semibold text-[#111827] hover:text-[#DA2527]"
              >
                <span>Xem chi tiết</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            ) : (
              <Link
                href="/exams"
                className="inline-flex items-center gap-1 whitespace-nowrap text-xs font-semibold text-[#111827] hover:text-[#DA2527]"
              >
                <span>Xem chi tiết</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            )}
          </div>

          {data.executive.topEngagingContent.length === 0 ? (
            <div className="rounded-lg border border-dashed border-[#E5E7EB] bg-[#FAFAFA] px-4 py-8 text-center">
              <p className="text-xs font-medium text-[#374151]">
                Chưa phát sinh lượt tương tác nội dung trong kỳ lọc
              </p>
              <p className="mt-1 text-[11px] text-[#6B7280]">
                Thử mở rộng khung thời gian sang Toàn thời gian hoặc kiểm tra tab 06. Học liệu.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-[#E5E7EB]">
              {data.executive.topEngagingContent.map((item) => (
                <div
                  key={item.key}
                  className="flex flex-wrap items-center justify-between gap-2 py-2.5 first:pt-0 last:pb-0 text-xs"
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-semibold text-[#111827]">{item.title}</p>
                    <p className="mt-0.5 truncate text-[11px] text-[#6B7280]">
                      {item.categoryLabel} · <span className="font-mono">{item.slug}</span>
                    </p>
                  </div>

                  <div className="flex shrink-0 items-center gap-2 tabular-nums">
                    <span className="rounded bg-[#FAFAFA] px-2 py-0.5 text-[11px] font-medium text-[#374151] ring-1 ring-[#E5E7EB]">
                      {item.interactionsCount.toLocaleString('vi-VN')} tương tác
                    </span>
                    {item.leadsCount !== null && (
                      <span
                        className={`rounded px-2 py-0.5 text-[11px] font-semibold ${
                          item.leadsCount > 0
                            ? 'bg-emerald-50 text-emerald-800 ring-1 ring-emerald-200'
                            : 'bg-slate-50 text-[#6B7280] ring-1 ring-[#E5E7EB]'
                        }`}
                      >
                        {item.leadsCount.toLocaleString('vi-VN')} Lead
                        {item.conversionRatePct !== null ? ` (${item.conversionRatePct}%)` : ''}
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
