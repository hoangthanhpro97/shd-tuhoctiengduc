'use client';

import { ArrowRight } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import type { DashboardDateRange } from '../../lib/dashboard-analytics';
import type { DashboardKpiData } from '../../lib/server/kpi-service';
import { StatusBadge } from '../ui';
import {
  CohortFunnelChart,
  DistributionBarChart,
  DONUT_PALETTE,
  DonutChart,
  TrendComparisonChart,
  type TrendPoint,
} from '../ui/charts';
import { DashboardActionCenterCard } from './DashboardActionCenterCard';
import { ExecutiveKpiCard } from './ExecutiveKpiCard';

export interface AdminOverviewWorkspaceProps {
  data: DashboardKpiData;
  range: DashboardDateRange;
  onOpenMissingResults: () => void;
}

/**
 * Executive operations workspace for `admin` and read-only `auditor`.
 * Shows 6 KPI cards, learning trends, certificate share, cohort funnel, action center,
 * and Tier 4 infrastructure readiness & system status.
 */
export function AdminOverviewWorkspace({
  data,
  range,
  onOpenMissingResults,
}: AdminOverviewWorkspaceProps) {
  const [trendMetric, setTrendMetric] = useState<'attempts' | 'uniqueStarters'>('attempts');

  const trendPoints: TrendPoint[] = data.executive.learningTrend.map((pt) => ({
    key: pt.dateKey,
    label: pt.label,
    fullLabel: pt.fullLabel,
    value: trendMetric === 'attempts' ? pt.attempts : pt.uniqueStarters,
    previousValue:
      trendMetric === 'attempts' ? pt.previousAttempts : pt.previousUniqueStarters,
  }));

  const attemptSparkline = data.executive.learningTrend.map((pt) => pt.attempts);
  const starterSparkline = data.executive.learningTrend.map((pt) => pt.uniqueStarters);

  const donutSlices = data.academic.distribution.map((item, idx) => ({
    key: `${item.standardCode}-${item.levelCode}`,
    label: item.label,
    value: item.attempts,
    subLabel: `${item.publishedExams} đề xuất bản`,
    color: DONUT_PALETTE[idx % DONUT_PALETTE.length]!,
  }));

  const readiness = data.executive.dataReadiness;
  const readinessSegments = [
    {
      key: 'available',
      label: 'đã có dữ liệu',
      count: readiness.available,
      pct: Math.round((readiness.available / readiness.total) * 1000) / 10,
      barClass: 'bg-emerald-600',
      dotClass: 'bg-emerald-600',
    },
    {
      key: 'need_tracking',
      label: 'đã triển khai · chờ chu kỳ',
      count: readiness.needTracking,
      pct: Math.round((readiness.needTracking / readiness.total) * 1000) / 10,
      barClass: 'bg-sky-500',
      dotClass: 'bg-sky-500',
    },
    {
      key: 'partial',
      label: 'một phần / thiếu R2',
      count: readiness.partial,
      pct: Math.round((readiness.partial / readiness.total) * 1000) / 10,
      barClass: 'bg-amber-500',
      dotClass: 'bg-amber-500',
    },
    {
      key: 'blocked',
      label: 'chờ tích hợp R2',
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
      {/* Tier 1 — 6 Executive KPI Cards */}
      <section aria-label="6 chỉ số điều hành trọng yếu">
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
          <ExecutiveKpiCard
            title="Người bắt đầu thi"
            value={data.executive.uniqueStarters}
            subLabel="Người dùng duy nhất (phiên thi)"
            comparison={data.executive.uniqueStartersComparison}
            sparklineValues={starterSparkline}
            tooltipText="Số người học duy nhất có phát sinh lượt thi trong kỳ lọc (đối chiếu cả visitor ẩn danh và tài khoản định danh). Chưa bao gồm lượt chỉ đọc bài học."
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
              data.executive.missingResultAttempts.length > 0 ? onOpenMissingResults : undefined
            }
            tooltipText="Số lượt thi đã sinh bản ghi điểm chính thức. Cảnh báo màu hổ phách xuất hiện khi tồn tại lượt đã nộp nhưng thiếu kết quả."
          />

          {data.conversion ? (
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
              tooltipText="Tổng số bản nháp đề thi đang soạn thảo, đã kiểm tra AI hoặc chờ Admin xuất bản."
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

      {/* Tier 2 — Analytics Grid (8/12 Trend + 4/12 Certificate Donut) */}
      <section
        aria-label="Biểu đồ xu hướng và phân bố chứng chỉ"
        className="grid grid-cols-1 items-start gap-5 lg:grid-cols-12"
      >
        <div className="rounded-lg border border-[#E5E7EB] bg-white p-5 lg:col-span-8">
          <div className="mb-4 flex flex-wrap items-start justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-[#111827]">Xu hướng học tập</h2>
              <p className="mt-0.5 text-xs text-[#6B7280]">{data.executive.trendGranularityNote}</p>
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

      {/* Tier 3 — Cohort Funnel (7/12) + Action Center (5/12) */}
      <section
        aria-label="Phễu chuyển đổi và trung tâm hành động"
        className="grid grid-cols-1 items-start gap-5 lg:grid-cols-12"
      >
        {data.conversion !== null ? (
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
                className="inline-flex items-center gap-1 whitespace-nowrap text-xs font-semibold text-[#111827] hover:text-[#DA2527]"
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
              <span className="whitespace-nowrap font-medium text-[#6B7280]">
                One Center CRM: {data.conversion.crmStatusLabel} (N/A)
              </span>
            </div>
          </div>
        ) : (
          <div className="rounded-lg border border-[#E5E7EB] bg-white p-5 lg:col-span-7">
            <h2 className="text-sm font-semibold text-[#111827]">Tình trạng kho học liệu</h2>
            <div className="mt-4">
              <DistributionBarChart
                ariaLabel="Tình trạng kho học liệu"
                items={[
                  {
                    key: 'exams',
                    label: 'Đề thi đã xuất bản',
                    value: data.executive.contentHealth.publishedExams,
                    maxTarget: data.executive.contentHealth.targetExamsProposal,
                    color: '#DA2527',
                  },
                ]}
              />
            </div>
          </div>
        )}

        <DashboardActionCenterCard
          items={data.executive.actionItems}
          onOpenMissingResults={onOpenMissingResults}
          className="lg:col-span-5"
        />
      </section>

      {/* Tier 4 — Infrastructure Readiness & System Status (ADMIN & AUDITOR ONLY) */}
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
              <span className="whitespace-nowrap rounded bg-[#FAFAFA] px-1.5 py-0.5 text-[10px] font-medium text-[#6B7280] ring-1 ring-[#E5E7EB]">
                {readiness.snapshotLabel}
              </span>
            </div>
            <span className="text-[11px] font-medium text-[#6B7280] tabular-nums">
              {readiness.available} đã có dữ liệu · {readiness.needTracking} đã triển khai chờ chu kỳ ·{' '}
              {readiness.partial} một phần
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
                  label={data.operations.database.status === 'connected' ? 'Đã kết nối' : 'Lỗi kết nối'}
                  className="shrink-0 whitespace-nowrap"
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
                  tone={data.operations.r2Storage.status === 'configured' ? 'success' : 'warning'}
                  label={
                    data.operations.r2Storage.status === 'configured'
                      ? 'Đã cấu hình'
                      : 'Chưa cấu hình'
                  }
                  className="shrink-0 whitespace-nowrap"
                />
              </div>
              <p className="mt-1 text-[11px] text-[#6B7280]">
                {data.operations.runtime.piiKeyConfigured ? 'Khóa PII: Sẵn sàng' : 'Thiếu khóa PII'}
              </p>
            </div>

            <div className="p-3">
              <p className="text-[11px] font-medium text-[#6B7280]">Website học viên</p>
              <div className="mt-1.5">
                <StatusBadge
                  dot
                  tone={data.operations.studentWeb.status === 'configured' ? 'info' : 'neutral'}
                  label={
                    data.operations.studentWeb.status === 'configured' ? 'Đã cấu hình' : 'Chưa rõ'
                  }
                  className="shrink-0 whitespace-nowrap"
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
                  tone={data.operations.oneCenterCrm.status === 'configured' ? 'success' : 'neutral'}
                  label={
                    data.operations.oneCenterCrm.status === 'configured'
                      ? 'Đã kết nối'
                      : 'Chưa kết nối'
                  }
                  className="shrink-0 whitespace-nowrap"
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
  );
}
