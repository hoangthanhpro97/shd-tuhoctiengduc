'use client';

import { ArrowRight, ChevronDown, ChevronUp } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import type { DashboardTabKey } from '../../lib/dashboard-analytics';
import type { DashboardKpiData, WrongQuestionItem } from '../../lib/server/kpi-service';
import { DataTable, StatusBadge, type DataTableColumn } from '../ui';
import { DistributionBarChart, ScoreHistogramChart } from '../ui/charts';

export interface DashboardTabPanelProps {
  tab: Exclude<DashboardTabKey, 'overview'>;
  data: DashboardKpiData;
  isTeacher: boolean;
  onOpenMissingResults: () => void;
}

const PHASE_PREVIEW_CONFIG: Record<
  Exclude<DashboardTabKey, 'overview' | 'academic'>,
  {
    title: string;
    phaseBadge: string;
    description: string;
    metricsSummary: readonly string[];
    ctaHref?: string;
    ctaLabel?: string;
  }
> = {
  learners: {
    title: 'Phân tích Học viên (Cohort, Độ tuổi & Mục tiêu)',
    phaseBadge: 'Dự kiến mở khóa chi tiết ở Phase 2 & Phase 4',
    description:
      'Tổng hợp cơ cấu học viên định danh, khách truy cập ẩn danh, tỷ lệ xác thực OTP, học viên thi nhiều lần và đường giữ chân Cohort D1/D7/D30.',
    metricsSummary: [
      '6 chỉ số sẵn sàng dữ liệu (tổng học viên, mới theo ngày, độ tuổi <18, mục tiêu, OTP, quay lại thi).',
      '3 chỉ số đang ở phạm vi một phần (DAU/WAU/MAU phiên thi).',
      'Retention D1/D7/D30 chờ hoàn thiện Event Tracking ở Phase 3–4.',
    ],
    ctaHref: '/students',
    ctaLabel: 'Mở danh sách Học viên',
  },
  engagement: {
    title: 'Hành vi Học tập & Sử dụng 7 Chế độ',
    phaseBadge: 'Chờ Web Learning Event Tracking (Phase 3–4)',
    description:
      'Đo lường lượt dùng Online Test, Hören, Lesen, Schreiben, Sprechen, Diktat, Shadowing, lượt nghe hết Audio và bản đồ nhiệt khung giờ học GMT+7.',
    metricsSummary: [
      'Hiện mới ghi nhận hành vi làm bài thi thử (tỷ lệ bỏ dở bài thi đang khả dụng).',
      '6 chỉ số luyện tập kỹ năng, thời gian từng câu hỏi và phát Audio đang giữ trạng thái N/A cho tới khi nối Event Tracking an toàn ở Phase 3.',
    ],
    ctaHref: '/lessons',
    ctaLabel: 'Xem kho Bài học tự học',
  },
  content: {
    title: 'Chất lượng Kho Học liệu & Tiến độ 47 Đề',
    phaseBadge: 'Dự kiến mở rộng đầy đủ ở Phase 2',
    description:
      'Theo dõi tiến độ xuất bản so với mục tiêu 47 đề Full Test và 300 file Audio MP3, quy trình duyệt 4 bước, bài học 7 chế độ và tệp thiếu metadata.',
    metricsSummary: [
      'Hiện có dữ liệu sẵn sàng cho đề đã xuất bản, bản nháp quá hạn > 48h, kho bài học và danh sách đề thi.',
      'Dung lượng chi tiết R2 sẽ đầy đủ sau khi bổ sung metadata cho 117 tệp âm thanh seed.',
    ],
    ctaHref: '/exams',
    ctaLabel: 'Mở Ngân hàng đề thi',
  },
  growth: {
    title: 'Tăng trưởng, 5 Nhóm Vòng đời & Tuân thủ Consent',
    phaseBadge: 'Mở rộng bảng phân tích đầy đủ ở Phase 2',
    description:
      'Phễu người học duy nhất, 6 chỉ số Consent & Phụ huynh <18 tách bạch, phân bố 5 nhóm vòng đời Lead Proposal v3.0 và trạng thái tích hợp CRM / GA4.',
    metricsSummary: [
      'Phễu Unique Cohort bước 1–4 và 6 chỉ số Consent đang hoạt động trực tiếp trên dữ liệu thật.',
      'One Center CRM thật, nguồn SEO/UTM (GA4) và CAC giữ trạng thái N/A cho tới R2.',
    ],
    ctaHref: '/leads',
    ctaLabel: 'Mở quản lý Lead CRM',
  },
  operations: {
    title: 'Vận hành Hệ thống, Hàng đợi CRM & Kiểm toán PII',
    phaseBadge: 'Mở rộng bảng kiểm toán chi tiết ở Phase 2',
    description:
      'Giám sát độ trễ cơ sở dữ liệu, cô lập môi trường Demo/Production, hàng đợi đồng bộ CRM, cảnh báo giới hạn mở khóa SĐT (HTTP 429) và yêu cầu dữ liệu cá nhân.',
    metricsSummary: [
      'Trạng thái kết nối trực tiếp, hàng đợi bản nháp và hàng đợi CRM đã hiển thị tại Tổng quan.',
      'Bảng nhật ký truy cập SĐT, tỷ lệ rate-limit và phiên nhân sự sẽ gom thành tab chuyên sâu ở Phase 2.',
    ],
    ctaHref: '/staff',
    ctaLabel: 'Mở Nhân sự & Kiểm toán',
  },
};

