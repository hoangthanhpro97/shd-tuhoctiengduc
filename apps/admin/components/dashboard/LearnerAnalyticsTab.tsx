'use client';

import { ArrowRight, Eye, Users } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import type { DashboardDateRange } from '../../lib/dashboard-analytics';
import type { LearnerAnalyticsData } from '../../lib/server/kpi-service';
import { EmptyState, StatusBadge } from '../ui';
import {
  DistributionBarChart,
  DONUT_PALETTE,
  DonutChart,
  TrendComparisonChart,
  type TrendPoint,
} from '../ui/charts';
import { ExecutiveKpiCard } from './ExecutiveKpiCard';
import { LearnerPqlPanel } from './LearnerPqlPanel';

export interface LearnerAnalyticsTabProps {
  analytics: LearnerAnalyticsData | null | undefined;
  range: DashboardDateRange;
  isTeacher: boolean;
  isReadOnlyAuditor?: boolean;
}

type LearnerTrendMetric = 'visitors' | 'new_learners';
type RetentionScope = 'visitor' | 'identified_learner';

const LEVEL_SLICE_COLORS: Record<string, string> = {
  A1: '#059669',
  A2: '#0284C7',
  B1: '#DA2527',
  B2: '#111827',
  unassigned: '#94A3B8',
};

