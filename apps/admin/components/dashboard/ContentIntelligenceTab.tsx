'use client';

import { ArrowRight, AlertTriangle, CheckCircle2, FileAudio2, Layers } from 'lucide-react';
import Link from 'next/link';
import type { ContentIntelligenceData } from '../../lib/server/kpi-service';
import { DataTable, EmptyState, StatusBadge, type DataTableColumn } from '../ui';
import { DistributionBarChart, DonutChart, type DonutSlice } from '../ui/charts';
import { ExecutiveKpiCard } from './ExecutiveKpiCard';

export interface ContentIntelligenceTabProps {
  analytics: ContentIntelligenceData | null | undefined;
  isReadOnlyAuditor?: boolean;
}

type TopExamRow = ContentIntelligenceData['topUsedExams'][number];

export function ContentIntelligenceTab({
  analytics,
  isReadOnlyAuditor = false,
}: ContentIntelligenceTabProps) {
  if (!analytics) {
    return (
      <EmptyState
        title="Không có dữ liệu phân tích học liệu theo phân quyền hiện tại"
        description="Phân khu Quản trị chất lượng học liệu chỉ mở cho Quản trị viên, Giảng viên và Kiểm toán viên."
      />
    );
  }

  const totalContentUnits = analytics.statusBreakdown.reduce((sum, s) => sum + s.totalCount, 0);
  const donutSlices: DonutSlice[] = analytics.statusBreakdown.map((s) => ({
    key: s.key,
    label: s.label,
    value: s.totalCount,
    subLabel: `${s.examsCount} đề · ${s.lessonsCount} bài học`,
    color: s.color,
  }));

  const coverageBars = analytics.coverageItems.map((item) => ({
    key: item.key,
    label: item.label,
    value: item.count,
    meta: item.detailNote,
    color: item.color,
  }));

  const topExamColumns: DataTableColumn<TopExamRow>[] = [
    {
      key: 'title',
      header: 'Bộ đề thi',
      render: (row) => (
        <div className="min-w-[180px]">
          <p className="text-xs font-medium text-[#111827]">{row.title}</p>
          <p className="text-[11px] text-[#6B7280]">{row.slug}</p>
        </div>
      ),
    },
    {
      key: 'standard',
      header: 'Chuẩn · Trình độ',
      render: (row) => (
        <span className="whitespace-nowrap text-xs text-[#374151]">
          {row.standardName} · {row.levelCode}
        </span>
      ),
    },
    {
      key: 'attempts',
      header: 'Lượt làm bài',
      align: 'right',
      render: (row) => (
        <div className="inline-flex items-center justify-end gap-1.5 whitespace-nowrap tabular-nums">
          <span className="font-semibold text-[#111827]">
            {row.attemptsCount.toLocaleString('vi-VN')}
          </span>
          {row.isSmallSample && (
            <StatusBadge dot={false} tone="warning" label="Mẫu nhỏ (<5)" />
          )}
        </div>
      ),
    },
    {
      key: 'completion',
      header: 'Tỷ lệ nộp bài',
      align: 'right',
      render: (row) => (
        <span className="whitespace-nowrap font-medium text-[#374151] tabular-nums">
          {row.completionRatePct !== null ? `${row.completionRatePct}%` : 'N/A'}
        </span>
      ),
    },
  ];

  const hasAudioSizePartial =
    analytics.verifiedAudioMb === null || analytics.audioMissingSizeCount > 0;

  return (
    <div className="space-y-6">
      {/* Header strip for read-only vs editable workflow clarity */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#E5E7EB] bg-[#FAFAFA] px-4 py-2.5 text-xs text-[#374151]">
        <div className="flex items-center gap-2">
          <Layers className="h-3.5 w-3.5 text-[#6B7280]" aria-hidden="true" />
          <span>
            Kiểm kê toàn diện ngân hàng đề, bài học tự học, quy trình kiểm duyệt 4 bước và tài nguyên Audio R2.
          </span>
        </div>
        {isReadOnlyAuditor && (
          <StatusBadge dot tone="info" label="Chế độ kiểm toán chỉ đọc" />
        )}
      </div>

      {/* Tier 1 — 5 Content Intelligence KPIs */}
      <section aria-label="Chỉ số tổng quan kho học liệu">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
          <ExecutiveKpiCard
            title="Đề thi đã xuất bản"
            value={analytics.publishedExamsCount}
            subLabel={`Lộ trình mục tiêu: ${analytics.publishedExamsCount}/${analytics.targetExamsProposal} đề`}
            tooltipText="Số đề thi có ít nhất 1 phiên bản đang xuất bản công khai trên Web tự học theo bộ lọc chuẩn thi."
          />

          <ExecutiveKpiCard
            title="Bài học tự học xuất bản"
            value={analytics.publishedLessonsCount}
            subLabel={`Tổng ${analytics.totalLessonsCount} bài (${analytics.draftLessonsCount} bản nháp)`}
            tooltipText="Tổng số bài học tự học đa kỹ năng (Hören, Lesen, Schreiben, Sprechen, Diktat, Shadowing) đã xuất bản."
          />

          <ExecutiveKpiCard
            title="Tổng câu hỏi hiện có"
            value={analytics.publishedQuestionsCount.toLocaleString('vi-VN')}
            subLabel="Thuộc các phiên bản đang xuất bản"
            tooltipText="Tổng số câu hỏi hợp lệ trong các phiên bản đề thi đang phát hành công khai."
          />

          <ExecutiveKpiCard
            title="Tài nguyên Audio R2 đã xác minh"
            value={`${analytics.verifiedAudioAssetsCount}/${analytics.targetAudioProposal}`}
            subLabel={
              hasAudioSizePartial
                ? `${analytics.audioMissingSizeCount} tệp thiếu metadata byte · ${analytics.lessonsMissingAudioFkCount} bài thiếu liên kết FK`
                : `Dung lượng xác minh: ${analytics.verifiedAudioMb} MB`
            }
            tooltipText="Số tệp âm thanh có trạng thái verified trên kho lưu trữ R2 đối chiếu mốc 300 tệp, kèm mức độ đầy đủ metadata dung lượng và liên kết bài học."
          />

          <ExecutiveKpiCard
            title="Bản nháp chờ xử lý"
            value={analytics.pendingDraftsCount}
            subLabel={
              analytics.turnaroundHoursAvg !== null
                ? `${analytics.stalePendingOver48hCount} quá 48h · Duyệt TB ${analytics.turnaroundHoursAvg}h`
                : `${analytics.stalePendingOver48hCount} quá 48h · Duyệt TB: N/A`
            }
            tooltipText="Số bản nháp đề thi chưa xuất bản (soạn thảo, đã AI-Check, chờ Admin xuất bản) và thời gian hoàn tất kiểm duyệt trung bình."
            isNa={analytics.pendingDraftsCount === 0 && analytics.turnaroundHoursAvg === null}
          />
        </div>
      </section>

      {/* Tier 2 — Status Split Donut (5/12) + Exam & Practice Coverage Distribution (7/12) */}
      <section
        aria-label="Cơ cấu xuất bản và độ phủ kho học liệu"
        className="grid grid-cols-1 items-start gap-5 lg:grid-cols-12"
      >
        <div className="rounded-lg border border-[#E5E7EB] bg-white p-5 lg:col-span-5">
          <div className="mb-4">
            <h2 className="text-sm font-semibold text-[#111827]">Trạng thái xuất bản nội dung</h2>
            <p className="mt-0.5 text-xs text-[#6B7280]">
              Tách bạch số đề thi và số bài học ở từng giai đoạn, không gộp lẫn đơn vị.
            </p>
          </div>

          <DonutChart
            slices={donutSlices}
            centerValue={totalContentUnits.toLocaleString('vi-VN')}
            centerLabel="Tổng đơn vị"
            unitLabel="đơn vị"
            ariaLabel="Biểu đồ trạng thái xuất bản đề thi và bài học"
            emptyTitle="Chưa có dữ liệu nội dung"
            emptyDescription="Kho học liệu chưa có đề thi hoặc bài học."
          />

          <div className="mt-4 divide-y divide-[#E5E7EB] rounded-lg border border-[#E5E7EB] bg-[#FAFAFA]">
            {analytics.statusBreakdown.map((item) => (
              <div
                key={item.key}
                className="flex items-center justify-between gap-2 px-3 py-2 text-xs tabular-nums"
              >
                <span className="inline-flex items-center gap-2 font-medium text-[#374151]">
                  <span
                    className="h-2 w-2 rounded-full"
                    style={{ backgroundColor: item.color }}
                    aria-hidden="true"
                  />
                  <span>{item.label}</span>
                </span>
                <span className="font-semibold text-[#111827]">
                  {item.examsCount} đề thi · {item.lessonsCount} bài học
                </span>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-lg border border-[#E5E7EB] bg-white p-5 lg:col-span-7">
          <div className="mb-4">
            <h2 className="text-sm font-semibold text-[#111827]">
              Độ phủ theo chuẩn khảo thí, trình độ &amp; chế độ luyện tập
            </h2>
            <p className="mt-0.5 text-xs text-[#6B7280]">
              Số lượng đề thi đang phát hành và bài học tự học theo 7 chế độ kỹ năng cốt lõi.
            </p>
          </div>

          <DistributionBarChart
            items={coverageBars}
            ariaLabel="Biểu đồ độ phủ chuẩn khảo thí và chế độ luyện tập"
            emptyTitle="Chưa có dữ liệu độ phủ học liệu"
          />
        </div>
      </section>

      {/* Tier 3 — Usage Effectiveness & Content Attention Queue */}
      <section
        aria-label="Hiệu quả sử dụng và danh sách học liệu cần rà soát"
        className="grid grid-cols-1 items-start gap-5 lg:grid-cols-12"
      >
        <div className="space-y-4 rounded-lg border border-[#E5E7EB] bg-white p-5 lg:col-span-7">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-[#111827]">
                Top nội dung được sử dụng nhiều nhất
              </h2>
              <p className="mt-0.5 text-xs text-[#6B7280]">
                Xếp hạng bộ đề có lượt làm thực tế nhiều nhất trong khung thời gian lọc.
              </p>
            </div>
            {!isReadOnlyAuditor && (
              <Link
                href="/exams"
                className="inline-flex items-center gap-1 whitespace-nowrap text-xs font-semibold text-[#111827] hover:text-[#DA2527]"
              >
                <span>Mở Ngân hàng đề</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            )}
          </div>

          <DataTable
            columns={topExamColumns}
            rows={analytics.topUsedExams}
            rowKey={(row) => row.examId}
            emptyTitle="Chưa có đề thi phát sinh lượt làm bài"
            emptyDescription="Thử mở rộng khung thời gian sang Toàn thời gian để xem dữ liệu sử dụng."
          />

          <div className="rounded-lg border border-[#E5E7EB] bg-[#FAFAFA] p-3.5">
            <h3 className="text-xs font-semibold text-[#111827]">
              Cảnh báo đề thi có tỷ lệ bỏ dở cao (&ge; 5 lượt · &gt; 40% chưa nộp)
            </h3>
            {analytics.highDropOffExams.length > 0 ? (
              <ul className="mt-2 divide-y divide-[#E5E7EB]">
                {analytics.highDropOffExams.map((exam) => (
                  <li
                    key={exam.examId}
                    className="flex flex-wrap items-center justify-between gap-2 py-1.5 text-xs tabular-nums"
                  >
                    <span className="font-medium text-[#111827]">
                      {exam.title} ({exam.standardName} {exam.levelCode})
                    </span>
                    <StatusBadge
                      dot
                      tone="warning"
                      label={`${exam.incompleteRatePct ?? 0}% chưa hoàn thành (${exam.attemptsCount} lượt)`}
                    />
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-1.5 text-xs text-[#6B7280]">
                Chưa có đề thi nào đủ ngưỡng tối thiểu 5 lượt làm có tỷ lệ bỏ dở vượt 40% trong kỳ lọc.
              </p>
            )}
          </div>
        </div>

        <div className="space-y-4 rounded-lg border border-[#E5E7EB] bg-white p-5 lg:col-span-5">
          <div>
            <h2 className="text-sm font-semibold text-[#111827]">
              Nội dung cần hoàn thiện &amp; chưa có lượt sử dụng
            </h2>
            <p className="mt-0.5 text-xs text-[#6B7280]">
              Tổng hợp bản nháp quá hạn duyệt, đề chưa có lượt làm và thiếu sót liên kết tài nguyên.
            </p>
          </div>

          {analytics.attentionItems.length === 0 ? (
            <div className="flex items-center gap-2 rounded-lg border border-[#E5E7EB] bg-[#FAFAFA] px-3.5 py-3 text-xs text-[#374151]">
              <CheckCircle2 className="h-4 w-4 text-emerald-600" aria-hidden="true" />
              <span>Kho học liệu không có cảnh báo tồn đọng cần xử lý ngay.</span>
            </div>
          ) : (
            <div className="space-y-2.5">
              {analytics.attentionItems.map((item) => (
                <div
                  key={item.id}
                  className="rounded-lg border border-[#E5E7EB] bg-[#FAFAFA] p-3.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <StatusBadge
                          dot
                          tone={item.severity === 'warning' ? 'warning' : 'info'}
                          label={`${item.count.toLocaleString('vi-VN')} mục`}
                        />
                        <p className="text-xs font-semibold text-[#111827]">{item.title}</p>
                      </div>
                      <p className="text-xs leading-relaxed text-[#6B7280]">{item.detail}</p>
                    </div>
                  </div>
                  {!isReadOnlyAuditor && (
                    <div className="mt-2.5">
                      <Link
                        href={item.href}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-[#DA2527] hover:underline"
                      >
                        <span>{item.actionLabel}</span>
                        <ArrowRight className="h-3 w-3" aria-hidden="true" />
                      </Link>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}

          {analytics.zeroUsageExams.length > 0 && (
            <div className="rounded-lg border border-[#E5E7EB] bg-white p-3.5">
              <p className="text-xs font-semibold text-[#111827] tabular-nums">
                Đề đã xuất bản nhưng 0 lượt làm ({analytics.zeroUsageExams.length} bộ đề)
              </p>
              <ul className="mt-2 space-y-1 text-xs text-[#6B7280]">
                {analytics.zeroUsageExams.slice(0, 6).map((exam) => (
                  <li key={exam.examId} className="flex items-center justify-between gap-2">
                    <span className="truncate text-[#374151]">{exam.title}</span>
                    <span className="shrink-0 whitespace-nowrap text-[11px] text-[#6B7280]">
                      {exam.standardName} {exam.levelCode}
                    </span>
                  </li>
                ))}
              </ul>
              {analytics.zeroUsageExams.length > 6 && (
                <p className="mt-1.5 text-[11px] text-[#6B7280]">
                  Và {analytics.zeroUsageExams.length - 6} bộ đề khác chưa có lượt thi trong bộ lọc.
                </p>
              )}
            </div>
          )}
        </div>
      </section>

      {/* Tier 4 — Phase 3 Event Tracking & Audio Telemetry Transparency */}
      <section
        aria-label="Chỉ số học liệu chờ Phase 3"
        className="rounded-lg border border-[#E5E7EB] bg-white p-5"
      >
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-[#111827]">
              Chỉ số hành vi học liệu (Phase 3 · Event Tracking)
            </h2>
            <p className="mt-0.5 text-xs text-[#6B7280]">
              Hiển thị minh bạch N/A cho các chỉ số chưa có sự kiện thu thập, tránh ước lượng sai sự thật.
            </p>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-md border border-[#E5E7EB] bg-[#FAFAFA] px-2.5 py-1 text-xs text-[#374151] tabular-nums">
            <FileAudio2 className="h-3.5 w-3.5 text-[#6B7280]" aria-hidden="true" />
            <span>
              Audio trong bài thi:{' '}
              <strong>
                {analytics.audioUsageViewAvailable
                  ? `${analytics.examAudioTotalPlays ?? 0} lượt phát (${analytics.examAudioPlayRecords ?? 0} bản ghi)`
                  : 'N/A · View bảo mật chưa bật'}
              </strong>
            </span>
          </span>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {analytics.pendingPhase3Metrics.map((metric) => (
            <div
              key={metric.key}
              className="rounded-lg border border-[#E5E7EB] bg-[#FAFAFA] p-3.5"
            >
              <div className="flex items-start justify-between gap-2">
                <p className="text-xs font-medium text-[#374151]">{metric.label}</p>
                <span className="shrink-0 whitespace-nowrap rounded bg-white px-2 py-0.5 text-xs font-semibold text-[#6B7280] ring-1 ring-[#E5E7EB]">
                  {metric.valueLabel}
                </span>
              </div>
              <p className="mt-2 inline-flex items-center gap-1 text-[11px] font-medium text-amber-800">
                <AlertTriangle className="h-3 w-3 shrink-0 text-amber-600" aria-hidden="true" />
                <span>{metric.note}</span>
              </p>
              <p className="mt-1 text-[11px] leading-relaxed text-[#6B7280]">
                {metric.formulaTooltip}
              </p>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