export function DashboardSecondaryTabPanel({
  tab,
  data,
  isTeacher,
  onOpenMissingResults,
}: DashboardTabPanelProps) {
  const [showAllWrongQuestions, setShowAllWrongQuestions] = useState(false);

  if (tab === 'academic') {
    const wrongQuestionColumns: DataTableColumn<WrongQuestionItem>[] = [
      {
        key: 'examSkill',
        header: 'Đề thi & Kỹ năng',
        render: (row) => (
          <div>
            <StatusBadge label={row.skill} tone="neutral" />
            <p className="mt-1 text-xs font-semibold text-[#111827]">{row.examSlug}</p>
            <p className="text-[11px] text-[#6B7280]">{row.sectionTitle}</p>
          </div>
        ),
      },
      {
        key: 'prompt',
        header: 'Mã câu & Nội dung',
        render: (row) => (
          <div className="max-w-md">
            <p className="text-xs font-semibold text-[#111827]">{row.sourceQuestionId}</p>
            <p className="mt-0.5 line-clamp-2 text-xs text-[#6B7280]">{row.promptText}</p>
          </div>
        ),
      },
      {
        key: 'attemptCount',
        header: 'Lượt chấm',
        align: 'right',
        className: 'whitespace-nowrap',
        render: (row) => (
          <div className="inline-flex flex-col items-end gap-1 whitespace-nowrap">
            <span className="font-semibold text-[#111827] tabular-nums">{row.attemptCount}</span>
            {row.isSmallSample && (
              <StatusBadge label="Mẫu nhỏ (<5)" tone="warning" className="whitespace-nowrap" />
            )}
          </div>
        ),
      },
      {
        key: 'wrongCount',
        header: 'Số lượt sai',
        align: 'right',
        className: 'whitespace-nowrap',
        render: (row) => (
          <span className="font-semibold text-[#111827] tabular-nums">{row.wrongCount}</span>
        ),
      },
      {
        key: 'wrongRatePct',
        header: 'Tỷ lệ sai',
        align: 'right',
        className: 'whitespace-nowrap',
        render: (row) => (
          <StatusBadge label={`${row.wrongRatePct}%`} tone="danger" className="whitespace-nowrap" />
        ),
      },
    ];

    const visibleWrongQuestions = showAllWrongQuestions
      ? data.academic.topWrongQuestions
      : data.academic.topWrongQuestions.slice(0, 5);
    const hasMoreWrongQuestions = data.academic.topWrongQuestions.length > 5;

    return (
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#E5E7EB] bg-[#FAFAFA] px-4 py-3 text-xs">
          <div>
            <p className="font-semibold text-[#111827]">
              Không gian Học thuật — Đối soát điểm số &amp; Câu hỏi sai
            </p>
            <p className="mt-0.5 text-[#6B7280]">
              Phân tách rạch ròi Full Test và Luyện kỹ năng đơn; biểu đồ phân bố điểm thang 100 và ma trận Teil sẽ bổ sung hoàn chỉnh ở Phase 2.
            </p>
          </div>
          {data.executive.openSubmittedMissingResultCount > 0 && (
            <button
              type="button"
              onClick={onOpenMissingResults}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-amber-300 bg-white px-3 font-semibold text-amber-800 transition-colors hover:bg-amber-50 tabular-nums"
            >
              <span>Đối soát {data.executive.openSubmittedMissingResultCount} lượt thiếu điểm</span>
            </button>
          )}
        </div>

        <div className="overflow-hidden rounded-lg border border-[#E5E7EB] bg-white">
          <div className="grid grid-cols-1 divide-y divide-[#E5E7EB] sm:grid-cols-2 xl:grid-cols-4 xl:divide-x xl:divide-y-0">
            <article className="p-4">
              <p className="text-xs font-medium text-[#6B7280]">Điểm TB (Full Test)</p>
              <p className="mt-1.5 text-2xl font-semibold text-[#111827] tabular-nums">
                {data.academic.fullTest.averageScorePct !== null
                  ? `${data.academic.fullTest.averageScorePct}%`
                  : 'N/A'}
              </p>
              <p className="mt-1 text-[11px] text-[#6B7280] tabular-nums">
                {data.academic.fullTest.gradedCount} lượt Full Test đã chấm
              </p>
            </article>
            <article className="p-4">
              <p className="text-xs font-medium text-[#6B7280]">Điểm TB (Kỹ năng đơn)</p>
              <p className="mt-1.5 text-2xl font-semibold text-[#111827] tabular-nums">
                {data.academic.skillOnly.averageScorePct !== null
                  ? `${data.academic.skillOnly.averageScorePct}%`
                  : 'N/A'}
              </p>
              <p className="mt-1 text-[11px] text-[#6B7280] tabular-nums">
                {data.academic.skillOnly.gradedCount} lượt kỹ năng đã chấm
              </p>
            </article>
            <article className="p-4">
              <p className="text-xs font-medium text-[#6B7280]">Tỷ lệ đạt chuẩn Full Test</p>
              <p className="mt-1.5 text-2xl font-semibold text-[#111827] tabular-nums">
                {data.academic.passRatePct !== null ? `${data.academic.passRatePct}%` : 'N/A'}
              </p>
              <p className="mt-1 text-[11px] text-[#6B7280]">
                Không hạ cấp sai lệch nhãn CEFR
              </p>
            </article>
            <article className="p-4">
              <p className="text-xs font-medium text-[#6B7280]">Lượt nộp thiếu kết quả</p>
              <p className="mt-1.5 text-2xl font-semibold text-amber-700 tabular-nums">
                {data.executive.openSubmittedMissingResultCount}
              </p>
              <p className="mt-1 text-[11px] text-[#6B7280]">
                Ghi nhận trung thực để đối soát
              </p>
            </article>
          </div>
        </div>

        <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-12">
          <div className="space-y-5 lg:col-span-4">
            <div className="rounded-lg border border-[#E5E7EB] bg-white p-5">
              <h3 className="text-sm font-semibold text-[#111827]">
                Lượt thi &amp; Đề xuất bản theo chuẩn
              </h3>
              <p className="mt-0.5 text-xs text-[#6B7280]">
                Tổng hợp theo chuẩn khảo thí và trình độ CEFR.
              </p>
              <div className="mt-4">
                <DistributionBarChart
                  ariaLabel="Phân bố lượt thi theo chuẩn khảo thí"
                  items={data.academic.distribution.map((item) => ({
                    key: `${item.standardCode}-${item.levelCode}`,
                    label: item.label,
                    value: item.attempts,
                    meta: `${item.publishedExams} đề`,
                    color: '#111827',
                  }))}
                />
              </div>
            </div>

            {data.teacherWorkspace && (
              <div className="rounded-lg border border-[#E5E7EB] bg-white p-5">
                <h3 className="text-sm font-semibold text-[#111827]">
                  Phân bố điểm thang 100
                </h3>
                <p className="mt-0.5 text-xs text-[#6B7280]">
                  5 dải điểm thực tế của bài thi đã chấm.
                </p>
                <div className="mt-3">
                  <ScoreHistogramChart
                    buckets={data.teacherWorkspace.scoreHistogram}
                    ariaLabel="Phân bố điểm thang 100 trên tab Học thuật"
                  />
                </div>
              </div>
            )}
          </div>

          <div className="space-y-3 lg:col-span-8">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-[#111827]">
                  Top câu hỏi hay sai nhất
                </h3>
                <p className="mt-0.5 text-xs text-[#6B7280]">
                  Thống kê câu sai thực tế từ các bài đã chấm (luôn ẩn đáp án gốc).
                </p>
              </div>
              {data.academic.hasSmallSampleWrongQuestions && (
                <StatusBadge label="Có câu cỡ mẫu nhỏ (<5 lượt chấm)" tone="warning" />
              )}
            </div>

            <DataTable
              columns={wrongQuestionColumns}
              rows={visibleWrongQuestions}
              rowKey={(row) => `${row.examSlug}-${row.sourceQuestionId}`}
              emptyTitle="Chưa phát sinh câu trả lời sai"
              emptyDescription="Khi học viên hoàn thành và có kết quả chấm, các câu có tỷ lệ sai cao sẽ hiện ở đây."
            />

            {hasMoreWrongQuestions && (
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => setShowAllWrongQuestions((prev) => !prev)}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#E5E7EB] bg-white px-3 text-xs font-medium text-[#374151] transition-colors hover:bg-[#FAFAFA] hover:text-[#111827] tabular-nums"
                >
                  {showAllWrongQuestions ? (
                    <>
                      <ChevronUp className="h-3.5 w-3.5 text-[#6B7280]" aria-hidden="true" />
                      <span>Thu gọn (Top 5)</span>
                    </>
                  ) : (
                    <>
                      <ChevronDown className="h-3.5 w-3.5 text-[#6B7280]" aria-hidden="true" />
                      <span>Xem thêm ({data.academic.topWrongQuestions.length - 5} câu)</span>
                    </>
                  )}
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  // Strict RBAC guard if non-permitted tab was passed
  if (isTeacher && tab === 'growth') {
    return null;
  }

  const config = PHASE_PREVIEW_CONFIG[tab];
  return (
    <section className="rounded-lg border border-[#E5E7EB] bg-white p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="max-w-2xl space-y-1.5">
          <StatusBadge dot tone="info" label={config.phaseBadge} />
          <h2 className="pt-1 text-base font-semibold text-[#111827]">{config.title}</h2>
          <p className="text-xs leading-relaxed text-[#6B7280]">{config.description}</p>
        </div>

        {config.ctaHref && config.ctaLabel && (
          <Link
            href={config.ctaHref}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#E5E7EB] bg-white px-3.5 text-xs font-semibold text-[#111827] transition-colors hover:bg-[#FAFAFA]"
          >
            <span>{config.ctaLabel}</span>
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        )}
      </div>

      <ul className="mt-4 space-y-2 border-t border-[#E5E7EB] pt-4 text-xs text-[#374151]">
        {config.metricsSummary.map((line) => (
          <li key={line} className="flex items-start gap-2">
            <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[#9CA3AF]" aria-hidden="true" />
            <span>{line}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
