'use client';

import { Activity, ArrowRight, Eye } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import type { DashboardDateRange } from '../../lib/dashboard-analytics';
import type {
  EngagementLessonDropOffItem,
  LearningEngagementData,
} from '../../lib/server/kpi-service';
import { DataTable, EmptyState, StatusBadge, type DataTableColumn } from '../ui';
import { DistributionBarChart, TrendComparisonChart, type TrendPoint } from '../ui/charts';
import { ExecutiveKpiCard } from './ExecutiveKpiCard';

export interface LearningEngagementTabProps {
  analytics: LearningEngagementData | null | undefined;
  range: DashboardDateRange;
  isTeacher?: boolean;
  isReadOnlyAuditor?: boolean;
}

type EngagementTrendMetric = 'sessions' | 'minutes';

const LESSON_TYPE_LABELS: Record<string, string> = {
  diktat: 'Chép chính tả',
  hoeren: 'Luyện nghe (Hören)',
  lesen: 'Luyện đọc (Lesen)',
  schreiben: 'Luyện viết (Schreiben)',
  sprechen: 'Luyện nói (Sprechen)',
  shadowing: 'Đọc đuổi (Shadowing)',
  vocab: 'Từ vựng & Ngữ pháp',
  grammar: 'Ngữ pháp trọng tâm',
};

function formatStudyDuration(totalSeconds: number): string {
  const safe = Math.max(0, Math.round(totalSeconds));
  if (safe < 60) {
    return `${safe.toLocaleString('vi-VN')} giây`;
  }
  if (safe < 3600) {
    const mins = Math.round(safe / 60);
    return `${mins.toLocaleString('vi-VN')} phút`;
  }
  const hours = (safe / 3600).toFixed(1).replace('.', ',');
  return `${hours} giờ`;
}