export function LearnerAnalyticsTab({
  analytics,
  range,
  isTeacher,
  isReadOnlyAuditor = false,
}: LearnerAnalyticsTabProps) {
  const [trendMetric, setTrendMetric] = useState<LearnerTrendMetric>('visitors');
  const [retentionScope, setRetentionScope] = useState<RetentionScope>('visitor');

  if (!analytics) {
    return (
      <EmptyState
        title="Không có dữ liệu phân tích học viên theo phân quyền hiện tại"
        description="Tài khoản Giảng viên chỉ xem kết quả học thuật tổng hợp và không truy cập dữ liệu định danh học viên."
      />
    );
  }

  const effectiveTrendMetric: LearnerTrendMetric =
    isTeacher || !analytics.visitorViewAvailable ? 'new_learners' : trendMetric;

  const trendPoints: TrendPoint[] = analytics.dailyTrend.map((point) => ({
    key: point.dateKey,
    label: point.label,
    fullLabel: point.fullLabel,
    value: effectiveTrendMetric === 'visitors' ? point.visitors : point.newLearners,
    previousValue:
      effectiveTrendMetric === 'visitors' ? point.previousVisitors : point.previousNewLearners,
  }));

  const cefrSlices = analytics.cefrLevelDistribution.map((item, idx) => ({
    key: item.key,
    label: item.label,
    value: item.count,
    subLabel: item.pct !== null ? `${item.pct}% hồ sơ` : undefined,
    color: LEVEL_SLICE_COLORS[item.key] ?? DONUT_PALETTE[idx % DONUT_PALETTE.length]!,
  }));

  const goalSlices = analytics.learningGoalDistribution.map((item, idx) => ({
    key: item.key,
    label: item.label,
    value: item.count,
    subLabel: item.pct !== null ? `${item.pct}% hồ sơ` : undefined,
    color:
      item.key === 'unassigned'
        ? '#94A3B8'
        : DONUT_PALETTE[idx % (DONUT_PALETTE.length - 1)]!,
  }));

  const participationBars = [
    {
      key: 'identified_with_attempts',
      label: 'Hồ sơ định danh đã làm bài thi',
      value: analytics.identifiedWithAttemptsCount,
      maxTarget: Math.max(1, analytics.activeLearnersTotal),
      meta: `${analytics.activeLearnersTotal} hồ sơ hoạt động`,
      color: '#111827',
    },
    {
      key: 'repeat_actors',
      label: 'Người học thi từ 2 lượt trở lên',
      value: analytics.repeatAttemptActorsCount,
      maxTarget: Math.max(1, analytics.everAttemptedActorsCount),
      meta:
        analytics.repeatAttemptRatePct !== null
          ? `${analytics.repeatAttemptRatePct}% người từng thi`
          : 'Chưa phát sinh',
      color: '#059669',
    },
    {
      key: 'completed_profile',
      label: 'Đã hoàn thiện mục tiêu & trình độ',
      value: analytics.completedGoalProfileCount,
      maxTarget: Math.max(1, analytics.activeLearnersTotal),
      meta: 'Đủ thông tin định hướng',
      color: '#0284C7',
    },
    {
      key: 'incomplete_profile',
      label: 'Cần bổ sung mục tiêu / trình độ',
      value: analytics.incompleteGoalOrLevelCount,
      maxTarget: Math.max(1, analytics.activeLearnersTotal),
      meta: 'Thiếu mục tiêu hoặc trình độ CEFR',
      color: '#D97706',
    },
  ];

  const hasPlatformEvents = Boolean(analytics.platformActivity?.hasEvents);
  const platformActivity = analytics.platformActivity;
  const visitorRetention = analytics.retention ?? null;
  const learnerRetention = analytics.learnerRetention ?? null;
  const activeRetention =
    retentionScope === 'identified_learner' && learnerRetention
      ? learnerRetention
      : visitorRetention;
  const secondaryRetention =
    retentionScope === 'identified_learner' ? visitorRetention : learnerRetention;

  const learnerSubLabel = isTeacher
    ? `${analytics.anonymizedLearnersTotal} hồ sơ đã ẩn danh`
    : `${analytics.anonymizedLearnersTotal} đã ẩn danh · ${
        analytics.otpVerificationRatePct !== null
          ? `OTP: ${analytics.otpVerificationRatePct}% (${analytics.otpVerifiedActiveTotal})`
          : 'OTP: 0%'
      }`;

  return (
    <div className="space-y-5">
      {/* Header Scope Banner */}
      <div className="flex flex-col gap-3 rounded-lg border border-[#E5E7EB] bg-[#FAFAFA] px-4 py-3 text-xs lg:flex-row lg:items-center lg:justify-between">
        <div className="flex min-w-0 items-start gap-2.5">
          <Users className="mt-0.5 h-4 w-4 shrink-0 text-[#4B5563]" aria-hidden="true" />
          <div>
            <p className="font-semibold text-[#111827]">
              {isTeacher
                ? 'Thống kê Học viên Tổng hợp Ẩn danh (Zero-PII)'
                : 'Phân tích Học viên, Khách truy cập & Mục tiêu học tập'}
            </p>
            <p className="mt-0.5 text-[#6B7280] tabular-nums">
              Tách biệt rõ {analytics.activeLearnersTotal} hồ sơ đang hoạt động và{' '}
              {analytics.anonymizedLearnersTotal} hồ sơ đã ẩn danh theo quy định bảo vệ dữ liệu;{' '}
              {hasPlatformEvents
                ? 'chỉ số hoạt động DAU/WAU/MAU và giữ chân cohort đã tổng hợp trên toàn nền tảng (tự học & phòng thi).'
                : 'chỉ số hoạt động ngày/tuần/tháng hiện tính theo phiên làm bài thi.'}
            </p>
          </div>
        </div>

        {!isTeacher &&
          (isReadOnlyAuditor ? (
            <span className="inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-lg border border-[#E5E7EB] bg-white px-3 font-medium text-[#374151]">
              <Eye className="h-3.5 w-3.5 text-[#6B7280]" aria-hidden="true" />
              <span>Chế độ chỉ đọc</span>
            </span>
          ) : (
            <Link
              href="/students"
              className="inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-lg border border-[#E5E7EB] bg-white px-3 font-semibold text-[#111827] transition-colors hover:bg-slate-50"
            >
              <span>Mở danh bạ Học viên</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          ))}
      </div>

      {/* Tier 1 — 5 Learner KPIs */}
      <section aria-label="Dải chỉ số học viên cốt lõi">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <ExecutiveKpiCard
            title="Khách truy cập duy nhất"
            value={
              isTeacher
                ? 'Ẩn danh'
                : analytics.visitorViewAvailable && analytics.visitorsInPeriod !== null
                  ? analytics.visitorsInPeriod
                  : 'N/A'
            }
            isNa={isTeacher || !analytics.visitorViewAvailable || analytics.visitorsInPeriod === null}
            comparison={isTeacher ? null : analytics.visitorsComparison}
            sparklineValues={
              isTeacher || !analytics.visitorViewAvailable
                ? undefined
                : analytics.dailyTrend.map((p) => p.visitors)
            }
            subLabel={
              isTeacher
                ? 'Không hiển thị dấu vết truy cập chi tiết'
                : analytics.visitorViewAvailable
                  ? `Tích lũy: ${analytics.totalVisitorsAllTime ?? 0} · Đa ngày: ${analytics.multiDayVisitorsInPeriod ?? 0} (${analytics.multiDayRatePct ?? 0}%)`
                  : 'Chưa sẵn sàng dữ liệu khách truy cập ở phiên bản hiện tại'
            }
            tooltipText="Tổng khách truy cập ẩn danh ghi nhận tương tác qua phòng thi/cổng định danh theo kỳ lọc (Asia/Ho_Chi_Minh). Chưa bao gồm lượt đọc bài công khai trước Phase 3."
          />

          <ExecutiveKpiCard
            title="Tổng học viên định danh"
            value={analytics.activeLearnersTotal}
            subLabel={learnerSubLabel}
            tooltipText="Tổng số hồ sơ học viên đang hoạt động (chưa ẩn danh) trong hệ thống. Số hồ sơ đã ẩn danh được tách riêng hoàn toàn."
          />

          <ExecutiveKpiCard
            title="Học viên mới trong kỳ"
            value={analytics.newLearnersInPeriod}
            comparison={analytics.newLearnersComparison}
            sparklineValues={analytics.dailyTrend.map((p) => p.newLearners)}
            subLabel={
              range === 'all'
                ? 'Tính trên toàn thời gian ghi nhận'
                : 'Hồ sơ học viên mới tạo trong kỳ lọc'
            }
            tooltipText="Số học viên định danh mới khởi tạo hồ sơ trong khung thời gian lọc theo múi giờ Việt Nam (GMT+7)."
          />

          {hasPlatformEvents && platformActivity ? (
            <ExecutiveKpiCard
              title="Người học hoạt động (Học / Thi)"
              value={
                platformActivity.learningMau ??
                platformActivity.mau ??
                analytics.uniqueExamStartersInPeriod
              }
              comparison={analytics.uniqueExamStartersComparison}
              subLabel={`Học thật · DAU ${platformActivity.learningDau ?? platformActivity.dau ?? 0} · WAU ${platformActivity.learningWau ?? platformActivity.wau ?? 0} · MAU ${platformActivity.learningMau ?? platformActivity.mau ?? 0} · Khách nền tảng: ${platformActivity.platformDau ?? 0}/${platformActivity.platformWau ?? 0}/${platformActivity.platformMau ?? 0}`}
              tooltipText="Tách bạch Learning Active Users (chỉ tính sự kiện học/thi thật, không gồm bấm CTA hay mở trang hub) khỏi Platform Active Visitors (toàn bộ tương tác nền tảng) theo múi giờ GMT+7."
            />
          ) : (
            <ExecutiveKpiCard
              title="Người bắt đầu thi (Phiên thi)"
              value={analytics.uniqueExamStartersInPeriod}
              comparison={analytics.uniqueExamStartersComparison}
              subLabel={`Theo phiên thi · WAU ${analytics.wauExamOnly} · MAU ${analytics.mauExamOnly} · Thi ≥2 lượt: ${analytics.repeatAttemptActorsCount}`}
              tooltipText="Số người học duy nhất bắt đầu ít nhất 1 lượt thi trong kỳ (chưa tính lượt tự học ngoài phòng thi trước Phase 3). Gồm DAU/WAU/MAU theo hoạt động thi."
            />
          )}

          {hasPlatformEvents && activeRetention ? (
            <ExecutiveKpiCard
              title="Tỷ lệ quay lại D7"
              value={
                activeRetention.d7.status === 'ready' && activeRetention.d7.ratePct !== null
                  ? `${activeRetention.d7.ratePct}%`
                  : 'Chưa đủ chu kỳ'
              }
              isNa={activeRetention.d7.status !== 'ready' || activeRetention.d7.ratePct === null}
              subLabel={
                activeRetention.d7.status === 'ready'
                  ? `${activeRetention.d7.retainedCount}/${activeRetention.d7.eligibleCohortSize} (${retentionScope === 'identified_learner' ? 'Học viên định danh' : 'Visitor'})`
                  : activeRetention.d7.displayLabel
              }
              tooltipText="Tỷ lệ % quay lại học tập đúng ngày D0 + 7 trên các chu kỳ đã kết thúc trọn vẹn (loại ngày hiện tại chưa kết thúc theo GMT+7). Nếu mẫu số = 0, giữ nhãn 'Chưa đủ chu kỳ quan sát'."
            />
          ) : (
            <ExecutiveKpiCard
              title="Tỷ lệ quay lại D7"
              value="N/A"
              isNa
              subLabel="Chờ Phase 3 · Event Tracking"
              tooltipText="Tỷ lệ % người học quay lại phát sinh sự kiện học tập đúng ngày thứ 7 kể từ lần truy cập đầu tiên (D0 + 7). Sẽ kích hoạt khi nối lớp ghi nhận hành vi Phase 3."
            />
          )}
        </div>
      </section>

      {/* Tier 2 — Trend Comparison + 2 Balanced Donuts */}
      <div className="rounded-lg border border-[#E5E7EB] bg-white p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-[#111827]">
              Xu hướng Khách truy cập &amp; Học viên mới theo ngày
            </h2>
            <p className="mt-0.5 text-xs text-[#6B7280]">
              Tổng hợp theo ngày giờ Việt Nam (GMT+7), đối chiếu kỳ trước khi chọn cửa sổ 7 / 30 / 90 ngày.
            </p>
          </div>

          {!isTeacher && analytics.visitorViewAvailable && (
            <div className="inline-flex rounded-lg border border-[#E5E7EB] bg-[#FAFAFA] p-0.5 text-xs">
              <button
                type="button"
                aria-pressed={effectiveTrendMetric === 'visitors'}
                onClick={() => setTrendMetric('visitors')}
                className={`rounded-md px-2.5 py-1 transition-colors ${
                  effectiveTrendMetric === 'visitors'
                    ? 'bg-white font-semibold text-[#111827] ring-1 ring-[#E5E7EB]'
                    : 'font-medium text-[#6B7280] hover:text-[#111827]'
                }`}
              >
                Khách truy cập mới
              </button>
              <button
                type="button"
                aria-pressed={effectiveTrendMetric === 'new_learners'}
                onClick={() => setTrendMetric('new_learners')}
                className={`rounded-md px-2.5 py-1 transition-colors ${
                  effectiveTrendMetric === 'new_learners'
                    ? 'bg-white font-semibold text-[#111827] ring-1 ring-[#E5E7EB]'
                    : 'font-medium text-[#6B7280] hover:text-[#111827]'
                }`}
              >
                Học viên mới
              </button>
            </div>
          )}
        </div>

        <div className="mt-4">
          <TrendComparisonChart
            ariaLabel="Xu hướng khách truy cập và học viên định danh mới theo ngày"
            metricLabel={
              effectiveTrendMetric === 'visitors' ? 'Khách truy cập mới' : 'Học viên định danh mới'
            }
            unitLabel={effectiveTrendMetric === 'visitors' ? 'khách' : 'học viên'}
            valueFormat="integer"
            points={trendPoints}
            showPreviousSeries={range !== 'all'}
            emptyTitle="Chưa có dữ liệu tăng trưởng học viên trong kỳ lọc"
            emptyDescription="Khi có khách truy cập hoặc học viên mới định danh trong kỳ đã chọn, chuỗi theo ngày sẽ hiển thị tại đây."
          />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <section className="rounded-lg border border-[#E5E7EB] bg-white p-5">
          <h3 className="text-sm font-semibold text-[#111827]">
            Cơ cấu theo trình độ mục tiêu CEFR
          </h3>
          <p className="mt-0.5 text-xs text-[#6B7280]">
            Thống kê trình độ tự khai báo / mục tiêu (A1, A2, B1, B2) trên {analytics.activeLearnersTotal} hồ sơ hoạt động.
          </p>
          <div className="mt-4">
            <DonutChart
              ariaLabel="Cơ cấu học viên theo trình độ mục tiêu CEFR"
              centerLabel="Hồ sơ active"
              centerValue={analytics.activeLearnersTotal}
              unitLabel="học viên"
              slices={cefrSlices}
              emptyTitle="Chưa có hồ sơ học viên hoạt động"
            />
          </div>
        </section>

        <section className="rounded-lg border border-[#E5E7EB] bg-white p-5">
          <h3 className="text-sm font-semibold text-[#111827]">
            Cơ cấu theo mục tiêu học tập
          </h3>
          <p className="mt-0.5 text-xs text-[#6B7280]">
            Phân bố theo định hướng Du học nghề, Thi chứng chỉ, Việc làm tại Đức hoặc chưa cập nhật.
          </p>
          <div className="mt-4">
            <DonutChart
              ariaLabel="Cơ cấu học viên theo mục tiêu học tập"
              centerLabel="Hồ sơ active"
              centerValue={analytics.activeLearnersTotal}
              unitLabel="học viên"
              slices={goalSlices}
              emptyTitle="Chưa có dữ liệu mục tiêu học tập"
            />
          </div>
        </section>
      </div>

      {/* Tier 3 — Profile Participation Breakdown + Drill-down + Phase 3 Roadmap */}
      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-12">
        <section className="rounded-lg border border-[#E5E7EB] bg-white p-5 lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-[#111827]">
                Tình trạng hồ sơ &amp; Nhóm đối tượng tham gia
              </h3>
              <p className="mt-0.5 text-xs text-[#6B7280]">
                Mức độ hoàn thiện thông tin định hướng và tham gia làm bài (DAU theo phiên thi: {analytics.dauExamOnly}
                {analytics.stickinessExamOnlyPct !== null
                  ? ` · Stickiness: ${analytics.stickinessExamOnlyPct}%`
                  : ''}
                ).
              </p>
            </div>
            <StatusBadge
              label={`${analytics.under18ActiveTotal} hồ sơ <18 tuổi`}
              tone={analytics.under18ActiveTotal > 0 ? 'warning' : 'neutral'}
            />
          </div>

          <div className="mt-4">
            <DistributionBarChart
              ariaLabel="Phân bố tình trạng hồ sơ và tham gia thi của học viên"
              items={participationBars}
            />
          </div>

          {analytics.ageGroupDistribution.length > 0 && (
            <div className="mt-4 flex flex-wrap gap-2 border-t border-[#E5E7EB] pt-3">
              {analytics.ageGroupDistribution.map((grp) => (
                <span
                  key={grp.key}
                  className="inline-flex items-center gap-1.5 rounded-md border border-[#E5E7EB] bg-[#FAFAFA] px-2.5 py-1 text-xs text-[#374151] tabular-nums"
                >
                  <span>{grp.label}:</span>
                  <strong className="font-semibold text-[#111827]">{grp.count}</strong>
                </span>
              ))}
            </div>
          )}

          {!isTeacher && !isReadOnlyAuditor && (
            <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-[#E5E7EB] pt-3 text-xs">
              <Link
                href="/students?hasAttempts=with_attempts"
                className="inline-flex items-center gap-1 rounded-md border border-[#E5E7EB] bg-white px-2.5 py-1 font-medium text-[#111827] transition-colors hover:bg-[#FAFAFA]"
              >
                <span>Xem học viên đã làm bài ({analytics.identifiedWithAttemptsCount})</span>
                <ArrowRight className="h-3 w-3" aria-hidden="true" />
              </Link>
              <Link
                href="/students?hasAttempts=no_attempts"
                className="inline-flex items-center gap-1 rounded-md border border-[#E5E7EB] bg-white px-2.5 py-1 font-medium text-[#374151] transition-colors hover:bg-[#FAFAFA]"
              >
                <span>Học viên chưa có lượt thi</span>
                <ArrowRight className="h-3 w-3" aria-hidden="true" />
              </Link>
              <Link
                href="/students"
                className="inline-flex items-center gap-1 rounded-md border border-[#E5E7EB] bg-white px-2.5 py-1 font-medium text-[#374151] transition-colors hover:bg-[#FAFAFA]"
              >
                <span>Toàn bộ danh bạ học viên</span>
                <ArrowRight className="h-3 w-3" aria-hidden="true" />
              </Link>
            </div>
          )}
        </section>

        <section className="rounded-lg border border-[#E5E7EB] bg-white p-5 lg:col-span-5">
          {hasPlatformEvents && platformActivity && activeRetention ? (
            <>
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold text-[#111827]">
                    Chỉ số giữ chân Cohort &amp; Tần suất học
                  </h3>
                  <p className="mt-0.5 text-xs text-[#6B7280]">
                    Chỉ tính sự kiện học/thi thật ({analytics.dataOrigin ?? 'isolated'}); đã loại ngày hôm nay (
                    {activeRetention.excludedTodayVn ?? 'GMT+7'}) chưa kết thúc khỏi chu kỳ quan sát.
                  </p>
                </div>
                <StatusBadge
                  dot
                  className="shrink-0 whitespace-nowrap"
                  tone="success"
                  label="Event Tracking thật"
                />
              </div>

              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#E5E7EB] bg-[#FAFAFA] px-2.5 py-1.5 text-[11px]">
                <span className="font-medium text-[#4B5563]">Phạm vi Retention:</span>
                <div className="inline-flex rounded-md border border-[#E5E7EB] bg-white p-0.5">
                  <button
                    type="button"
                    aria-pressed={retentionScope === 'visitor'}
                    onClick={() => setRetentionScope('visitor')}
                    className={`rounded px-2 py-0.5 transition-colors ${
                      retentionScope === 'visitor'
                        ? 'bg-[#111827] font-semibold text-white'
                        : 'text-[#6B7280] hover:text-[#111827]'
                    }`}
                  >
                    Visitor ẩn danh
                  </button>
                  <button
                    type="button"
                    aria-pressed={retentionScope === 'identified_learner'}
                    onClick={() => setRetentionScope('identified_learner')}
                    className={`rounded px-2 py-0.5 transition-colors ${
                      retentionScope === 'identified_learner'
                        ? 'bg-[#111827] font-semibold text-white'
                        : 'text-[#6B7280] hover:text-[#111827]'
                    }`}
                  >
                    Học viên định danh
                  </button>
                </div>
              </div>

              <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <div className="rounded-lg border border-[#E5E7EB] bg-[#FAFAFA] p-3">
                  <p className="text-[11px] font-medium text-[#6B7280]">
                    Tỷ lệ kích hoạt (Activation)
                  </p>
                  <p className="mt-1 text-lg font-bold text-[#111827] tabular-nums">
                    {platformActivity.activationRatePct !== null
                      ? `${platformActivity.activationRatePct}%`
                      : 'N/A'}
                  </p>
                  <p className="mt-0.5 text-[11px] text-[#6B7280] tabular-nums">
                    {platformActivity.activatedVisitorsCount ?? 0} khách hoàn thành bài / thi / học thật
                  </p>
                </div>

                <div className="rounded-lg border border-[#E5E7EB] bg-[#FAFAFA] p-3">
                  <p className="text-[11px] font-medium text-[#6B7280]">
                    Tần suất học trung bình
                  </p>
                  <p className="mt-1 text-lg font-bold text-[#111827] tabular-nums">
                    {platformActivity.weeklyFrequencyDaysPerUser !== null
                      ? `${platformActivity.weeklyFrequencyDaysPerUser} ngày/tuần`
                      : 'N/A'}
                  </p>
                  <p className="mt-0.5 text-[11px] text-[#6B7280] tabular-nums">
                    Stickiness học thật:{' '}
                    {(platformActivity.learningStickinessPct ?? platformActivity.stickinessPct) !== null
                      ? `${platformActivity.learningStickinessPct ?? platformActivity.stickinessPct}%`
                      : 'N/A'}{' '}
                    · Nền tảng (gồm CTA):{' '}
                    {platformActivity.platformStickinessPct !== null
                      ? `${platformActivity.platformStickinessPct}%`
                      : 'N/A'}
                  </p>
                </div>
              </div>

              <div className="mt-3 divide-y divide-[#E5E7EB] rounded-lg border border-[#E5E7EB]">
                {[activeRetention.d1, activeRetention.d7, activeRetention.d30].map((bucket) => (
                  <div key={bucket.key} className="space-y-1 p-3.5">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs font-semibold text-[#111827]">{bucket.label}</p>
                      {bucket.status === 'ready' && bucket.ratePct !== null ? (
                        <span className="shrink-0 text-sm font-bold text-[#111827] tabular-nums">
                          {bucket.ratePct}%
                        </span>
                      ) : (
                        <StatusBadge
                          dot={false}
                          tone="info"
                          label={bucket.displayLabel}
                        />
                      )}
                    </div>
                    <p className="text-[11px] text-[#6B7280] tabular-nums">
                      {bucket.status === 'ready'
                        ? `${bucket.retainedCount.toLocaleString('vi-VN')} / ${bucket.eligibleCohortSize.toLocaleString('vi-VN')} ${
                            retentionScope === 'identified_learner' ? 'học viên định danh' : 'visitor'
                          } quay lại ở ngày D0 + ${bucket.dayOffset}.`
                        : `Chưa có ${
                            retentionScope === 'identified_learner' ? 'học viên định danh' : 'visitor'
                          } đủ ${bucket.dayOffset} ngày tuổi hoàn chỉnh tính tới ${
                            activeRetention.observationEndDayVn ?? 'hôm qua'
                          }.`}
                    </p>
                  </div>
                ))}
              </div>

              {secondaryRetention && (
                <p className="mt-2.5 text-[11px] text-[#6B7280] tabular-nums">
                  Đối chiếu {retentionScope === 'visitor' ? 'Học viên định danh' : 'Visitor ẩn danh'}: D1{' '}
                  <strong className="text-[#111827]">{secondaryRetention.d1.displayLabel}</strong> · D7{' '}
                  <strong className="text-[#111827]">{secondaryRetention.d7.displayLabel}</strong> · D30{' '}
                  <strong className="text-[#111827]">{secondaryRetention.d30.displayLabel}</strong>
                </p>
              )}
            </>
          ) : (
            <>
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold text-[#111827]">
                    Chỉ số giữ chân &amp; Tần suất (Chờ Phase 3)
                  </h3>
                  <p className="mt-0.5 text-xs text-[#6B7280]">
                    Các chỉ số đòi hỏi dữ liệu sự kiện tự học toàn nền tảng sẽ mở khi triển khai Phase 3.
                  </p>
                </div>
                <StatusBadge dot tone="info" label="Chờ Phase 3 · Event Tracking" />
              </div>

              <div className="mt-4 divide-y divide-[#E5E7EB] rounded-lg border border-[#E5E7EB]">
                {analytics.pendingPhase3Metrics.map((metric) => (
                  <div key={metric.key} className="space-y-1 p-3.5">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs font-semibold text-[#111827]">{metric.label}</p>
                      <span className="shrink-0 font-semibold text-[#6B7280] tabular-nums">
                        {metric.valueLabel}
                      </span>
                    </div>
                    <p className="text-[11px] leading-relaxed text-[#6B7280]">{metric.formulaTooltip}</p>
                    <p className="text-[11px] font-medium text-sky-700">{metric.note}</p>
                  </div>
                ))}
              </div>
            </>
          )}
        </section>
      </div>

      {/* Tier 4 — Độ giàu hồ sơ 4 lớp & Bộ chấm điểm PQL tự động */}
      <LearnerPqlPanel
        profileRichness={analytics.profileRichness}
        pqlSummary={analytics.pqlSummary}
        isTeacher={isTeacher}
        isReadOnlyAuditor={isReadOnlyAuditor}
      />
    </div>
  );
}
