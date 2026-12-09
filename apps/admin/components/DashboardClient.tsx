'use client';

import { ArrowRight, ClipboardCheck, RefreshCw, TrendingUp } from 'lucide-react';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import {
  getVisibleDashboardTabs,
  type DashboardDateRange,
  type DashboardExamStandard,
  type DashboardTabKey,
} from '../lib/dashboard-analytics';
import { hasPermission } from '../lib/permissions';
import { normalizeAdminRole, type AdminUser } from '../lib/roles';
import type { DashboardKpiData, ExecutiveActionItem } from '../lib/server/kpi-service';
import { DashboardSecondaryTabPanel } from './dashboard/DashboardPreviewTabs';
import { ExecutiveKpiCard } from './dashboard/ExecutiveKpiCard';
import { MissingResultsDrawer } from './dashboard/MissingResultsDrawer';
import { ErrorBanner, LoadingSkeleton, StatusBadge } from './ui';
import {
  CohortFunnelChart,
  DistributionBarChart,
  DONUT_PALETTE,
  DonutChart,
  TrendComparisonChart,
  type TrendPoint,
} from './ui/charts';

const RANGE_OPTIONS: ReadonlyArray<{ value: DashboardDateRange; label: string }> = [
  { value: '7d', label: '7 ngày' },
  { value: '30d', label: '30 ngày' },
  { value: '90d', label: '90 ngày' },
  { value: 'all', label: 'Toàn thời gian' },
];

const ACTION_DOT_CLASSES: Record<ExecutiveActionItem['tone'], string> = {
  danger: 'bg-[#DA2527]',
  warning: 'bg-amber-500',
  info: 'bg-sky-500',
  success: 'bg-emerald-500',
};

function formatVnTimestamp(iso: string): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return iso;
  return dt.toLocaleString('vi-VN', {
    timeZone: 'Asia/Ho_Chi_Minh',
    dateStyle: 'short',
    timeStyle: 'short',
  });
}

