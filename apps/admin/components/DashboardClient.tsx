'use client';

import {
  ArrowRight,
  BookOpen,
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
  Gift,
  GraduationCap,
  Music,
  RefreshCw,
  SlidersHorizontal,
  TrendingUp,
  UserCheck,
  UserCog,
  Users,
  type LucideIcon,
} from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { hasPermission } from '../lib/permissions';
import { getRoleDisplayMeta, normalizeAdminRole, type AdminUser } from '../lib/roles';
import type {
  DashboardDateRange,
  DashboardExamStandard,
  DashboardKpiData,
  WrongQuestionItem,
} from '../lib/server/kpi-service';
import {
  DataTable,
  EmptyState,
  ErrorBanner,
  FilterBar,
  LoadingSkeleton,
  StatusBadge,
  type DataTableColumn,
  type StatusTone,
} from './ui';

const SEVERITY_TONE: Record<'danger' | 'warning' | 'info', StatusTone> = {
  danger: 'danger',
  warning: 'warning',
  info: 'info',
};

const SEVERITY_LABEL: Record<'danger' | 'warning' | 'info', string> = {
  danger: 'Khẩn cấp',
  warning: 'Cần xử lý',
  info: 'Thông tin',
};

const RANGE_LABELS: Record<DashboardDateRange, string> = {
  all: 'Toàn thời gian',
  '7d': '7 ngày qua',
  '30d': '30 ngày qua',
};

const FUNNEL_DOT_CLASSES = [
  'bg-slate-700',
  'bg-sky-500',
  'bg-emerald-500',
  'bg-amber-500',
  'bg-[#DA2527]',
] as const;

interface QuickShortcut {
  href: string;
  label: string;
  description: string;
  icon: LucideIcon;
}

