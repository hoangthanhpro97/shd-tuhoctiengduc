'use client';

import { ArrowRight } from 'lucide-react';
import Link from 'next/link';
import type { DashboardTabKey } from '../../lib/dashboard-analytics';
import type { DashboardKpiData, TeacherWorkspaceData } from '../../lib/server/kpi-service';
import { EmptyState, StatusBadge } from '../ui';
import {
  DistributionBarChart,
  DONUT_PALETTE,
  DonutChart,
  ScoreHistogramChart,
  type HistogramBucket,
} from '../ui/charts';
import { DashboardActionCenterCard } from './DashboardActionCenterCard';
import { ExecutiveKpiCard } from './ExecutiveKpiCard';

export interface TeacherAcademicWorkspaceProps {
  data: DashboardKpiData;
  workspace: TeacherWorkspaceData;
  onOpenMissingResults: () => void;
  onSelectTab: (tab: DashboardTabKey) => void;
}

/**
 * Dedicated Academic Workspace for `teacher` ("Trung tâm học thuật").
 * Strictly Zero-PII (no Lead/Consent metrics) and hides Admin infrastructure panels.
 */
export function TeacherAcademicWorkspace({
  data,
  workspace,
  onOpenMissingResults,
  onSelectTab,
}: TeacherAcademicWorkspaceProps) {
  const { contentHealth } = data.executive;
  const mediaReviewCount =
    contentHealth.lessonsMissingAudioFkCount + contentHealth.audioMissingSizeCount;

  const gradedSub =
    data.academic.averageScorePct !== null
      ? `ĐTB Full Test: ${data.academic.averageScorePct}%`
      : data.academic.skillOnly.gradedCount > 0
        ? `ĐTB Kỹ năng: ${data.academic.skillOnly.averageScorePct ?? 'N/A'}%`
        : 'Chưa có lượt chấm hoàn chỉnh';

  const histogramBuckets: HistogramBucket[] = workspace.scoreHistogram.map((bucket) => ({
    key: bucket.key,
    label: bucket.label,
    min: bucket.min,
    max: bucket.max,
    count: bucket.count,
    pct: bucket.pct,
    isPassingRange: bucket.isPassingRange,
  }));

  const contentDonutSlices = workspace.publishedContentSlices.map((slice, idx) => ({
    key: slice.key,
    label: slice.label,
    value: slice.count,
    subLabel: slice.key === 'exams' ? 'Ngân hàng đề' : 'Bài học kỹ năng',
    color: DONUT_PALETTE[idx % DONUT_PALETTE.length]!,
  }));

  const totalPublishedUnits = workspace.publishedContentSlices.reduce(
    (sum, s) => sum + s.count,
    0,
  );

  const skillItems = workspace.skillPerformance.map((skill) => ({
    key: skill.skillCode,
    label: skill.skillName,
    value: skill.avgScorePct ?? 0,
    maxTarget: 100,
    meta: `${skill.sectionCount} phần thi${skill.isSmallSample ? ' · Mẫu nhỏ (<5)' : ''}`,
    color:
      skill.avgScorePct !== null && skill.avgScorePct >= 60 ? '#0F766E' : '#DA2527',
  }));

  const topWrongPreview = data.academic.topWrongQuestions.slice(0, 3);

  return (
    <div className="space-y-5">
      {/* Tier 1 — 4 Priority Academic KPIs */}
      <section aria-label="Chỉ số công việc học thuật của Giảng viên">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <ExecutiveKpiCard
            title="Đề chờ kiểm duyệt"
            value={workspace.pendingDraftsTotal}
            subLabel={`${workspace.draftsNeedingEditCount} cần sửa · ${workspace.draftsAwaitingReviewCount} chờ duyệt (${workspace.stalePendingOver48h} quá 48h)`}
            tooltipText="Tổng số bản nháp đề thi đang soạn thảo, bị trả lại hoặc chờ Giảng viên/Quản trị viên phê duyệt xuất bản."
          />

          <ExecutiveKpiCard
            title="Bài học xuất bản"
            value={contentHealth.publishedLessons}
            subLabel="5 kỹ năng luyện tập tự học"
            tooltipText="Số bài học tự học đang ở trạng thái phát hành chính thức trên nền tảng Web tự học."
          />

          <ExecutiveKpiCard
            title="Lượt thi đã chấm điểm"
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
            tooltipText="Số lượt làm bài đã có kết quả chấm chính thức (không kèm thông tin định danh học viên). Nhấn cảnh báo để mở danh sách lượt nộp thiếu kết quả."
          />

          <ExecutiveKpiCard
            title="Học liệu cần rà soát"
            value={mediaReviewCount}
            subLabel={`${contentHealth.lessonsMissingAudioFkCount}/${contentHealth.publishedLessons} bài âm thanh thiếu tài nguyên · ${contentHealth.audioMissingSizeCount} tệp thiếu dung lượng`}
            tooltipText="Tổng số bài học kỹ năng nghe/nói chưa gắn liên kết tệp âm thanh và các tệp âm thanh chưa cập nhật đủ thông số kỹ thuật."
          />
        </div>
      </section>

      {/* Tier 2 — Skill Performance + 5-Bucket Score Histogram */}
      <section
        aria-label="Phân tích năng lực theo kỹ năng và phân bố điểm"
        className="grid grid-cols-1 items-start gap-5 lg:grid-cols-12"
      >
        <div className="rounded-lg border border-[#E5E7EB] bg-white p-5 lg:col-span-6">
          <div className="mb-4 flex flex-wrap items-start justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-[#111827]">
                Kết quả trung bình theo kỹ năng
              </h2>
              <p className="mt-0.5 text-xs text-[#6B7280]">
                Điểm phần trăm bình quân từng kỹ năng đã chấm (không suy diễn nhãn CEFR).
              </p>
            </div>
            <button
              type="button"
              onClick={() => onSelectTab('academic')}
              className="inline-flex items-center gap-1 whitespace-nowrap text-xs font-semibold text-[#111827] hover:text-[#DA2527]"
            >
              <span>Xem câu hay sai</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>

          <DistributionBarChart
            ariaLabel="Điểm trung bình theo kỹ năng"
            valueFormat="percent"
            items={skillItems}
            emptyTitle="Chưa có dữ liệu điểm thành phần theo kỹ năng"
          />
        </div>

        <div className="rounded-lg border border-[#E5E7EB] bg-white p-5 lg:col-span-6">
          <div className="mb-4">
            <h2 className="text-sm font-semibold text-[#111827]">
              Phân bố điểm thi (thang 100)
            </h2>
            <p className="mt-0.5 text-xs text-[#6B7280]">
              Phân nhóm 5 khoảng điểm của các lượt thi đã có kết quả chấm chính thức.
            </p>
          </div>

          <ScoreHistogramChart
            buckets={histogramBuckets}
            ariaLabel="Biểu đồ phân bố điểm thi thang 100 theo 5 dải"
            valueFormat="integer"
          />
        </div>
      </section>

      {/* Tier 3 — Content Progress + Question Quality (7/12) & Academic Action Center (5/12) */}
      <section
        aria-label="Tiến độ xuất bản học liệu và công việc Giảng viên"
        className="grid grid-cols-1 items-start gap-5 lg:grid-cols-12"
      >
        <div className="space-y-5 lg:col-span-7">
          <div className="rounded-lg border border-[#E5E7EB] bg-white p-5">
            <div className="mb-4 flex flex-wrap items-start justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold text-[#111827]">
                  Tình trạng kho học liệu &amp; đề thi
                </h2>
                <p className="mt-0.5 text-xs text-[#6B7280]">
                  {contentHealth.publishedExams} đề thi · {contentHealth.publishedLessons} bài học (tổng{' '}
                  {totalPublishedUnits.toLocaleString('vi-VN')} đơn vị xuất bản).
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <Link
                  href="/media"
                  className="inline-flex items-center gap-1 whitespace-nowrap text-xs font-semibold text-[#6B7280] hover:text-[#DA2527]"
                >
                  <span>Kho tài nguyên</span>
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
                <Link
                  href="/exams"
                  className="inline-flex items-center gap-1 whitespace-nowrap text-xs font-semibold text-[#111827] hover:text-[#DA2527]"
                >
                  <span>Ngân hàng đề</span>
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              </div>
            </div>

            <DonutChart
              slices={contentDonutSlices}
              centerValue={totalPublishedUnits.toLocaleString('vi-VN')}
              centerLabel={`${contentHealth.publishedExams} đề · ${contentHealth.publishedLessons} bài`}
              ariaLabel="Cơ cấu học liệu đã xuất bản"
              emptyTitle="Chưa có học liệu xuất bản"
            />
          </div>

          <div className="rounded-lg border border-[#E5E7EB] bg-white p-5">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold text-[#111827]">
                  Nhóm câu hỏi cần lưu ý
                </h2>
                <p className="mt-0.5 text-xs text-[#6B7280]">
                  Trích xuất câu hỏi có tỷ lệ sai cao để Giảng viên rà soát đề thi.
                </p>
              </div>
              <button
                type="button"
                onClick={() => onSelectTab('academic')}
                className="inline-flex items-center gap-1 whitespace-nowrap text-xs font-semibold text-[#111827] hover:text-[#DA2527]"
              >
                <span>Mở báo cáo đầy đủ</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>

            {topWrongPreview.length === 0 ? (
              <EmptyState
                title="Chưa phát sinh câu hỏi sai"
                description="Khi có bài làm được chấm theo từng câu, thống kê tỷ lệ sai sẽ xuất hiện tại đây."
              />
            ) : (
              <ul className="divide-y divide-[#E5E7EB]/80">
                {topWrongPreview.map((item) => (
                  <li
                    key={`${item.examSlug}-${item.sourceQuestionId}`}
                    className="flex flex-wrap items-center justify-between gap-2 py-2.5 first:pt-0 last:pb-0 text-xs"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <StatusBadge label={item.skill} tone="neutral" />
                        <span className="font-semibold text-[#111827]">{item.sourceQuestionId}</span>
                        <span className="text-[#6B7280]">· {item.examSlug}</span>
                      </div>
                      <p className="mt-1 truncate text-[11px] text-[#6B7280]">{item.promptText}</p>
                    </div>
                    <div className="flex shrink-0 items-center gap-2 tabular-nums">
                      {item.isSmallSample && (
                        <StatusBadge label="Mẫu nhỏ (<5)" tone="warning" className="whitespace-nowrap" />
                      )}
                      <StatusBadge
                        label={`Sai ${item.wrongRatePct}% (${item.wrongCount}/${item.attemptCount})`}
                        tone="danger"
                        className="whitespace-nowrap"
                      />
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>

        <DashboardActionCenterCard
          title="Hàng đợi công việc học thuật"
          subtitle="Ưu tiên xử lý bản nháp đề thi, đối soát thiếu điểm và rà soát bài học âm thanh."
          items={workspace.actionItems}
          onOpenMissingResults={onOpenMissingResults}
          className="lg:col-span-5"
        />
      </section>
    </div>
  );
}