export function DashboardClient({
  data: initialData,
  user,
  initialTab = 'overview',
}: {
  data: DashboardKpiData;
  user: AdminUser;
  initialTab?: DashboardTabKey;
}) {
  const [data, setData] = useState<DashboardKpiData>(initialData);
  const [range, setRange] = useState<DashboardDateRange>(initialData.filters.range);
  const [standard, setStandard] = useState<DashboardExamStandard>(initialData.filters.standard);
  const [activeTab, setActiveTab] = useState<DashboardTabKey>(initialTab);
  const [trendMetric, setTrendMetric] = useState<'attempts' | 'uniqueStarters'>('attempts');
  const [missingDrawerOpen, setMissingDrawerOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const canonicalRole = normalizeAdminRole(user.role);
  const canViewLeads = hasPermission(user.role, 'leads:read');
  const isTeacher = canonicalRole === 'teacher';
  const visibleTabs = useMemo(() => getVisibleDashboardTabs(user.role), [user.role]);

  async function fetchFilteredDashboard(
    nextRange: DashboardDateRange,
    nextStandard: DashboardExamStandard,
  ) {
    setRange(nextRange);
    setStandard(nextStandard);
    setLoading(true);
    setErrorMsg(null);
    try {
      const qs = new URLSearchParams({ range: nextRange, standard: nextStandard });
      const res = await fetch(`/api/v1/dashboard?${qs.toString()}`, { cache: 'no-store' });
      const payload = (await res.json().catch(() => null)) as
        | (DashboardKpiData & { detail?: string })
        | null;
      if (!res.ok || !payload || !payload.academic || !payload.executive) {
        throw new Error(payload?.detail ?? 'Không thể tải dữ liệu bảng điều khiển.');
      }
      setData(payload);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Lỗi kết nối máy chủ.');
    } finally {
      setLoading(false);
    }
  }

  function handleTabChange(nextTab: DashboardTabKey) {
    setActiveTab(nextTab);
    if (typeof window !== 'undefined') {
      const nextUrl = new URL(window.location.href);
      if (nextTab === 'overview') {
        nextUrl.searchParams.delete('tab');
      } else {
        nextUrl.searchParams.set('tab', nextTab);
      }
      window.history.replaceState(null, '', nextUrl.toString());
    }
  }

  const trendPoints: TrendPoint[] = useMemo(
    () =>
      data.executive.learningTrend.map((pt) => ({
        key: pt.dateKey,
        label: pt.label,
        fullLabel: pt.fullLabel,
        value: trendMetric === 'attempts' ? pt.attempts : pt.uniqueStarters,
        previousValue:
          trendMetric === 'attempts' ? pt.previousAttempts : pt.previousUniqueStarters,
      })),
    [data.executive.learningTrend, trendMetric],
  );

  const attemptSparkline = useMemo(
    () => data.executive.learningTrend.map((pt) => pt.attempts),
    [data.executive.learningTrend],
  );

  const starterSparkline = useMemo(
    () => data.executive.learningTrend.map((pt) => pt.uniqueStarters),
    [data.executive.learningTrend],
  );

  const donutSlices = useMemo(
    () =>
      data.academic.distribution.map((item, idx) => ({
        key: `${item.standardCode}-${item.levelCode}`,
        label: item.label,
        value: item.attempts,
        subLabel: `${item.publishedExams} đề xuất bản`,
        color: DONUT_PALETTE[idx % DONUT_PALETTE.length]!,
      })),
    [data.academic.distribution],
  );

  const readiness = data.executive.dataReadiness;
  const readinessSegments = [
    {
      key: 'available',
      label: 'khả dụng',
      count: readiness.available,
      pct: Math.round((readiness.available / readiness.total) * 1000) / 10,
      barClass: 'bg-emerald-600',
      dotClass: 'bg-emerald-600',
    },
    {
      key: 'partial',
      label: 'một phần',
      count: readiness.partial,
      pct: Math.round((readiness.partial / readiness.total) * 1000) / 10,
      barClass: 'bg-amber-500',
      dotClass: 'bg-amber-500',
    },
    {
      key: 'need_tracking',
      label: 'cần tracking',
      count: readiness.needTracking,
      pct: Math.round((readiness.needTracking / readiness.total) * 1000) / 10,
      barClass: 'bg-sky-500',
      dotClass: 'bg-sky-500',
    },
    {
      key: 'blocked',
      label: 'chờ tích hợp',
      count: readiness.blocked,
      pct: Math.round((readiness.blocked / readiness.total) * 1000) / 10,
      barClass: 'bg-slate-400',
      dotClass: 'bg-slate-400',
    },
  ];

  const completionSub =
    data.academic.totalAttempts > 0
      ? `${data.academic.completionRatePct ?? 'N/A'}% hoàn thành · ${data.academic.completedAttempts}/${data.academic.totalAttempts} lượt`
      : 'Chưa có lượt thi trong kỳ';

  const gradedSub =
    data.academic.averageScorePct !== null
      ? `ĐTB Full Test: ${data.academic.averageScorePct}%`
      : data.academic.skillOnly.gradedCount > 0
        ? `ĐTB Kỹ năng: ${data.academic.skillOnly.averageScorePct ?? 'N/A'}%`
        : 'Chưa có lượt chấm hoàn chỉnh';

  return (
    <div className="space-y-5">
      {/* A. Compact Header + Controls + 7-Tab Bar */}
      <header className="space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-[#111827]">
              Tổng quan hoạt động
            </h1>
            <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-[#6B7280]">
              <span>Learning Intelligence · SHD Tự Học Tiếng Đức</span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">
                Cập nhật {formatVnTimestamp(data.generatedAt)} (GMT+7)
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge
              dot
              tone={data.operations.runtime.stage === 'production' ? 'success' : 'warning'}
              label={
                data.operations.runtime.stage === 'production'
                  ? 'Dữ liệu vận hành chính thức'
                  : 'Dữ liệu thực tách riêng mẫu Demo'
              }
            />

            {isTeacher ? (
              <Link
                href="/exams/reviews"
                className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#DA2527] px-3.5 text-xs font-semibold text-white transition-colors hover:bg-[#b81e20]"
              >
                <ClipboardCheck className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Mở hàng đợi duyệt đề</span>
              </Link>
            ) : (
              canViewLeads && (
                <Link
                  href="/leads"
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#DA2527] px-3.5 text-xs font-semibold text-white transition-colors hover:bg-[#b81e20]"
                >
                  <TrendingUp className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Mở Lead CRM</span>
                </Link>
              )
            )}
          </div>
        </div>

        {/* Date Range Pills + Standard Select + Refresh */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-lg border border-[#E5E7EB] bg-white px-3 py-2">
          <div className="flex flex-wrap items-center gap-2">
            <div
              role="group"
              aria-label="Khung thời gian phân tích"
              className="inline-flex flex-wrap items-center gap-0.5 rounded-lg border border-[#E5E7EB] bg-[#FAFAFA] p-0.5"
            >
              {RANGE_OPTIONS.map((opt) => {
                const selected = range === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    aria-pressed={selected}
                    disabled={loading}
                    onClick={() => void fetchFilteredDashboard(opt.value, standard)}
                    className={`rounded-md px-2.5 py-1 text-xs transition-colors ${
                      selected
                        ? 'bg-white font-semibold text-[#111827] ring-1 ring-[#E5E7EB]'
                        : 'font-medium text-[#6B7280] hover:text-[#111827]'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>

            <label className="inline-flex items-center text-xs">
              <span className="sr-only">Lọc theo chuẩn khảo thí</span>
              <select
                aria-label="Chuẩn khảo thí"
                value={standard}
                disabled={loading}
                onChange={(e) =>
                  void fetchFilteredDashboard(range, e.target.value as DashboardExamStandard)
                }
                className="h-8 rounded-lg border border-[#E5E7EB] bg-[#FAFAFA] px-2.5 text-xs font-medium text-[#374151] outline-none transition-colors hover:bg-white focus:border-[#DA2527]"
              >
                <option value="all">Tất cả chuẩn thi</option>
                {data.academic.availableStandards.length > 0 ? (
                  data.academic.availableStandards.map((st) => (
                    <option key={st.code} value={st.code === 'oesd' ? 'osd' : st.code}>
                      Chuẩn {st.name}
                    </option>
                  ))
                ) : (
                  <>
                    <option value="osd">Chuẩn ÖSD</option>
                    <option value="goethe">Chuẩn Goethe</option>
                  </>
                )}
              </select>
            </label>
          </div>

          <button
            type="button"
            disabled={loading}
            onClick={() => void fetchFilteredDashboard(range, standard)}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#E5E7EB] bg-white px-2.5 text-xs font-medium text-[#374151] transition-colors hover:bg-[#FAFAFA] hover:text-[#111827] disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 text-[#6B7280] ${loading ? 'animate-spin' : ''}`} />
            <span>Làm mới</span>
          </button>
        </div>

        {/* 7-Tab Navigation Underline Strip */}
        <nav
          aria-label="Phân khu bảng điều khiển"
          className="flex items-center gap-1 overflow-x-auto border-b border-[#E5E7EB]"
        >
          {visibleTabs.map((tab) => {
            const active = activeTab === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => handleTabChange(tab.key)}
                className={`relative shrink-0 whitespace-nowrap border-b-2 px-3 py-2 text-xs transition-colors ${
                  active
                    ? 'border-[#DA2527] font-semibold text-[#111827]'
                    : 'border-transparent font-medium text-[#6B7280] hover:text-[#111827]'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </nav>
      </header>

      {errorMsg && (
        <ErrorBanner
          message={errorMsg}
          onRetry={() => void fetchFilteredDashboard(range, standard)}
        />
      )}

      {loading ? (
        <LoadingSkeleton lines={6} />
      ) : activeTab !== 'overview' ? (
        <DashboardSecondaryTabPanel
          tab={activeTab}
          data={data}
          isTeacher={isTeacher}
          onOpenMissingResults={() => setMissingDrawerOpen(true)}
        />
      ) : (
        <div className="space-y-5">
          {/* B. Tier 1 — 6 Executive KPI Cards */}
          <section aria-label="6 chỉ số điều hành trọng yếu">
            <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
              <ExecutiveKpiCard
                title="Người bắt đầu thi"
                value={data.executive.uniqueStarters}
                subLabel="Người dùng duy nhất (phiên thi)"
                comparison={data.executive.uniqueStartersComparison}
                sparklineValues={starterSparkline}
                tooltipText="Số người học duy nhất có phát sinh lượt thi trong kỳ lọc (đối chiếu cả visitor ẩn danh và tài khoản định danh). Chưa bao gồm lượt chỉ đọc bài học ở Phase 1."
              />

              <ExecutiveKpiCard
                title="Lượt thi"
                value={data.academic.totalAttempts}
                subLabel={`Full Test: ${data.academic.fullTest.totalAttempts} · Kỹ năng: ${data.academic.skillOnly.totalAttempts}`}
                comparison={data.executive.attemptsComparison}
                sparklineValues={attemptSparkline}
                tooltipText="Tổng số lượt bắt đầu làm bài thi (tính theo từng lượt) bao gồm Full Test và Luyện kỹ năng đơn trong khung thời gian GMT+7."
              />

              <ExecutiveKpiCard
                title="Đã nộp bài"
                value={data.academic.completedAttempts}
                subLabel={completionSub}
                comparison={data.executive.submittedComparison}
                tooltipText="Số lượt thi đã chuyển trạng thái nộp bài hoặc đã chấm điểm; tỷ lệ % tính trên tổng lượt thi cùng kỳ."
              />

              <ExecutiveKpiCard
                title="Đã chấm điểm"
                value={data.academic.gradedCount}
                subLabel={gradedSub}
                comparison={data.executive.gradedComparison}
                warningActionLabel={
                  data.executive.submittedMissingResultCountInRange > 0
                    ? `Cần đối soát ${data.executive.submittedMissingResultCountInRange} lượt`
                    : null
                }
                onWarningAction={
                  data.executive.missingResultAttempts.length > 0
                    ? () => setMissingDrawerOpen(true)
                    : undefined
                }
                tooltipText="Số lượt thi đã sinh bản ghi điểm chính thức. Cảnh báo màu hổ phách xuất hiện khi tồn tại lượt đã nộp nhưng thiếu kết quả."
              />

              {canViewLeads && data.conversion ? (
                <ExecutiveKpiCard
                  title="Lead đủ điều kiện"
                  value={data.conversion.eligibleForCrmCount}
                  subLabel={`Trên ${data.conversion.totalLeads} Lead thật (Consent + PH)`}
                  comparison={data.executive.eligibleLeadsComparison}
                  tooltipText="Lead đã xác thực SĐT, có Consent tư vấn lộ trình còn hiệu lực (không gộp Consent học tập) và đủ 18+ hoặc đã có xác nhận phụ huynh."
                />
              ) : (
                <ExecutiveKpiCard
                  title="Đề chờ kiểm duyệt"
                  value={data.executive.contentHealth.pendingDrafts}
                  subLabel={`${data.executive.contentHealth.stalePendingOver48h} bản nháp chờ quá 48 giờ`}
                  tooltipText="Tổng số bản nháp đề thi đang soạn thảo, đã kiểm tra AI hoặc chờ Admin xuất bản trong quy trình 4 bước."
                />
              )}

              <ExecutiveKpiCard
                title="Đề đã xuất bản"
                value={data.executive.publishedExamsCount}
                subLabel={`Lộ trình mục tiêu: ${data.executive.publishedExamsCount}/${data.executive.contentHealth.targetExamsProposal} đề`}
                tooltipText="Tổng số bộ đề thi đang có phiên bản phát hành chính thức trên Web tự học theo bộ lọc chuẩn thi hiện tại."
              />
            </div>
          </section>

          {/* C. Tier 2 — Analytics Grid (8/12 Trend + 4/12 Certificate Donut) */}
          <section
            aria-label="Biểu đồ xu hướng và phân bố chứng chỉ"
            className="grid grid-cols-1 items-start gap-5 lg:grid-cols-12"
          >
            <div className="rounded-lg border border-[#E5E7EB] bg-white p-5 lg:col-span-8">
              <div className="mb-4 flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h2 className="text-sm font-semibold text-[#111827]">Xu hướng học tập</h2>
                  <p className="mt-0.5 text-xs text-[#6B7280]">
                    {data.executive.trendGranularityNote}
                  </p>
                </div>

                <div
                  role="group"
                  aria-label="Chỉ số vẽ xu hướng"
                  className="inline-flex items-center gap-0.5 rounded-lg border border-[#E5E7EB] bg-[#FAFAFA] p-0.5"
                >
                  <button
                    type="button"
                    aria-pressed={trendMetric === 'attempts'}
                    onClick={() => setTrendMetric('attempts')}
                    className={`rounded-md px-2.5 py-1 text-[11px] transition-colors ${
                      trendMetric === 'attempts'
                        ? 'bg-white font-semibold text-[#111827] ring-1 ring-[#E5E7EB]'
                        : 'font-medium text-[#6B7280] hover:text-[#111827]'
                    }`}
                  >
                    Lượt thi
                  </button>
                  <button
                    type="button"
                    aria-pressed={trendMetric === 'uniqueStarters'}
                    onClick={() => setTrendMetric('uniqueStarters')}
                    className={`rounded-md px-2.5 py-1 text-[11px] transition-colors ${
                      trendMetric === 'uniqueStarters'
                        ? 'bg-white font-semibold text-[#111827] ring-1 ring-[#E5E7EB]'
                        : 'font-medium text-[#6B7280] hover:text-[#111827]'
                    }`}
                  >
                    Người bắt đầu thi
                  </button>
                </div>
              </div>

              <TrendComparisonChart
                points={trendPoints}
                metricLabel={
                  trendMetric === 'attempts' ? 'Lượt làm bài theo ngày' : 'Người bắt đầu thi theo ngày'
                }
                unitLabel={trendMetric === 'attempts' ? 'lượt' : 'người'}
                ariaLabel="Biểu đồ xu hướng học tập theo ngày"
                showPreviousSeries={range !== 'all' && data.executive.hasPreviousTrendData}
              />
            </div>

            <div className="rounded-lg border border-[#E5E7EB] bg-white p-5 lg:col-span-4">
              <div className="mb-4">
                <h2 className="text-sm font-semibold text-[#111827]">Lượt thi theo chứng chỉ</h2>
                <p className="mt-0.5 text-xs text-[#6B7280]">
                  Phân bổ lượt làm bài theo chuẩn khảo thí và trình độ.
                </p>
              </div>

              <DonutChart
                slices={donutSlices}
                centerValue={data.academic.totalAttempts.toLocaleString('vi-VN')}
                centerLabel="Tổng lượt thi"
                ariaLabel="Biểu đồ phân bổ lượt thi theo chứng chỉ"
                emptyTitle="Chưa có lượt thi theo chứng chỉ"
                emptyDescription="Thử chuyển bộ lọc sang Toàn thời gian hoặc chuẩn thi khác."
              />
            </div>
          </section>

          {/* D. Tier 3 — Funnel / Content Health (7/12) + Action Center (5/12) */}
          <section
            aria-label="Phễu chuyển đổi và trung tâm hành động"
            className="grid grid-cols-1 items-start gap-5 lg:grid-cols-12"
          >
            {!isTeacher && data.conversion !== null ? (
              <div className="rounded-lg border border-[#E5E7EB] bg-white p-5 lg:col-span-7">
                <div className="mb-4 flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <h2 className="text-sm font-semibold text-[#111827]">
                      Phễu chuyển đổi người học
                    </h2>
                    <p className="mt-0.5 text-xs text-[#6B7280]">
                      Tính trên từng người học duy nhất cùng khung thời gian và chuẩn thi; loại trừ hoàn toàn hồ sơ mẫu thử nghiệm.
                    </p>
                  </div>
                  <Link
                    href="/leads"
                    className="inline-flex items-center gap-1 text-xs font-semibold text-[#111827] hover:text-[#DA2527]"
                  >
                    <span>Chi tiết Lead</span>
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </Link>
                </div>

                <CohortFunnelChart
                  ariaLabel="Phễu chuyển đổi người học duy nhất"
                  steps={data.conversion.funnel.slice(0, 4)}
                />

                <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#E5E7EB] bg-[#FAFAFA] px-3.5 py-2.5 text-xs">
                  <div className="flex flex-wrap items-center gap-3 text-[#374151] tabular-nums">
                    <span>
                      SĐT OTP: <strong className="text-[#111827]">{data.conversion.phoneVerifiedCount}</strong>
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>
                      Học tập: <strong className="text-[#111827]">{data.conversion.educationConsentCount}</strong>
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>
                      Tư vấn: <strong className="text-[#111827]">{data.conversion.careerMarketingConsentCount}</strong>
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>
                      Chờ PH &lt;18: <strong className="text-[#111827]">{data.conversion.under18PendingGuardianLeads}</strong>
                    </span>
                  </div>
                  <span className="font-medium text-[#6B7280]">
                    One Center CRM: {data.conversion.crmStatusLabel} (N/A)
                  </span>
                </div>
              </div>
            ) : (
              <div className="rounded-lg border border-[#E5E7EB] bg-white p-5 lg:col-span-7">
                <div className="mb-4 flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <h2 className="text-sm font-semibold text-[#111827]">
                      Tình trạng kho học liệu
                    </h2>
                    <p className="mt-0.5 text-xs text-[#6B7280]">
                      Theo dõi tiến độ bộ đề thi, bài học kỹ năng và tài nguyên âm thanh R2.
                    </p>
                  </div>
                  <Link
                    href="/exams"
                    className="inline-flex items-center gap-1 text-xs font-semibold text-[#111827] hover:text-[#DA2527]"
                  >
                    <span>Mở ngân hàng đề</span>
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </Link>
                </div>

                <DistributionBarChart
                  ariaLabel="Tình trạng kho học liệu"
                  items={[
                    {
                      key: 'exams',
                      label: 'Đề thi đã xuất bản',
                      value: data.executive.contentHealth.publishedExams,
                      maxTarget: data.executive.contentHealth.targetExamsProposal,
                      meta: `${Math.round((data.executive.contentHealth.publishedExams / data.executive.contentHealth.targetExamsProposal) * 100)}% lộ trình`,
                      color: '#DA2527',
                    },
                    {
                      key: 'lessons',
                      label: 'Bài học tự học đang phát hành',
                      value: data.executive.contentHealth.publishedLessons,
                      maxTarget: Math.max(data.executive.contentHealth.publishedLessons, 32),
                      meta: 'Diktat · Sprechen · Schreiben · Hören · Lesen',
                      color: '#111827',
                    },
                    {
                      key: 'audio',
                      label: 'Tài nguyên Audio R2 đã xác minh',
                      value: data.executive.contentHealth.verifiedAudioAssets,
                      maxTarget: data.executive.contentHealth.targetAudioProposal,
                      meta: `${data.executive.contentHealth.audioMissingSizeCount} tệp thiếu dung lượng`,
                      color: '#0284C7',
                    },
                    {
                      key: 'drafts',
                      label: 'Bản nháp đề thi chờ duyệt',
                      value: data.executive.contentHealth.pendingDrafts,
                      maxTarget: Math.max(data.executive.contentHealth.pendingDrafts, 5),
                      meta: `${data.executive.contentHealth.stalePendingOver48h} quá 48h`,
                      color: '#D97706',
                    },
                  ]}
                />
              </div>
            )}

            <div className="rounded-lg border border-[#E5E7EB] bg-white p-5 lg:col-span-5">
              <div className="mb-3.5 flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-semibold text-[#111827]">Công việc cần xử lý</h2>
                  <p className="mt-0.5 text-xs text-[#6B7280]">
                    Danh mục hành động thực tế theo quyền phụ trách.
                  </p>
                </div>
                <StatusBadge
                  label={`${data.executive.actionItems.length} đầu việc`}
                  tone="neutral"
                />
              </div>

              <ul className="divide-y divide-[#E5E7EB]/80">
                {data.executive.actionItems.map((item) => (
                  <li key={item.id} className="flex items-start justify-between gap-3 py-3 first:pt-1 last:pb-0">
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-center gap-2">
                        <span
                          className={`h-2 w-2 shrink-0 rounded-full ${ACTION_DOT_CLASSES[item.tone]}`}
                          aria-hidden="true"
                        />
                        <p className="text-xs font-semibold text-[#111827]">{item.title}</p>
                        <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] font-semibold text-[#111827] tabular-nums">
                          {item.count.toLocaleString('vi-VN')}
                        </span>
                      </div>
                      <p className="pl-4 text-[11px] leading-relaxed text-[#6B7280]">
                        {item.detail}
                      </p>
                    </div>

                    <div className="shrink-0 pt-0.5">
                      {item.actionType === 'drawer_missing_results' ? (
                        <button
                          type="button"
                          onClick={() => setMissingDrawerOpen(true)}
                          className="inline-flex items-center gap-1 rounded-md border border-[#E5E7EB] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#111827] transition-colors hover:border-[#DA2527] hover:text-[#DA2527]"
                        >
                          <span>{item.actionLabel}</span>
                          <ArrowRight className="h-3 w-3" aria-hidden="true" />
                        </button>
                      ) : (
                        item.actionHref && (
                          <Link
                            href={item.actionHref}
                            className="inline-flex items-center gap-1 rounded-md border border-[#E5E7EB] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#111827] transition-colors hover:border-[#DA2527] hover:text-[#DA2527]"
                          >
                            <span>{item.actionLabel}</span>
                            <ArrowRight className="h-3 w-3" aria-hidden="true" />
                          </Link>
                        )
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          </section>

          {/* E. Tier 4 — Data Readiness + System Status Horizontal Band */}
          <section
            aria-label="Mức độ sẵn sàng dữ liệu và trạng thái hệ thống"
            className="grid grid-cols-1 items-start gap-5 lg:grid-cols-12"
          >
            <div className="rounded-lg border border-[#E5E7EB] bg-white p-4 lg:col-span-6">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-xs font-semibold uppercase tracking-wider text-[#6B7280]">
                    Mức độ sẵn sàng dữ liệu ({readiness.total} chỉ số)
                  </h2>
                  <span className="rounded bg-[#FAFAFA] px-1.5 py-0.5 text-[10px] font-medium text-[#6B7280] ring-1 ring-[#E5E7EB]">
                    Snapshot kiểm toán · 05038cd
                  </span>
                </div>
                <span className="text-[11px] font-medium text-[#6B7280] tabular-nums">
                  {readiness.available + readiness.partial}/{readiness.total} có dữ liệu Phase 1–2
                </span>
              </div>

              <div className="mt-3 flex h-2 w-full overflow-hidden rounded-full bg-slate-100">
                {readinessSegments.map((seg) => (
                  <div
                    key={seg.key}
                    className={seg.barClass}
                    style={{ width: `${seg.pct}%` }}
                    title={`${seg.count} chỉ số ${seg.label} (${seg.pct}%)`}
                  />
                ))}
              </div>

              <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-[#374151] tabular-nums">
                {readinessSegments.map((seg) => (
                  <span key={seg.key} className="inline-flex items-center gap-1.5">
                    <span className={`h-2 w-2 rounded-full ${seg.dotClass}`} aria-hidden="true" />
                    <strong className="font-semibold text-[#111827]">{seg.count}</strong>
                    <span>{seg.label}</span>
                  </span>
                ))}
              </div>
            </div>

            <div className="overflow-hidden rounded-lg border border-[#E5E7EB] bg-white lg:col-span-6">
              <div className="border-b border-[#E5E7EB] bg-[#FAFAFA] px-4 py-2 text-[11px] font-semibold uppercase tracking-wider text-[#6B7280]">
                Trạng thái hệ thống
              </div>
              <div className="grid grid-cols-2 divide-x divide-y divide-[#E5E7EB] sm:grid-cols-4 sm:divide-y-0">
                <div className="p-3">
                  <p className="text-[11px] font-medium text-[#6B7280]">Database</p>
                  <div className="mt-1.5">
                    <StatusBadge
                      dot
                      tone={data.operations.database.status === 'connected' ? 'success' : 'danger'}
                      label={
                        data.operations.database.status === 'connected' ? 'Connected' : 'Error'
                      }
                    />
                  </div>
                  <p className="mt-1 text-[11px] text-[#6B7280] tabular-nums">
                    {data.operations.database.latencyMs !== null
                      ? `${data.operations.database.latencyMs} ms`
                      : 'N/A'}
                  </p>
                </div>

                <div className="p-3">
                  <p className="text-[11px] font-medium text-[#6B7280]">Storage (R2)</p>
                  <div className="mt-1.5">
                    <StatusBadge
                      dot
                      tone={
                        data.operations.r2Storage.status === 'configured' ? 'success' : 'warning'
                      }
                      label={
                        data.operations.r2Storage.status === 'configured'
                          ? 'Configured'
                          : 'Not Configured'
                      }
                    />
                  </div>
                  <p className="mt-1 text-[11px] text-[#6B7280]">
                    {data.operations.runtime.piiKeyConfigured ? 'PII AES: Ready' : 'Thiếu khóa PII'}
                  </p>
                </div>

                <div className="p-3">
                  <p className="text-[11px] font-medium text-[#6B7280]">Website học viên</p>
                  <div className="mt-1.5">
                    <StatusBadge
                      dot
                      tone={data.operations.studentWeb.status === 'configured' ? 'info' : 'neutral'}
                      label={
                        data.operations.studentWeb.status === 'configured'
                          ? 'Configured'
                          : 'Unknown'
                      }
                    />
                  </div>
                  <p className="mt-1 truncate text-[11px] text-[#6B7280]">
                    {data.operations.studentWeb.url
                      ? data.operations.studentWeb.url.replace(/^https?:\/\//i, '')
                      : 'Chưa khai báo URL'}
                  </p>
                </div>

                <div className="p-3">
                  <p className="text-[11px] font-medium text-[#6B7280]">One Center CRM</p>
                  <div className="mt-1.5">
                    <StatusBadge
                      dot
                      tone={
                        data.operations.oneCenterCrm.status === 'configured'
                          ? 'success'
                          : 'neutral'
                      }
                      label={
                        data.operations.oneCenterCrm.status === 'configured'
                          ? 'Configured'
                          : 'Not Configured'
                      }
                    />
                  </div>
                  <p className="mt-1 text-[11px] text-[#6B7280]">
                    {data.operations.oneCenterCrm.status === 'configured'
                      ? 'Sẵn sàng đồng bộ'
                      : 'Thuộc phạm vi R2'}
                  </p>
                </div>
              </div>
            </div>
          </section>
        </div>
      )}

      <MissingResultsDrawer
        open={missingDrawerOpen}
        items={data.executive.missingResultAttempts}
        totalCount={data.executive.openSubmittedMissingResultCount}
        onClose={() => setMissingDrawerOpen(false)}
      />
    </div>
  );
}
