'use client';

import { AlertTriangle, BookOpenCheck, ChevronDown, ChevronUp, Eye, Filter } from 'lucide-react';
import { useMemo, useState } from 'react';
import type {
  DashboardAcademicScopeFilter,
  DashboardAcademicSkillFilter,
  DashboardDateRange,
} from '../../lib/dashboard-analytics';
import type {
  AcademicAnalyticsData,
  DashboardKpiData,
  WrongQuestionItem,
} from '../../lib/server/kpi-service';
import { DataTable, EmptyState, StatusBadge, type DataTableColumn } from '../ui';
import {
  DistributionBarChart,
  ScoreHistogramChart,
  TrendComparisonChart,
  type HistogramBucket,
  type TrendPoint,
} from '../ui/charts';
import { ExecutiveKpiCard } from './ExecutiveKpiCard';

export interface AcademicAnalyticsTabProps {
  data: DashboardKpiData;
  range: DashboardDateRange;
  skill: DashboardAcademicSkillFilter;
  examScope: DashboardAcademicScopeFilter;
  onFilterChange: (
    nextSkill: DashboardAcademicSkillFilter,
    nextExamScope: DashboardAcademicScopeFilter,
  ) => void;
  onOpenMissingResults: () => void;
  isReadOnlyAuditor?: boolean;
  canViewAcademicTab?: boolean;
}

type ScoreTrendMetric = 'pass_rate' | 'avg_score';
type SampleThresholdMode = 'all' | 'min5';

const SKILL_OPTIONS: ReadonlyArray<{ value: DashboardAcademicSkillFilter; label: string }> = [
  { value: 'all', label: 'Tất cả kỹ năng' },
  { value: 'hoeren', label: 'Hören (Nghe)' },
  { value: 'lesen', label: 'Lesen (Đọc)' },
  { value: 'schreiben', label: 'Schreiben (Viết)' },
  { value: 'sprechen', label: 'Sprechen (Nói)' },
];

const SCOPE_OPTIONS: ReadonlyArray<{ value: DashboardAcademicScopeFilter; label: string }> = [
  { value: 'all', label: 'Tất cả loại đề' },
  { value: 'full_test', label: 'Full Test' },
  { value: 'skill_only', label: 'Kỹ năng đơn' },
];