export function LearningEngagementTab({
  analytics,
  range,
  isTeacher: _isTeacher = false,
  isReadOnlyAuditor = false,
}: LearningEngagementTabProps) {
  const [trendMetric, setTrendMetric] = useState<EngagementTrendMetric>('sessions');

  if (!analytics) {
    return (
      <EmptyState
        title="Không có dữ liệu hành vi học tập theo phân quyền hiện tại"
        description="Phân khu Hành vi học chỉ mở cho Quản trị viên, Giảng viên và Kiểm toán viên."
      />
    );
  }

  const eventAvailable = analytics.learningEventViewAvailable;

  const featureBars = analytics.featureUsage.map((item) => ({
    key: item.key,
    label: item.label,
    value: item.totalEvents,
    maxTarget: Math.max(1, ...analytics.featureUsage.map((entry) => entry.totalEvents)),
    meta:
      item.status === 'active'
        ? `${item.uniqueActors.toLocaleString('vi-VN')} người học`
        : '0 sự kiện',
    color:
      item.status === 'active'
        ? item.key === 'online_test'
          ? '#DA2527'
          : '#111827'
        : '#CBD5E1',
  }));

  const activeModeCount = analytics.featureUsage.filter((item) => item.status === 'active').length;

  const trendPoints: TrendPoint[] = analytics.dailyTrend.map((point) => ({
    key: point.dateKey,
    label: point.label,
    fullLabel: point.fullLabel,
    value: trendMetric === 'sessions' ? point.sessions : point.activeMinutes,
    previousValue:
      trendMetric === 'sessions' ? point.previousSessions : point.previousActiveMinutes,
  }));

  const maxHourlyCount = Math.max(
    1,
    ...analytics.hourlyDistribution.map((bucket) => bucket.totalCount),
  );
  const totalHourlyCount = analytics.hourlyDistribution.reduce(
    (sum, bucket) => sum + bucket.totalCount,
    0,
  );

  const dropOffColumns: DataTableColumn<EngagementLessonDropOffItem>[] = [
    {
      key: 'slug',
      header: 'Bài học / Nội dung',
      render: (row) => (
        <div className="min-w-[180px]">
          <p className="text-xs font-medium text-[#111827]">{row.slug}</p>
          <p className="text-[11px] text-[#6B7280]">
            {LESSON_TYPE_LABELS[row.lessonType] ?? row.lessonType}
          </p>
        </div>
      ),
    },
    {
      key: 'started',
      header: 'Lượt mở bài',
      align: 'right',
      render: (row) => (
        <div className="inline-flex items-center justify-end gap-1.5 whitespace-nowrap tabular-nums">
          <span className="font-semibold text-[#111827]">
            {row.startedCount.toLocaleString('vi-VN')}
          </span>
          {row.isSmallSample && (
            <StatusBadge dot={false} tone="warning" label="Mẫu nhỏ (<5)" />
          )}
        </div>
      ),
    },
    {
      key: 'completed',
      header: 'Hoàn thành',
      align: 'right',
      render: (row) => (
        <span className="whitespace-nowrap font-medium text-[#374151] tabular-nums">
          {row.completedCount.toLocaleString('vi-VN')}
        </span>
      ),
    },
    {
      key: 'dropOff',
      header: 'Tỷ lệ rời bài',
      align: 'right',
      render: (row) => {
        if (row.dropOffRatePct === null) {
          return <span className="text-xs text-[#9CA3AF]">N/A</span>;
        }
        const isHighDropOff = !row.isSmallSample && row.dropOffRatePct >= 50;
        return (
          <span
            className={`whitespace-nowrap font-semibold tabular-nums ${
              isHighDropOff ? 'text-[#DA2527]' : 'text-[#111827]'
            }`}
          >
            {row.dropOffRatePct}%
          </span>
        );
      },
    },
  ];

  const bannerDescription = !eventAvailable
    ? 'Chưa sẵn sàng dữ liệu tổng hợp sự kiện hành vi trên phiên bản cơ sở dữ liệu hiện tại; các chỉ số phòng thi vẫn được tổng hợp trực tiếp.'
    : !analytics.hasEvents
      ? 'Lớp ghi nhận sự kiện tự học đã kết nối. Chưa phát sinh sự kiện mới trong kỳ lọc; số liệu làm đề thi thử bên dưới vẫn hiển thị theo thời gian thực.'
      : 'Theo dõi cường độ tự học trên 7 chế độ (Online Test, Hören, Lesen, Diktat, Schreiben, Sprechen, Shadowing), khung giờ học GMT+7 và mức độ hoàn thành bài học (Zero-PII).';

  return (
    <div className="space-y-5">
      {/* Header Scope Banner */}
      <div className="flex flex-col gap-3 rounded-lg border border-[#E5E7EB] bg-[#FAFAFA] px-4 py-3 text-xs lg:flex-row lg:items-center lg:justify-between">
        <div className="flex min-w-0 items-start gap-2.5">
          <Activity className="mt-0.5 h-4 w-4 shrink-0 text-[#4B5563]" aria-hidden="true" />
          <div>
            <p className="font-semibold text-[#111827]">
              Hành vi học tập &amp; Khai thác 7 Chế độ tự học
            </p>
            <p className="mt-0.5 text-[#6B7280]">{bannerDescription}</p>
          </div>
        </div>

        {isReadOnlyAuditor ? (
          <span className="inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-lg border border-[#E5E7EB] bg-white px-3 font-medium text-[#374151]">
            <Eye className="h-3.5 w-3.5 text-[#6B7280]" aria-hidden="true" />
            <span>Chế độ chỉ đọc</span>
          </span>
        ) : (
          <Link
            href="/lessons"
            className="inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-lg border border-[#E5E7EB] bg-white px-3 font-semibold text-[#111827] transition-colors hover:bg-slate-50"
          >
            <span>Xem kho Bài học tự học</span>
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        )}
      </div>

      {/* Tier 1 — 5 Engagement KPIs */}
      <section aria-label="Dải chỉ số hành vi học tập">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <ExecutiveKpiCard
            title="Tổng phiên học tập"
            value={eventAvailable ? analytics.totalLearningSessions : 'N/A'}
            isNa={!eventAvailable}
            comparison={eventAvailable ? analytics.sessionsComparison : null}
            sparklineValues={
              eventAvailable ? analytics.dailyTrend.map((p) => p.sessions) : undefined
            }
            subLabel={
              eventAvailable
                ? 'Số phiên phát sinh sự kiện tự học & phòng thi'
                : 'Chưa sẵn sàng dữ liệu tổng hợp sự kiện'
            }
            tooltipText="Tổng số phiên học tập/luyện đề có phát sinh sự kiện ghi nhận trong kỳ lọc theo múi giờ Việt Nam (GMT+7)."
          />

          <ExecutiveKpiCard
            title="Thời gian học thực tế"
            value={
              eventAvailable ? formatStudyDuration(analytics.totalActiveDurationSec) : 'N/A'
            }
            isNa={!eventAvailable}
            comparison={eventAvailable ? analytics.durationComparison : null}
            sparklineValues={
              eventAvailable ? analytics.dailyTrend.map((p) => p.activeMinutes) : undefined
            }
            subLabel={
              !eventAvailable
                ? 'Chưa đo thời lượng học chủ động'
                : analytics.avgSessionDurationSec !== null
                  ? `TB ${Math.round(analytics.avgSessionDurationSec).toLocaleString('vi-VN')} giây/phiên · Loại chờ >60s`
                  : 'Loại trừ khoảng ẩn tab hoặc rỗi quá 60 giây'
            }
            tooltipText="Tổng thời lượng học chủ động khi màn hình đang hiển thị (tự động loại trừ khoảng ẩn tab hoặc ngừng tương tác quá 60 giây)."
          />

          <ExecutiveKpiCard
            title="Bài học bắt đầu / Hoàn thành"
            value={
              eventAvailable
                ? `${analytics.lessonsStartedCount.toLocaleString('vi-VN')} / ${analytics.lessonsCompletedCount.toLocaleString('vi-VN')}`
                : 'N/A'
            }
            isNa={!eventAvailable}
            comparison={eventAvailable ? analytics.lessonsComparison : null}
            subLabel={
              !eventAvailable
                ? 'Chưa sẵn sàng dữ liệu bài học tự học'
                : analytics.lessonCompletionRatePct !== null
                  ? `Hoàn thành: ${analytics.lessonCompletionRatePct}% · Rời bài: ${analytics.lessonDropOffRatePct ?? 0}%`
                  : 'Chưa có lượt mở bài tự học trong kỳ'
            }
            tooltipText="Đối chiếu số lượt mở bài học tự học và số lượt hoàn thành nội dung bài trong kỳ."
          />

          <ExecutiveKpiCard
            title="Lượt phát Audio"
            value={
              eventAvailable || analytics.audioViewAvailable ? analytics.audioPlaysCount : 'N/A'
            }
            isNa={!eventAvailable && !analytics.audioViewAvailable}
            comparison={eventAvailable ? analytics.audioComparison : null}
            subLabel={`Tự học: ${analytics.selfStudyAudioPlaysCount.toLocaleString('vi-VN')} · Phòng thi: ${
              analytics.examAudioPlaysCount !== null
                ? analytics.examAudioPlaysCount.toLocaleString('vi-VN')
                : 'N/A'
            }`}
            tooltipText="Tổng lượt nhấn phát tệp âm thanh ở bài luyện nghe tự học, shadowing và phòng thi thử."
          />

          <ExecutiveKpiCard
            title="Lượt hoàn thành Diktat"
            value={eventAvailable ? analytics.diktatCompletedCount : 'N/A'}
            isNa={!eventAvailable}
            comparison={eventAvailable ? analytics.diktatComparison : null}
            subLabel={
              eventAvailable
                ? 'Lượt kiểm tra & hoàn thành chép chính tả'
                : 'Chưa sẵn sàng dữ liệu sự kiện Diktat'
            }
            tooltipText="Số lượt người học thực hiện kiểm tra hoặc hoàn thành bài luyện chép chính tả (Diktat)."
          />
        </div>
      </section>

      {/* Tier 2 — 7 Modes Usage + Daily Sessions/Minutes Trend */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <section className="rounded-lg border border-[#E5E7EB] bg-white p-5 lg:col-span-5">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-[#111827]">
                Phân bố sử dụng 7 chế độ học tập
              </h2>
              <p className="mt-0.5 text-xs text-[#6B7280]">
                Online Test, Hören, Lesen, Diktat, Schreiben, Sprechen và Shadowing.
              </p>
            </div>
            {eventAvailable && (
              <StatusBadge
                dot
                className="shrink-0 whitespace-nowrap"
                tone={activeModeCount > 0 ? 'success' : 'neutral'}
                label={`${activeModeCount}/7 chế độ hoạt động`}
              />
            )}
          </div>

          <div className="mt-4">
            {eventAvailable ? (
              <DistributionBarChart
                ariaLabel="Mức độ sử dụng 7 chế độ học tập"
                items={featureBars}
                valueFormat="integer"
                emptyTitle="Chưa ghi nhận sự kiện theo chế độ học"
              />
            ) : (
              <EmptyState
                title="Chưa sẵn sàng dữ liệu phân tách 7 chế độ"
                description="Cần lớp tổng hợp sự kiện hành vi ở tầng cơ sở dữ liệu để hiển thị chi tiết từng chế độ tự học."
              />
            )}
          </div>
        </section>

        <section className="rounded-lg border border-[#E5E7EB] bg-white p-5 lg:col-span-7">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-[#111827]">
                Xu hướng Phiên học &amp; Thời lượng thực tế theo ngày
              </h2>
              <p className="mt-0.5 text-xs text-[#6B7280]">
                Chuỗi theo ngày giờ Việt Nam (GMT+7), so sánh trực tiếp kỳ liền trước khi lọc 7 / 30 / 90 ngày.
              </p>
            </div>

            <div className="inline-flex rounded-lg border border-[#E5E7EB] bg-[#FAFAFA] p-0.5 text-xs">
              <button
                type="button"
                aria-pressed={trendMetric === 'sessions'}
                onClick={() => setTrendMetric('sessions')}
                className={`rounded-md px-2.5 py-1 transition-colors ${
                  trendMetric === 'sessions'
                    ? 'bg-white font-semibold text-[#111827] ring-1 ring-[#E5E7EB]'
                    : 'font-medium text-[#6B7280] hover:text-[#111827]'
                }`}
              >
                Phiên học
              </button>
              <button
                type="button"
                aria-pressed={trendMetric === 'minutes'}
                onClick={() => setTrendMetric('minutes')}
                className={`rounded-md px-2.5 py-1 transition-colors ${
                  trendMetric === 'minutes'
                    ? 'bg-white font-semibold text-[#111827] ring-1 ring-[#E5E7EB]'
                    : 'font-medium text-[#6B7280] hover:text-[#111827]'
                }`}
              >
                Phút học thực tế
              </button>
            </div>
          </div>

          <div className="mt-4">
            <TrendComparisonChart
              ariaLabel="Xu hướng phiên học và thời gian học thực tế theo ngày"
              metricLabel={trendMetric === 'sessions' ? 'Phiên học' : 'Phút học thực tế'}
              unitLabel={trendMetric === 'sessions' ? 'phiên' : 'phút'}
              valueFormat="integer"
              points={trendPoints}
              showPreviousSeries={range !== 'all' && analytics.hasPreviousTrendData}
              emptyTitle="Chưa có dữ liệu phiên học theo ngày trong kỳ lọc"
              emptyDescription="Khi học viên phát sinh sự kiện tự học hoặc làm bài thi, biểu đồ xu hướng sẽ hiển thị tại đây."
            />
          </div>
        </section>
      </div>

      {/* Tier 3 — 24h Distribution Chart + Deep Interactions */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <section className="rounded-lg border border-[#E5E7EB] bg-white p-5 lg:col-span-6">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-[#111827]">
                Phân bố khung giờ học trong ngày (GMT+7)
              </h3>
              <p className="mt-0.5 text-xs text-[#6B7280]">
                Gộp lượt bắt đầu làm đề thi và sự kiện tự học theo từng khung giờ Việt Nam (00:00–23:59).
              </p>
            </div>
            {analytics.peakStudyHourLabel ? (
              <StatusBadge
                dot
                tone="info"
                label={`Giờ cao điểm: ${analytics.peakStudyHourLabel}`}
              />
            ) : (
              <StatusBadge dot={false} tone="neutral" label="Chưa đủ dữ liệu cao điểm" />
            )}
          </div>

          <div className="mt-4">
            {totalHourlyCount > 0 ? (
              <div className="space-y-2">
                <svg
                  role="img"
                  aria-label="Biểu đồ cột 24 khung giờ học tập theo giờ Việt Nam"
                  viewBox="0 0 576 168"
                  className="h-44 w-full overflow-visible"
                >
                  <line
                    x1="0"
                    y1="136"
                    x2="576"
                    y2="136"
                    stroke="#E5E7EB"
                    strokeWidth="1"
                  />
                  {analytics.hourlyDistribution.map((bucket) => {
                    const barSlotWidth = 24;
                    const barWidth = 16;
                    const x = bucket.hour * barSlotWidth + 4;
                    const barHeight =
                      bucket.totalCount > 0
                        ? Math.max(6, Math.round((bucket.totalCount / maxHourlyCount) * 116))
                        : 3;
                    const y = 136 - barHeight;
                    const isPeak =
                      bucket.totalCount > 0 &&
                      (analytics.peakStudyHourLabel?.startsWith(`${bucket.label} (`) ?? false);
                    const fill =
                      bucket.totalCount === 0
                        ? '#E5E7EB'
                        : isPeak
                          ? '#DA2527'
                          : '#1E293B';

                    return (
                      <g key={bucket.hour}>
                        <rect
                          x={x}
                          y={y}
                          width={barWidth}
                          height={barHeight}
                          rx="3"
                          fill={fill}
                        >
                          <title>
                            {`${bucket.label}: ${bucket.totalCount.toLocaleString('vi-VN')} lượt (Thi: ${bucket.examCount.toLocaleString('vi-VN')}, Tự học: ${bucket.eventCount.toLocaleString('vi-VN')})`}
                          </title>
                        </rect>
                        {bucket.hour % 6 === 0 || bucket.hour === 23 ? (
                          <text
                            x={x + barWidth / 2}
                            y="156"
                            textAnchor="middle"
                            fontSize="10"
                            fill="#6B7280"
                          >
                            {`${String(bucket.hour).padStart(2, '0')}h`}
                          </text>
                        ) : null}
                      </g>
                    );
                  })}
                </svg>

                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#6B7280]">
                  <span>
                    Cột đỏ đánh dấu khung giờ có cường độ học tập cao nhất theo giờ Việt Nam.
                  </span>
                  <span className="font-medium text-[#374151] tabular-nums">
                    Tổng tương tác: {totalHourlyCount.toLocaleString('vi-VN')}
                  </span>
                </div>
              </div>
            ) : (
              <EmptyState
                title="Chưa ghi nhận hoạt động theo khung giờ"
                description="Khi có lượt làm bài hoặc sự kiện tự học trong kỳ lọc, biểu đồ 24 giờ GMT+7 sẽ hiển thị tại đây."
              />
            )}
          </div>
        </section>

        <section className="rounded-lg border border-[#E5E7EB] bg-white p-5 lg:col-span-6">
          <div>
            <h3 className="text-sm font-semibold text-[#111827]">
              Tương tác sâu &amp; Mức độ bám sát học tập
            </h3>
            <p className="mt-0.5 text-xs text-[#6B7280]">
              Phản ánh hành vi đọc giải thích đáp án, mức độ luyện lại, rời phòng thi và bấm CTA.
            </p>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="rounded-lg border border-[#E5E7EB] bg-[#FAFAFA] p-3.5">
              <p className="text-[11px] font-medium text-[#6B7280]">Lượt xem giải thích đáp án</p>
              <p className="mt-1 text-xl font-bold text-[#111827] tabular-nums">
                {eventAvailable
                  ? analytics.deepInteractions.explanationViewedCount.toLocaleString('vi-VN')
                  : 'N/A'}
              </p>
              <p className="mt-1 text-[11px] text-[#6B7280]">
                Mở phòng giải thích câu hỏi &amp; bài mẫu chi tiết
              </p>
            </div>

            <div className="rounded-lg border border-[#E5E7EB] bg-[#FAFAFA] p-3.5">
              <p className="text-[11px] font-medium text-[#6B7280]">Người học luyện lại (≥2 phiên)</p>
              <p className="mt-1 text-xl font-bold text-[#111827] tabular-nums">
                {eventAvailable
                  ? analytics.deepInteractions.repeatActiveActorsCount.toLocaleString('vi-VN')
                  : 'N/A'}
              </p>
              <p className="mt-1 text-[11px] text-[#6B7280]">
                Khách / học viên quay lại tối thiểu 2 phiên riêng biệt
              </p>
            </div>

            <div className="rounded-lg border border-[#E5E7EB] bg-[#FAFAFA] p-3.5">
              <p className="text-[11px] font-medium text-[#6B7280]">Tỷ lệ bỏ dở bài thi thử</p>
              <p className="mt-1 text-xl font-bold text-[#111827] tabular-nums">
                {analytics.deepInteractions.examDropOffRatePct !== null
                  ? `${analytics.deepInteractions.examDropOffRatePct}%`
                  : 'N/A'}
              </p>
              <p className="mt-1 text-[11px] text-[#6B7280] tabular-nums">
                {analytics.deepInteractions.examStartedCount.toLocaleString('vi-VN')} bắt đầu ·{' '}
                {analytics.deepInteractions.examCompletedCount.toLocaleString('vi-VN')} nộp bài
              </p>
            </div>

            <div className="rounded-lg border border-[#E5E7EB] bg-[#FAFAFA] p-3.5">
              <p className="text-[11px] font-medium text-[#6B7280]">Lượt bấm CTA tư vấn / lộ trình</p>
              <p className="mt-1 text-xl font-bold text-[#111827] tabular-nums">
                {eventAvailable
                  ? analytics.deepInteractions.ctaClickedCount.toLocaleString('vi-VN')
                  : 'N/A'}
              </p>
              <p className="mt-1 text-[11px] text-[#6B7280]">
                Bấm dải thông báo trên cùng, thanh hỗ trợ hoặc nút chuyển trang
              </p>
            </div>
          </div>

          {analytics.deepInteractions.examAvgDurationMin !== null && (
            <p className="mt-3 border-t border-[#E5E7EB] pt-3 text-[11px] text-[#6B7280] tabular-nums">
              Thời lượng làm bài thi trung bình mỗi lượt nộp:{' '}
              <span className="font-semibold text-[#111827]">
                {analytics.deepInteractions.examAvgDurationMin} phút
              </span>
              .
            </p>
          )}
        </section>
      </div>

      {/* Tier 4 — Per-lesson Drop-off Table */}
      <section className="rounded-lg border border-[#E5E7EB] bg-white p-5">
        <div className="mb-4 flex flex-wrap items-start justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-[#111827]">
              Tỷ lệ rời bài &amp; Hoàn thành theo từng bài tự học
            </h3>
            <p className="mt-0.5 text-xs text-[#6B7280]">
              Theo dõi mức độ hoàn thành ở từng bài học; các nội dung có dưới 5 lượt mở luôn được gắn cảnh báo cỡ mẫu nhỏ.
            </p>
          </div>
          {eventAvailable && analytics.lessonDropOffRatePct !== null && (
            <StatusBadge
              dot
              tone={analytics.lessonDropOffRatePct >= 50 ? 'warning' : 'neutral'}
              label={`Rời bài trung bình: ${analytics.lessonDropOffRatePct}%`}
            />
          )}
        </div>

        <DataTable
          columns={dropOffColumns}
          rows={analytics.lessonDropOffs}
          rowKey={(row) => `${row.lessonType}:${row.slug}`}
          emptyTitle={
            eventAvailable
              ? 'Chưa có bài học tự học nào phát sinh lượt mở trong kỳ lọc'
              : 'Chưa sẵn sàng dữ liệu tỷ lệ rời bài theo nội dung'
          }
          emptyDescription="Khi học viên mở và hoàn thành các bài tự học (Diktat, Hören, Lesen, Schreiben, Sprechen, Shadowing), thống kê từng bài sẽ hiển thị tại đây."
        />
      </section>
    </div>
  );
}