export function DashboardClient({
  data: initialData,
  user,
}: {
  data: DashboardKpiData;
  user: AdminUser;
}) {
  const [data, setData] = useState<DashboardKpiData>(initialData);
  const [range, setRange] = useState<DashboardDateRange>(initialData.filters.range);
  const [standard, setStandard] = useState<DashboardExamStandard>(initialData.filters.standard);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [showAllWrongQuestions, setShowAllWrongQuestions] = useState(false);

  const canonicalRole = normalizeAdminRole(user.role);
  const roleDisplayLabel = getRoleDisplayMeta(user.role).label;
  const canViewLeads = hasPermission(user.role, 'leads:read');
  const isTeacher = canonicalRole === 'teacher';
  const isAdvisorOrDpo = canonicalRole === 'advisor' || canonicalRole === 'dpo';
  const showAdminQuickLinks = canonicalRole === 'admin' || canonicalRole === 'auditor';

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
      if (!res.ok || !payload || !payload.academic) {
        throw new Error(payload?.detail ?? 'Không thể tải dữ liệu bảng điều khiển.');
      }
      setData(payload);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Lỗi kết nối máy chủ.');
    } finally {
      setLoading(false);
    }
  }

  const maxFunnelCount = Math.max(1, data.conversion?.funnel[0]?.count ?? 1);

  const academicCards = [
    {
      label: 'Tổng lượt làm bài thi',
      value: data.academic.totalAttempts.toLocaleString('vi-VN'),
      sub: `Full Test: ${data.academic.fullTest.totalAttempts} lượt · Kỹ năng đơn: ${data.academic.skillOnly.totalAttempts} lượt`,
      isNa: false,
    },
    {
      label: 'Tỷ lệ hoàn thành theo lượt',
      value: data.academic.completionRatePct !== null ? `${data.academic.completionRatePct}%` : 'N/A',
      sub: `${data.academic.completedAttempts}/${data.academic.totalAttempts} lượt nộp · ${data.academic.gradedCount} lượt đã chấm`,
      isNa: data.academic.completionRatePct === null,
    },
    {
      label: 'Điểm trung bình (Full Test)',
      value: data.academic.averageScorePct !== null ? `${data.academic.averageScorePct}%` : 'N/A',
      sub:
        data.academic.skillOnly.gradedCount > 0
          ? `Full Test: ${data.academic.fullTest.averageScorePct ?? 'N/A'}% (${data.academic.fullTest.gradedCount} lượt) · Kỹ năng đơn: ${data.academic.skillOnly.averageScorePct ?? 'N/A'}% (${data.academic.skillOnly.gradedCount} lượt)`
          : data.academic.averageScorePct !== null
            ? `Tính từ ${data.academic.fullTest.gradedCount} lượt Full Test đã chấm`
            : 'Chưa phát sinh bài Full Test đã chấm',
      isNa: data.academic.averageScorePct === null,
    },
    {
      label: 'Tỷ lệ đạt chuẩn Full Test',
      value: data.academic.passRatePct !== null ? `${data.academic.passRatePct}%` : 'N/A',
      sub:
        data.academic.skillOnly.gradedCount > 0
          ? `Full Test: ${data.academic.fullTest.passRatePct ?? 'N/A'}% · Kỹ năng đơn: ${data.academic.skillOnly.passRatePct ?? 'N/A'}%`
          : data.academic.passRatePct !== null
            ? 'Tỷ lệ đạt mốc chuẩn trên các bài Full Test'
            : 'Chưa có dữ liệu đối soát đạt chuẩn Full Test',
      isNa: data.academic.passRatePct === null,
    },
  ];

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
            <StatusBadge
              label="Mẫu nhỏ (<5)"
              tone="warning"
              className="whitespace-nowrap"
            />
          )}
        </div>
      ),
    },
    {
      key: 'wrongCount',
      header: 'Số lượt sai',
      align: 'right',
      className: 'whitespace-nowrap',
      render: (row) => <span className="font-semibold text-[#111827] tabular-nums">{row.wrongCount}</span>,
    },
    {
      key: 'wrongRatePct',
      header: 'Tỷ lệ sai',
      align: 'right',
      className: 'whitespace-nowrap',
      render: (row) => (
        <StatusBadge
          label={`${row.wrongRatePct}%`}
          tone="danger"
          className="whitespace-nowrap"
        />
      ),
    },
  ];

  const visibleWrongQuestions = showAllWrongQuestions
    ? data.academic.topWrongQuestions
    : data.academic.topWrongQuestions.slice(0, 5);
  const hasMoreWrongQuestions = data.academic.topWrongQuestions.length > 5;

  const adminQuickShortcuts: QuickShortcut[] = [
    {
      href: '/exams',
      label: 'Ngân hàng đề',
      description: 'Đề thi & phiên bản',
      icon: BookOpen,
    },
    {
      href: '/leads',
      label: 'Lead Lifecycle',
      description: 'Phễu tư vấn & SĐT',
      icon: Users,
    },
    {
      href: '/settings',
      label: 'CMS Website',
      description: 'Banner, Hero & Footer',
      icon: SlidersHorizontal,
    },
    {
      href: '/staff',
      label: 'Nhân sự & Quyền',
      description: 'Tài khoản & Audit Log',
      icon: UserCog,
    },
  ];

  const teacherQuickShortcuts: QuickShortcut[] = [
    {
      href: '/exams/reviews',
      label: 'Hàng đợi kiểm duyệt đề',
      description: 'Kiểm định & duyệt nội dung',
      icon: ClipboardCheck,
    },
    {
      href: '/lessons',
      label: 'Quản lý bài học',
      description: 'Hören, Lesen, Schreiben, Sprechen',
      icon: GraduationCap,
    },
    {
      href: '/media',
      label: 'Kho tài nguyên',
      description: 'Âm thanh & học liệu đính kèm',
      icon: Music,
    },
  ];

  const advisorQuickShortcuts: QuickShortcut[] = [
    {
      href: '/leads',
      label: 'Lead Lifecycle',
      description: 'Xử lý phễu & mở khóa SĐT',
      icon: Users,
    },
    {
      href: '/students',
      label: 'Hồ sơ học viên',
      description: 'Theo dõi kết quả & mục tiêu',
      icon: UserCheck,
    },
    ...(canonicalRole === 'advisor'
      ? [
          {
            href: '/gift-codes',
            label: 'Gift Codes',
            description: 'Tra cứu & gửi mã trải nghiệm',
            icon: Gift,
          },
        ]
      : [
          {
            href: '/staff',
            label: 'Nhân sự & Quyền',
            description: 'Giám sát nhật ký kiểm soát',
            icon: UserCog,
          },
        ]),
  ];

  const renderShortcutStrip = (shortcuts: readonly QuickShortcut[]) => (
    <div
      className={`grid grid-cols-1 gap-2.5 sm:grid-cols-3 ${
        shortcuts.length >= 4 ? 'lg:grid-cols-4' : ''
      }`}
    >
      {shortcuts.map((shortcut) => {
        const Icon = shortcut.icon;
        return (
          <Link
            key={shortcut.href}
            href={shortcut.href}
            className="group flex items-center justify-between gap-3 rounded-lg border border-[#E5E7EB] bg-white px-3.5 py-2.5 transition-colors hover:border-slate-300 hover:bg-[#FAFAFA]"
          >
            <div className="flex min-w-0 items-center gap-2.5">
              <Icon className="h-4 w-4 shrink-0 text-[#6B7280] transition-colors group-hover:text-[#111827]" />
              <div className="min-w-0">
                <p className="truncate text-xs font-semibold text-[#111827]">{shortcut.label}</p>
                <p className="truncate text-[11px] text-[#6B7280]">{shortcut.description}</p>
              </div>
            </div>
            <ArrowRight className="h-3.5 w-3.5 shrink-0 text-[#6B7280] transition-transform group-hover:translate-x-0.5 group-hover:text-[#111827]" />
          </Link>
        );
      })}
    </div>
  );

  const teacherFocusSection = (
    <section key="teacher-focus" className="space-y-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <h2 className="text-base font-semibold tracking-tight text-[#111827]">
            Công việc học thuật hôm nay
          </h2>
          <p className="mt-0.5 text-xs text-[#6B7280]">
            Tổng hợp tiến độ bản nháp đề thi và lối tắt mở nhanh khu vực biên soạn chuyên môn.
          </p>
        </div>
        <StatusBadge label="Ưu tiên Giảng viên" tone="info" />
      </div>

      {data.operations.draftPipeline && (
        <div className="overflow-hidden rounded-lg border border-[#E5E7EB] bg-white">
          <div className="grid grid-cols-2 divide-x divide-y divide-[#E5E7EB] sm:grid-cols-4 sm:divide-y-0">
            <div className="p-4">
              <p className="text-xs font-medium text-[#6B7280]">Đang soạn thảo</p>
              <p className="mt-1.5 text-2xl font-semibold text-[#111827] tabular-nums">
                {data.operations.draftPipeline.draft}
              </p>
            </div>
            <div className="p-4">
              <p className="text-xs font-medium text-[#6B7280]">Đã kiểm định · Chờ duyệt</p>
              <p className="mt-1.5 text-2xl font-semibold text-[#111827] tabular-nums">
                {data.operations.draftPipeline.aiChecked}
              </p>
            </div>
            <div className="p-4">
              <p className="text-xs font-medium text-[#6B7280]">Chờ xuất bản</p>
              <p className="mt-1.5 text-2xl font-semibold text-[#111827] tabular-nums">
                {data.operations.draftPipeline.approved}
              </p>
            </div>
            <div className="p-4">
              <p className="text-xs font-medium text-[#6B7280]">Đề chờ quá 48 giờ</p>
              <p
                className={`mt-1.5 text-2xl font-semibold tabular-nums ${
                  data.operations.draftPipeline.stalePendingOver48h > 0
                    ? 'text-[#DA2527]'
                    : 'text-[#111827]'
                }`}
              >
                {data.operations.draftPipeline.stalePendingOver48h}
              </p>
            </div>
          </div>
        </div>
      )}

      {renderShortcutStrip(teacherQuickShortcuts)}
    </section>
  );

  const leadFocusSection = data.conversion ? (
    <section key="lead-focus" className="space-y-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <h2 className="text-base font-semibold tracking-tight text-[#111827]">
            Hàng đợi Lead &amp; Việc cần xử lý
          </h2>
          <p className="mt-0.5 text-xs text-[#6B7280]">
            Theo dõi Lead ưu tiên cao, hồ sơ dưới 18 tuổi chờ phụ huynh duyệt và trạng thái đồng bộ CRM.
          </p>
        </div>
        <StatusBadge label={`Ưu tiên ${roleDisplayLabel}`} tone="info" />
      </div>

      <div className="overflow-hidden rounded-lg border border-[#E5E7EB] bg-white">
        <div className="grid grid-cols-2 divide-x divide-y divide-[#E5E7EB] sm:grid-cols-4 sm:divide-y-0">
          <div className="p-4">
            <p className="text-xs font-medium text-[#6B7280]">Hot Lead ưu tiên</p>
            <p className="mt-1.5 text-2xl font-semibold text-[#111827] tabular-nums">
              {data.conversion.hotProgramLeads}
            </p>
          </div>
          <div className="p-4">
            <p className="text-xs font-medium text-[#6B7280]">Chờ duyệt PH (&lt;18t)</p>
            <p className="mt-1.5 text-2xl font-semibold text-[#111827] tabular-nums">
              {data.conversion.under18PendingGuardianLeads}
            </p>
          </div>
          <div className="p-4">
            <p className="text-xs font-medium text-[#6B7280]">Đủ ĐK chuyển CRM</p>
            <p className="mt-1.5 text-2xl font-semibold text-[#111827] tabular-nums">
              {data.conversion.eligibleForCrmCount}
            </p>
          </div>
          <div className="p-4">
            <p className="text-xs font-medium text-[#6B7280]">Đồng bộ CRM thật</p>
            <p
              className={`mt-1.5 text-2xl font-semibold tabular-nums ${
                data.conversion.crmConfirmedCount !== null ? 'text-[#111827]' : 'text-[#6B7280]'
              }`}
            >
              {data.conversion.crmConfirmedCount !== null
                ? data.conversion.crmConfirmedCount
                : 'N/A'}
            </p>
            <p className="mt-1 text-[11px] text-[#6B7280]">{data.conversion.crmStatusLabel}</p>
          </div>
        </div>
      </div>

      {renderShortcutStrip(advisorQuickShortcuts)}
    </section>
  ) : null;

  const academicSection = (
    <section key="academic" className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-base font-semibold tracking-tight text-[#111827]">
          Chỉ số Học thuật ({RANGE_LABELS[data.filters.range]})
        </h2>
        <span className="text-xs font-medium text-[#6B7280]">Khảo thí &amp; Luyện tập</span>
      </div>

      {/* Stripe Metric Strip */}
      <div className="overflow-hidden rounded-lg border border-[#E5E7EB] bg-white">
        <div className="grid grid-cols-1 divide-y divide-[#E5E7EB] sm:grid-cols-2 xl:grid-cols-4 xl:divide-x xl:divide-y-0">
          {academicCards.map((card) => (
            <article key={card.label} className="p-5">
              <p className="text-xs font-medium text-[#6B7280]">{card.label}</p>
              <p
                className={`mt-2 text-[28px] font-semibold leading-tight tracking-tight tabular-nums ${
                  card.isNa ? 'text-[#6B7280]' : 'text-[#111827]'
                }`}
              >
                {card.value}
              </p>
              <p className="mt-1.5 text-xs text-[#6B7280] tabular-nums">{card.sub}</p>
            </article>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
        <div className="rounded-lg border border-[#E5E7EB] bg-white p-5 lg:col-span-5">
          <h3 className="text-sm font-semibold text-[#111827]">
            Phân bố lượt thi theo Chuẩn khảo thí
          </h3>
          <p className="mt-0.5 text-xs text-[#6B7280]">
            Thống kê từ lượt làm bài thực tế và số bộ đề đang xuất bản.
          </p>

          <div className="mt-4 divide-y divide-[#E5E7EB]/70">
            {data.academic.distribution.length === 0 ? (
              <p className="py-3 text-xs text-[#6B7280]">Chưa có chuẩn khảo thí phù hợp bộ lọc.</p>
            ) : (
              data.academic.distribution.map((item) => (
                <div key={`${item.standardCode}-${item.levelCode}`} className="py-3 first:pt-0 last:pb-0">
                  <div className="flex items-center justify-between gap-3 text-xs">
                    <span className="inline-flex items-center gap-2 font-medium text-[#111827]">
                      <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${item.toneClass}`} />
                      <span>{item.label}</span>
                    </span>
                    <span
                      className={`font-medium tabular-nums ${
                        item.sharePct === null ? 'text-[#6B7280]' : 'text-[#374151]'
                      }`}
                    >
                      {item.attempts} lượt · {item.sharePct !== null ? `${item.sharePct}%` : 'N/A'}
                    </span>
                  </div>
                  <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                    <div
                      className={`h-full rounded-full ${item.toneClass}`}
                      style={{
                        width: `${item.attempts > 0 && item.sharePct !== null ? Math.max(4, item.sharePct) : 0}%`,
                      }}
                    />
                  </div>
                  <p className="mt-1.5 text-[11px] text-[#6B7280] tabular-nums">
                    {item.publishedExams} đề đang xuất bản
                  </p>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="space-y-3 lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-[#111827]">
                Top câu hỏi hay sai nhất
              </h3>
              <p className="mt-0.5 text-xs text-[#6B7280]">
                Thống kê câu sai thực tế từ các bài làm (luôn ẩn đáp án gốc).
              </p>
            </div>
            {data.academic.hasSmallSampleWrongQuestions && (
              <StatusBadge
                label="Có câu cỡ mẫu nhỏ (<5 lượt chấm)"
                tone="warning"
              />
            )}
          </div>
          <DataTable
            columns={wrongQuestionColumns}
            rows={visibleWrongQuestions}
            rowKey={(row) => `${row.examSlug}-${row.sourceQuestionId}`}
            emptyTitle="Chưa phát sinh câu trả lời sai"
            emptyDescription="Khi học viên hoàn thành và nộp bài trên Web Tự Học, các câu có tỷ lệ sai cao sẽ hiện ở đây."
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
    </section>
  );

  const consentGridMetrics = data.conversion
    ? [
        {
          label: '1. Lead đã xác thực SĐT',
          value: `${data.conversion.phoneVerifiedCount} / ${data.conversion.totalLeads}`,
          sub: `Hot Lead: ${data.conversion.hotProgramLeads}`,
          isNa: false,
        },
        {
          label: '2. Đồng ý dùng cho học tập',
          value: data.conversion.educationConsentCount.toLocaleString('vi-VN'),
          sub: 'Không dùng thay đồng ý tư vấn',
          isNa: false,
        },
        {
          label: '3. Đồng ý nhận tư vấn lộ trình',
          value: data.conversion.careerMarketingConsentCount.toLocaleString('vi-VN'),
          sub: 'Đã trừ hồ sơ thu hồi / từ chối',
          isNa: false,
        },
        {
          label: '4. Đủ 18+ hoặc PH <18 duyệt',
          value: data.conversion.guardianVerifiedOrAdultCount.toLocaleString('vi-VN'),
          sub: `Chờ duyệt PH <18: ${data.conversion.under18PendingGuardianLeads}`,
          isNa: false,
        },
        {
          label: '5. Đủ ĐK chuyển CRM thật',
          value: data.conversion.eligibleForCrmCount.toLocaleString('vi-VN'),
          sub: 'SĐT + đồng ý tư vấn + PH duyệt',
          isNa: false,
        },
        {
          label: '6. Đã đồng bộ CRM thật',
          value:
            data.conversion.crmConfirmedCount !== null
              ? `${data.conversion.crmConfirmedCount} (${data.conversion.crmSyncRatePct ?? 0}%)`
              : 'N/A',
          sub: data.conversion.crmStatusLabel,
          isNa: data.conversion.crmConfirmedCount === null,
        },
      ]
    : [];

  const conversionSection =
    !isTeacher && data.conversion !== null ? (
      <section key="conversion" className="space-y-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-base font-semibold tracking-tight text-[#111827]">
            Phễu chuyển đổi &amp; Chỉ số Lead
          </h2>
          <span className="text-xs font-medium text-[#6B7280]">Người học duy nhất &amp; Consent</span>
        </div>

        <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
          <div className="rounded-lg border border-[#E5E7EB] bg-white p-5 lg:col-span-7">
            <div className="mb-4 flex items-start justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-[#111827]">
                  Phễu chuyển đổi theo Người học duy nhất
                </h3>
                <p className="mt-0.5 text-xs text-[#6B7280]">
                  Thống nhất mẫu số theo từng người học duy nhất trong cùng khung thời gian &amp; chuẩn thi; loại trừ hoàn toàn hồ sơ mẫu thử nghiệm.
                </p>
              </div>
              <Users className="h-4 w-4 shrink-0 text-[#6B7280]" aria-hidden="true" />
            </div>

            <div className="space-y-3.5">
              {data.conversion.funnel.map((stage, index) => {
                const barPct =
                  stage.count !== null && stage.count > 0
                    ? Math.max(6, Math.round((stage.count / maxFunnelCount) * 100))
                    : 0;
                const dotColor = FUNNEL_DOT_CLASSES[index] ?? 'bg-[#DA2527]';
                const isNa = stage.count === null;
                return (
                  <div key={stage.key} className="space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="inline-flex items-center gap-2 font-medium text-[#374151]">
                        <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${dotColor}`} />
                        <span>
                          {index + 1}. {stage.label}
                        </span>
                      </span>
                      <span className="inline-flex items-center gap-2 tabular-nums">
                        <span className={`font-semibold ${isNa ? 'text-[#6B7280]' : 'text-[#111827]'}`}>
                          {stage.count !== null ? stage.count.toLocaleString('vi-VN') : 'N/A'}
                        </span>
                        <span
                          className={`text-[11px] font-medium ${
                            stage.displayValue === 'N/A' ? 'text-[#6B7280]' : 'text-[#374151]'
                          }`}
                        >
                          {stage.displayValue}
                        </span>
                      </span>
                    </div>
                    {stage.note && (
                      <p className="pl-3.5 text-[11px] font-medium text-[#6B7280]">{stage.note}</p>
                    )}
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                      <div
                        className={`h-full rounded-full ${dotColor}`}
                        style={{ width: `${barPct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="space-y-4 lg:col-span-5">
            {/* Hairline 2x3 Metric Grid */}
            <div className="overflow-hidden rounded-lg border border-[#E5E7EB] bg-white">
              <div className="grid grid-cols-2 divide-x divide-y divide-[#E5E7EB]">
                {consentGridMetrics.map((item) => (
                  <div key={item.label} className="p-4">
                    <p className="text-[11px] font-medium text-[#6B7280]">{item.label}</p>
                    <p
                      className={`mt-1.5 text-xl font-semibold tracking-tight tabular-nums ${
                        item.isNa ? 'text-[#6B7280]' : 'text-[#111827]'
                      }`}
                    >
                      {item.value}
                    </p>
                    <p className="mt-1 text-[11px] text-[#6B7280] tabular-nums">{item.sub}</p>
                  </div>
                ))}
              </div>
            </div>

            {/* Nguồn ngoài chưa kết nối => hiện N/A trung tính */}
            <div className="overflow-hidden rounded-lg border border-[#E5E7EB] bg-white">
              <div className="border-b border-[#E5E7EB] bg-[#FAFAFA] px-4 py-2 text-[11px] font-semibold uppercase tracking-wider text-[#6B7280]">
                Chỉ số chờ kết nối nguồn ngoài
              </div>
              <div className="divide-y divide-[#E5E7EB]/80">
                {Object.values(data.conversion.unconnectedMetrics).map((metric) => (
                  <div
                    key={metric.label}
                    className="flex items-center justify-between gap-3 px-4 py-2.5 text-xs"
                  >
                    <div>
                      <p className="font-medium text-[#111827]">{metric.label}</p>
                      <p className="text-[11px] text-[#6B7280]">{metric.reason}</p>
                    </div>
                    <span className="shrink-0 font-medium text-[#6B7280] tabular-nums">
                      {metric.displayValue}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>
    ) : null;

  const visibleOperationCardCount =
    2 + (data.operations.draftPipeline ? 1 : 0) + (data.operations.crmOutbox ? 1 : 0);

  const operationsGridCols =
    visibleOperationCardCount >= 4
      ? 'xl:grid-cols-4'
      : visibleOperationCardCount === 3
        ? 'xl:grid-cols-3'
        : 'xl:grid-cols-2';

  const operationsSection = (
    <section key="operations" className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-base font-semibold tracking-tight text-[#111827]">
          Vận hành &amp; Trạng thái Hệ thống
        </h2>
        <span className="text-xs font-medium text-[#6B7280]">Hạ tầng &amp; Hàng đợi</span>
      </div>

      <div className="overflow-hidden rounded-lg border border-[#E5E7EB] bg-white">
        <div className={`grid grid-cols-1 divide-y divide-[#E5E7EB] md:grid-cols-2 ${operationsGridCols} xl:divide-x xl:divide-y-0`}>
          <article className="p-4">
            <p className="text-xs font-medium text-[#6B7280]">Cơ sở dữ liệu hệ thống</p>
            <div className="mt-2.5">
              <StatusBadge
                dot
                tone={data.operations.database.status === 'connected' ? 'success' : 'danger'}
                label={
                  data.operations.database.status === 'connected' ? 'Đang kết nối' : 'Mất kết nối'
                }
              />
            </div>
            <p className="mt-2 text-[11px] text-[#6B7280] tabular-nums">
              Cập nhật lúc: {new Date(data.operations.runtime.asOf).toLocaleString('vi-VN')}
            </p>
          </article>

          <article className="p-4">
            <p className="text-xs font-medium text-[#6B7280]">Kho lưu trữ media (R2)</p>
            <div className="mt-2.5">
              <StatusBadge
                dot
                tone={data.operations.r2Storage.status === 'configured' ? 'success' : 'warning'}
                label={
                  data.operations.r2Storage.status === 'configured'
                    ? 'Đã cấu hình sẵn sàng'
                    : 'Chưa cấu hình khóa lưu trữ'
                }
              />
            </div>
            <p className="mt-2 text-[11px] text-[#6B7280]">
              Bảo mật SĐT:{' '}
              {data.operations.runtime.piiKeyConfigured
                ? 'Khóa mã hóa đã sẵn sàng'
                : 'Chưa cấu hình khóa bảo mật'}
            </p>
          </article>

          {data.operations.draftPipeline && (
            <article className="p-4">
              <p className="text-xs font-medium text-[#6B7280]">Hàng đợi Bản nháp Đề thi</p>
              <p className="mt-2 text-2xl font-semibold text-[#111827] tabular-nums">
                {data.operations.draftPipeline.draft + data.operations.draftPipeline.aiChecked} chờ duyệt
              </p>
              <p className="mt-1.5 text-[11px] text-[#6B7280] tabular-nums">
                {data.operations.draftPipeline.approved} đã duyệt ·{' '}
                {data.operations.draftPipeline.published} đã xuất bản
              </p>
            </article>
          )}

          {data.operations.crmOutbox && (
            <article className="p-4">
              <p className="text-xs font-medium text-[#6B7280]">Hàng đợi đồng bộ CRM</p>
              <p className="mt-2 text-2xl font-semibold text-[#111827] tabular-nums">
                {data.operations.crmOutbox.failed + data.operations.crmOutbox.deadLetter} lỗi
              </p>
              <p className="mt-1.5 text-[11px] text-[#6B7280] tabular-nums">
                {data.operations.crmOutbox.pending} đang chờ ·{' '}
                {data.operations.crmOutbox.delivered} đã đồng bộ
              </p>
            </article>
          )}
        </div>
      </div>
    </section>
  );

  const alertsSection = (
    <section key="alerts" className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-semibold tracking-tight text-[#111827]">
            Cảnh báo &amp; Việc cần xử lý
          </h2>
          <p className="mt-0.5 text-xs text-[#6B7280]">
            Hiển thị các đầu việc thuộc phạm vi phụ trách của vai trò{' '}
            <strong className="font-semibold text-[#111827]">{roleDisplayLabel}</strong>.
          </p>
        </div>
        <StatusBadge
          label={`${data.alerts.length} cảnh báo`}
          tone={data.alerts.length > 0 ? 'warning' : 'success'}
        />
      </div>

      {data.alerts.length === 0 ? (
        <EmptyState
          title="Không có cảnh báo tồn đọng trong phạm vi phụ trách"
          description="Hệ thống vận hành bình thường và không phát sinh tác vụ chờ xử lý."
        />
      ) : (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {data.alerts.map((alert) => (
            <article
              key={alert.id}
              className="flex flex-col justify-between gap-3 rounded-lg border border-[#E5E7EB] bg-white p-4"
            >
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <StatusBadge
                    dot
                    label={SEVERITY_LABEL[alert.severity]}
                    tone={SEVERITY_TONE[alert.severity]}
                  />
                  <span className="text-xs font-medium text-[#6B7280] tabular-nums">
                    {alert.count} mục
                  </span>
                </div>
                <h3 className="text-sm font-semibold text-[#111827]">{alert.title}</h3>
                <p className="text-xs leading-relaxed text-[#6B7280]">{alert.detail}</p>
              </div>
              <div className="pt-1">
                <Link
                  href={alert.actionHref}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#111827] transition-colors hover:text-[#DA2527]"
                >
                  <span>{alert.actionLabel}</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            </article>
          ))}
        </div>
      )}
    </section>
  );

  const orderedSections = isTeacher
    ? [teacherFocusSection, academicSection, alertsSection, operationsSection]
    : isAdvisorOrDpo
      ? [leadFocusSection, conversionSection, alertsSection, operationsSection, academicSection]
      : [academicSection, conversionSection, operationsSection, alertsSection];

  return (
    <div className="space-y-6">
      {/* Clean Stripe-style Header */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-medium text-[#6B7280]">Bảng điều khiển điều hành</p>
          <h1 className="mt-0.5 text-2xl font-semibold tracking-tight text-[#111827]">
            Tổng quan Học thuật, Chuyển đổi &amp; Vận hành
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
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
              <ClipboardCheck className="h-3.5 w-3.5" />
              <span>Mở hàng đợi duyệt đề</span>
            </Link>
          ) : (
            canViewLeads && (
              <Link
                href="/leads"
                className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#DA2527] px-3.5 text-xs font-semibold text-white transition-colors hover:bg-[#b81e20]"
              >
                <TrendingUp className="h-3.5 w-3.5" />
                <span>Mở Lead CRM</span>
              </Link>
            )
          )}
        </div>
      </div>

      {/* Lightweight quick links for Admin / Auditor */}
      {showAdminQuickLinks && renderShortcutStrip(adminQuickShortcuts)}

      {/* Filter Bar */}
      <FilterBar
        filters={[
          {
            key: 'range',
            label: 'Khoảng thời gian',
            value: range,
            options: [
              { value: 'all', label: 'Toàn thời gian' },
              { value: '7d', label: '7 ngày qua' },
              { value: '30d', label: '30 ngày qua' },
            ],
            onChange: (nextVal) =>
              void fetchFilteredDashboard(nextVal as DashboardDateRange, standard),
          },
          {
            key: 'standard',
            label: 'Chuẩn khảo thí',
            value: standard,
            options: [
              { value: 'all', label: 'Tất cả chuẩn thi' },
              ...(data.academic.availableStandards.length > 0
                ? data.academic.availableStandards.map((st) => ({
                    value: st.code === 'oesd' ? 'osd' : st.code,
                    label: `Chỉ chuẩn ${st.name}`,
                  }))
                : [
                    { value: 'osd', label: 'Chỉ chuẩn ÖSD (B1/B2)' },
                    { value: 'goethe', label: 'Chỉ chuẩn Goethe B1' },
                  ]),
            ],
            onChange: (nextVal) =>
              void fetchFilteredDashboard(range, nextVal as DashboardExamStandard),
          },
        ]}
        onReset={() => void fetchFilteredDashboard('all', 'all')}
        actions={
          <button
            type="button"
            disabled={loading}
            onClick={() => void fetchFilteredDashboard(range, standard)}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#E5E7EB] bg-white px-3 text-xs font-medium text-[#374151] transition-colors hover:bg-[#FAFAFA] hover:text-[#111827] disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 text-[#6B7280] ${loading ? 'animate-spin' : ''}`} />
            <span>Làm mới</span>
          </button>
        }
      />

      {errorMsg && (
        <ErrorBanner
          message={errorMsg}
          onRetry={() => void fetchFilteredDashboard(range, standard)}
        />
      )}

      {loading ? <LoadingSkeleton lines={5} /> : <>{orderedSections}</>}
    </div>
  );
}