const WRONG_QUESTION_COLUMNS: DataTableColumn<WrongQuestionItem>[] = [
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

export function AcademicAnalyticsTab({
  data,
  range,
  skill,
  examScope,
  onFilterChange,
  onOpenMissingResults,
  isReadOnlyAuditor = false,
  canViewAcademicTab = true,
}: AcademicAnalyticsTabProps) {
  const [trendMetric, setTrendMetric] = useState<ScoreTrendMetric>('pass_rate');
  const [sampleMode, setSampleMode] = useState<SampleThresholdMode>('all');
  const [showAllWrongQuestions, setShowAllWrongQuestions] = useState(false);

  const deep: AcademicAnalyticsData | null | undefined = data.academicAnalytics;
  const usingSubFilters = skill !== 'all' || examScope !== 'all';

  const totalAttempts = deep?.totalAttempts ?? data.academic.totalAttempts;
  const fullTestAttempts = deep?.fullTestAttempts ?? data.academic.fullTest.totalAttempts;
  const skillOnlyAttempts = deep?.skillOnlyAttempts ?? data.academic.skillOnly.totalAttempts;
  const completedAttempts = deep?.completedAttempts ?? data.academic.completedAttempts;
  const completionRatePct = deep?.completionRatePct ?? data.academic.completionRatePct;
  const gradedCount = deep?.gradedCount ?? data.academic.gradedCount;
  const fullTestGradedCount = deep?.fullTestGradedCount ?? data.academic.fullTest.gradedCount;
  const fullTestAvgPct =
    deep?.fullTestAverageScorePct ?? data.academic.fullTest.averageScorePct;
  const skillOnlyGradedCount = deep?.skillOnlyGradedCount ?? data.academic.skillOnly.gradedCount;
  const skillOnlyAvgPct =
    deep?.skillOnlyAverageScorePct ?? data.academic.skillOnly.averageScorePct;
  const passRatePct = deep?.passRatePct ?? data.academic.passRatePct;
  const missingResultsCount =
    deep?.missingResultsCount ?? data.executive.openSubmittedMissingResultCount;

  const histogramBuckets: HistogramBucket[] = useMemo(() => {
    if (deep?.scoreHistogram) return deep.scoreHistogram;
    if (data.teacherWorkspace?.scoreHistogram) return data.teacherWorkspace.scoreHistogram;
    return [];
  }, [deep, data.teacherWorkspace]);

  const rawWrongQuestions: WrongQuestionItem[] =
    usingSubFilters && deep
      ? deep.filteredTopWrongQuestions
      : data.academic.topWrongQuestions;

  const wrongQuestionsFiltered = useMemo(() => {
    if (sampleMode === 'min5') {
      return rawWrongQuestions.filter((q) => q.attemptCount >= 5);
    }
    return rawWrongQuestions;
  }, [rawWrongQuestions, sampleMode]);

  if (!canViewAcademicTab) {
    return (
      <EmptyState
        title="Không hiển thị phân tích học thuật chi tiết cho vai trò này"
        description="Theo ma trận phân quyền, chỉ Quản trị viên, Giảng viên và Kiểm toán viên truy cập phân khu Học thuật chi tiết."
      />
    );
  }

  const visibleWrongQuestions = showAllWrongQuestions
    ? wrongQuestionsFiltered
    : wrongQuestionsFiltered.slice(0, 5);
  const hasMoreWrongQuestions = wrongQuestionsFiltered.length > 5;

  const scoreTrendPoints: TrendPoint[] = (deep?.scoreTrend ?? []).map((point) => ({
    key: point.dateKey,
    label: point.label,
    fullLabel: point.fullLabel,
    value:
      trendMetric === 'pass_rate'
        ? (point.passRatePct ?? 0)
        : (point.avgScorePct ?? 0),
    previousValue: null,
  }));

  const gradedSkillItems = (deep?.skillPerformance ?? []).filter((s) => s.avgScorePct !== null);
  const pendingOrNaSkills = (deep?.skillPerformance ?? []).filter((s) => s.avgScorePct === null);

  const skillDistributionItems = gradedSkillItems.map((s) => ({
    key: s.skillCode,
    label: s.skillName,
    value: s.avgScorePct ?? 0,
    maxTarget: 100,
    meta: s.statusNote,
    color: s.avgScorePct !== null && s.avgScorePct >= 60 ? '#059669' : '#DA2527',
  }));

  const teilWeaknessItems = (deep?.teilWeaknesses ?? []).map((item) => ({
    key: item.key,
    label: `${(item.standardCode ?? '').toUpperCase()} ${item.levelCode ?? ''} · ${item.sectionTitle}`,
    value: item.wrongRatePct,
    maxTarget: 100,
    meta: `${item.wrongItemsCount}/${item.gradedItemsCount} câu sai${
      item.isSmallSample ? ' · Mẫu nhỏ (<5)' : ''
    }`,
    color: item.wrongRatePct >= 50 ? '#DA2527' : '#D97706',
  }));

  return (
    <div className="space-y-5">
      {/* Contextual Academic Filter Bar + Scope Note */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#E5E7EB] bg-[#FAFAFA] px-4 py-3 text-xs">
        <div className="flex flex-wrap items-center gap-2.5">
          <BookOpenCheck className="h-4 w-4 shrink-0 text-[#4B5563]" aria-hidden="true" />
          <div>
            <p className="font-semibold text-[#111827]">
              Không gian Học thuật — Phân tách Full Test &amp; Kỹ năng đơn (Zero Answer-Key)
            </p>
            <p className="mt-0.5 text-[#6B7280]">
              Phân tích năng lực theo thang điểm 100 và chuẩn khảo thí; không bao giờ hạ cấp nhãn CEFR và không lộ đáp án gốc.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#6B7280]">
            <Filter className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Bộ lọc học thuật:</span>
          </span>

          <select
            aria-label="Lọc theo kỹ năng học thuật"
            value={skill}
            onChange={(e) =>
              onFilterChange(e.target.value as DashboardAcademicSkillFilter, examScope)
            }
            className="h-8 rounded-lg border border-[#E5E7EB] bg-white px-2.5 text-xs font-medium text-[#374151] outline-none hover:bg-slate-50 focus:border-[#DA2527]"
          >
            {SKILL_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>

          <select
            aria-label="Lọc theo loại đề thi"
            value={examScope}
            onChange={(e) =>
              onFilterChange(skill, e.target.value as DashboardAcademicScopeFilter)
            }
            className="h-8 rounded-lg border border-[#E5E7EB] bg-white px-2.5 text-xs font-medium text-[#374151] outline-none hover:bg-slate-50 focus:border-[#DA2527]"
          >
            {SCOPE_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>

          {isReadOnlyAuditor && (
            <span className="inline-flex h-8 items-center gap-1 whitespace-nowrap rounded-lg border border-[#E5E7EB] bg-white px-2.5 text-xs font-medium text-[#374151]">
              <Eye className="h-3.5 w-3.5 text-[#6B7280]" aria-hidden="true" />
              <span>Chỉ đọc</span>
            </span>
          )}
        </div>
      </div>

      {/* Tier 1 — 5 Academic KPIs */}
      <section aria-label="Dải chỉ số học thuật chuyên sâu">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <ExecutiveKpiCard
            title="Tổng lượt thi"
            value={totalAttempts}
            comparison={deep?.attemptsComparison}
            subLabel={`${fullTestAttempts} Full Test · ${skillOnlyAttempts} Kỹ năng đơn`}
            tooltipText="Tổng số lượt bắt đầu thi trong kỳ theo chuẩn, kỹ năng và loại đề đang chọn."
          />

          <ExecutiveKpiCard
            title="Tỷ lệ hoàn thành"
            value={completionRatePct !== null ? `${completionRatePct}%` : 'N/A'}
            isNa={completionRatePct === null}
            subLabel={
              missingResultsCount > 0
                ? `${completedAttempts}/${totalAttempts} lượt nộp (gồm ${missingResultsCount} thiếu kết quả)`
                : `${completedAttempts}/${totalAttempts} lượt đã nộp`
            }
            tooltipText="Số lượt đã nộp bài / tổng lượt bắt đầu thi (%). Hiển thị trung thực cả các lượt đã nộp đang chờ đối soát kết quả."
          />

          <ExecutiveKpiCard
            title="Điểm TB Full Test"
            value={fullTestAvgPct !== null ? `${fullTestAvgPct}%` : 'N/A'}
            isNa={fullTestAvgPct === null}
            comparison={deep?.fullTestScoreComparison}
            subLabel={
              skillOnlyGradedCount > 0
                ? `n = ${fullTestGradedCount} Full Test · Kỹ năng đơn: ${skillOnlyAvgPct ?? 'N/A'}% (n = ${skillOnlyGradedCount})`
                : `n = ${fullTestGradedCount} lượt Full Test đã chấm`
            }
            tooltipText="Điểm trung bình thang 100 của riêng các bài thi đầy đủ (Full Test) có kết quả chấm. Tách riêng hoàn toàn khỏi lượt luyện kỹ năng đơn."
          />

          <ExecutiveKpiCard
            title="Tỷ lệ đạt chuẩn"
            value={passRatePct !== null ? `${passRatePct}%` : 'N/A'}
            isNa={passRatePct === null}
            comparison={deep?.passRateComparison}
            subLabel={`${gradedCount > 0 && gradedCount < 5 ? 'Cỡ mẫu nhỏ (<5) · ' : ''}Ngưỡng chuẩn từng đề (n = ${gradedCount})`}
            tooltipText="Tỷ lệ bài thi đạt ngưỡng đỗ của từng chuẩn khảo thí (Goethe / ÖSD / TELC). Không suy diễn hay hạ cấp trình độ CEFR khi điểm thấp."
          />

          <ExecutiveKpiCard
            title="Lượt nộp thiếu kết quả"
            value={missingResultsCount}
            subLabel={
              missingResultsCount > 0
                ? 'Cần kiểm tra đối soát dữ liệu bài nộp'
                : 'Toàn bộ lượt nộp đều đã có điểm'
            }
            warningActionLabel={missingResultsCount > 0 ? 'Mở đối soát (0 PII)' : undefined}
            onWarningAction={onOpenMissingResults}
            tooltipText="Các lượt thi đã ghi nhận trạng thái nộp bài nhưng chưa có bản ghi kết quả chấm. Bấm để xem chi tiết đối soát không chứa thông tin cá nhân."
          />
        </div>
      </section>

      {/* Tier 2 Row 1 — Score Histogram & Score/Pass Trend (valueFormat="percent") */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <section className="rounded-lg border border-[#E5E7EB] bg-white p-5 lg:col-span-6">
          <h3 className="text-sm font-semibold text-[#111827]">
            Phân bố điểm thi thang 100
          </h3>
          <p className="mt-0.5 text-xs text-[#6B7280]">
            5 dải điểm liên tục không trùng lặp theo bộ lọc học thuật hiện hành.
          </p>
          <div className="mt-4">
            <ScoreHistogramChart
              ariaLabel="Phân bố điểm thi thang 100 theo bộ lọc học thuật"
              buckets={histogramBuckets}
              emptyTitle="Chưa có lượt chấm điểm theo bộ lọc hiện tại"
              emptyDescription="Hãy nới rộng khung thời gian hoặc chuyển bộ lọc Kỹ năng / Loại đề về Tất cả để xem phân bố điểm."
            />
          </div>
        </section>

        <section className="rounded-lg border border-[#E5E7EB] bg-white p-5 lg:col-span-6">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-[#111827]">
                Xu hướng Điểm TB &amp; Tỷ lệ đạt chuẩn
              </h3>
              <p className="mt-0.5 text-xs text-[#6B7280]">
                {range === 'all'
                  ? 'Thống kê theo các ngày phát sinh lượt chấm thực tế (GMT+7).'
                  : 'Chỉ vẽ tại các ngày phát sinh lượt chấm thực tế, không tạo điểm 0% giả.'}
              </p>
            </div>

            <div className="inline-flex rounded-lg border border-[#E5E7EB] bg-[#FAFAFA] p-0.5 text-xs">
              <button
                type="button"
                aria-pressed={trendMetric === 'pass_rate'}
                onClick={() => setTrendMetric('pass_rate')}
                className={`rounded-md px-2.5 py-1 transition-colors ${
                  trendMetric === 'pass_rate'
                    ? 'bg-white font-semibold text-[#111827] ring-1 ring-[#E5E7EB]'
                    : 'font-medium text-[#6B7280] hover:text-[#111827]'
                }`}
              >
                Tỷ lệ đạt chuẩn
              </button>
              <button
                type="button"
                aria-pressed={trendMetric === 'avg_score'}
                onClick={() => setTrendMetric('avg_score')}
                className={`rounded-md px-2.5 py-1 transition-colors ${
                  trendMetric === 'avg_score'
                    ? 'bg-white font-semibold text-[#111827] ring-1 ring-[#E5E7EB]'
                    : 'font-medium text-[#6B7280] hover:text-[#111827]'
                }`}
              >
                Điểm trung bình
              </button>
            </div>
          </div>

          <div className="mt-4">
            <TrendComparisonChart
              ariaLabel="Xu hướng điểm trung bình và tỷ lệ đạt chuẩn theo thời gian"
              metricLabel={trendMetric === 'pass_rate' ? 'Tỷ lệ đạt chuẩn' : 'Điểm trung bình'}
              unitLabel="%"
              valueFormat="percent"
              points={scoreTrendPoints}
              emptyTitle="Chưa có dữ liệu điểm chấm theo thời gian"
              emptyDescription="Khi có bài thi hoàn tất chấm điểm trong bộ lọc đang chọn, xu hướng sẽ tự động hiển thị."
              insufficientDataMessage="Mới ghi nhận dữ liệu chấm điểm tại 1 mốc ngày — chưa đủ tối thiểu 2 ngày để vẽ đường xu hướng tin cậy."
            />
          </div>
        </section>
      </div>

      {/* Tier 2 Row 2 — Skill Performance & Worst Teil */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <section className="rounded-lg border border-[#E5E7EB] bg-white p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-[#111827]">
                Năng lực theo Kỹ năng (Hören · Lesen · Schreiben · Sprechen)
              </h3>
              <p className="mt-0.5 text-xs text-[#6B7280]">
                Điểm trung bình % từng phần thi đã chấm; kỹ năng tự luận giữ N/A khi chưa chấm tự động.
              </p>
            </div>
          </div>

          <div className="mt-4 space-y-4">
            {skillDistributionItems.length > 0 ? (
              <DistributionBarChart
                ariaLabel="Điểm trung bình phần trăm theo từng kỹ năng"
                valueFormat="percent"
                items={skillDistributionItems}
              />
            ) : (
              <EmptyState
                title="Chưa có dữ liệu điểm theo kỹ năng trong bộ lọc"
                description="Khi có kết quả chấm phần thi thuộc bộ lọc hiện tại, năng lực từng kỹ năng sẽ hiển thị."
              />
            )}

            {pendingOrNaSkills.length > 0 && (
              <div className="space-y-1.5 border-t border-[#E5E7EB] pt-3">
                {pendingOrNaSkills.map((sk) => (
                  <div
                    key={sk.skillCode}
                    className="flex items-center justify-between gap-2 text-xs text-[#6B7280]"
                  >
                    <span className="font-medium text-[#374151]">{sk.skillName}</span>
                    <StatusBadge
                      label={sk.isAutoGraded ? 'N/A · Chưa có lượt chấm' : 'N/A · Chưa chấm tự động'}
                      tone="neutral"
                    />
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>

        <section className="rounded-lg border border-[#E5E7EB] bg-white p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-[#111827]">
                Phần thi (Teil) có tỷ lệ sai cao nhất
              </h3>
              <p className="mt-0.5 text-xs text-[#6B7280]">
                Tổng hợp tỷ lệ câu trả lời sai theo từng Teil để định hướng ôn tập và rà soát đề.
              </p>
            </div>
            {(deep?.teilWeaknesses ?? []).some((t) => t.isSmallSample) && (
              <StatusBadge label="Có Teil mẫu nhỏ (<5 câu chấm)" tone="warning" />
            )}
          </div>

          <div className="mt-4">
            <DistributionBarChart
              ariaLabel="Phần thi Teil có tỷ lệ sai cao nhất"
              valueFormat="percent"
              items={teilWeaknessItems}
              emptyTitle="Chưa có dữ liệu lỗi theo từng Teil"
            />
          </div>
        </section>
      </div>

      {/* Tier 3 — Top Wrong Questions Table with Reliable Sample Threshold Toggle */}
      <section className="space-y-3 rounded-lg border border-[#E5E7EB] bg-white p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-[#111827]">
              Top câu hỏi hay sai nhất
            </h3>
            <p className="mt-0.5 text-xs text-[#6B7280]">
              Thống kê câu sai thực tế từ các bài đã chấm (luôn ẩn đáp án gốc và giải thích bẫy).
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div
              role="group"
              aria-label="Ngưỡng cỡ mẫu câu hỏi sai"
              className="inline-flex rounded-lg border border-[#E5E7EB] bg-[#FAFAFA] p-0.5 text-xs"
            >
              <button
                type="button"
                aria-pressed={sampleMode === 'all'}
                onClick={() => {
                  setSampleMode('all');
                  setShowAllWrongQuestions(false);
                }}
                className={`rounded-md px-2.5 py-1 transition-colors ${
                  sampleMode === 'all'
                    ? 'bg-white font-semibold text-[#111827] ring-1 ring-[#E5E7EB]'
                    : 'font-medium text-[#6B7280] hover:text-[#111827]'
                }`}
              >
                Hiển thị tất cả (kèm nhãn Mẫu nhỏ)
              </button>
              <button
                type="button"
                aria-pressed={sampleMode === 'min5'}
                onClick={() => {
                  setSampleMode('min5');
                  setShowAllWrongQuestions(false);
                }}
                className={`rounded-md px-2.5 py-1 transition-colors ${
                  sampleMode === 'min5'
                    ? 'bg-white font-semibold text-[#111827] ring-1 ring-[#E5E7EB]'
                    : 'font-medium text-[#6B7280] hover:text-[#111827]'
                }`}
              >
                Chỉ hiện câu đủ cỡ mẫu (≥ 5 lượt chấm)
              </button>
            </div>
          </div>
        </div>

        {sampleMode === 'all' &&
          wrongQuestionsFiltered.some((item) => item.isSmallSample) && (
            <div className="flex items-center gap-2 rounded-md border border-amber-200 bg-amber-50/70 px-3 py-2 text-xs text-amber-900">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-600" aria-hidden="true" />
              <span>
                Một số câu hỏi mới có dưới 5 lượt chấm được gắn nhãn{' '}
                <strong>Mẫu nhỏ (&lt;5)</strong> để tránh kết luận vội vàng về độ khó.
              </span>
            </div>
          )}

        <DataTable
          columns={WRONG_QUESTION_COLUMNS}
          rows={visibleWrongQuestions}
          rowKey={(row) => `${row.examSlug}-${row.sourceQuestionId}`}
          emptyTitle={
            sampleMode === 'min5'
              ? 'Chưa có câu hỏi sai đạt tối thiểu 5 lượt chấm'
              : 'Chưa phát sinh câu trả lời sai'
          }
          emptyDescription={
            sampleMode === 'min5'
              ? 'Chuyển sang chế độ "Hiển thị tất cả" để xem các câu mới phát sinh lỗi ở cỡ mẫu nhỏ.'
              : 'Khi học viên hoàn thành và có kết quả chấm theo bộ lọc, các câu có tỷ lệ sai cao sẽ hiện ở đây.'
          }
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
                  <span>Xem thêm ({wrongQuestionsFiltered.length - 5} câu)</span>
                </>
              )}
            </button>
          </div>
        )}
      </section>
    </div>
  );
}
