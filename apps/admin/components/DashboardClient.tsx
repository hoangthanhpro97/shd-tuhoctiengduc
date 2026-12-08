'use client';

import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Award,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
  Database,
  Flame,
  Gift,
  GraduationCap,
  HardDrive,
  Music,
  RefreshCw,
  ShieldAlert,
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

interface QuickShortcut {
  href: string;
  label: string;
  description: string;
  icon: LucideIcon;
  toneClass: string;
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
      icon: Activity,
      tone: 'bg-sky-50 text-sky-700',
    },
    {
      label: 'Tỷ lệ hoàn thành theo lượt',
      value: data.academic.completionRatePct !== null ? `${data.academic.completionRatePct}%` : 'N/A',
      sub: `${data.academic.completedAttempts}/${data.academic.totalAttempts} lượt nộp · ${data.academic.gradedCount} lượt đã chấm`,
      icon: CheckCircle2,
      tone: 'bg-emerald-50 text-emerald-700',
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
      icon: Award,
      tone: 'bg-indigo-50 text-indigo-700',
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
      icon: Flame,
      tone: 'bg-rose-50 text-[#da2527]',
    },
  ];

  const wrongQuestionColumns: DataTableColumn<WrongQuestionItem>[] = [
    {
      key: 'examSkill',
      header: 'Đề thi & Kỹ năng',
      render: (row) => (
        <div>
          <StatusBadge label={row.skill} tone="neutral" />
          <p className="mt-1 text-xs font-bold text-slate-800">{row.examSlug}</p>
          <p className="text-[11px] text-slate-500">{row.sectionTitle}</p>
        </div>
      ),
    },
    {
      key: 'prompt',
      header: 'Mã câu & Nội dung',
      render: (row) => (
        <div className="max-w-md">
          <p className="text-xs font-extrabold text-[#da2527]">{row.sourceQuestionId}</p>
          <p className="mt-0.5 line-clamp-2 text-xs text-slate-700">{row.promptText}</p>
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
          <span className="font-semibold text-slate-700">{row.attemptCount}</span>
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
      render: (row) => <span className="font-bold text-slate-900">{row.wrongCount}</span>,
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
      description: 'Quản lý đề thi & phiên bản',
      icon: BookOpen,
      toneClass: 'bg-rose-50 text-[#da2527]',
    },
    {
      href: '/leads',
      label: 'Lead Lifecycle',
      description: 'Phễu tư vấn & xác minh SĐT',
      icon: Users,
      toneClass: 'bg-sky-50 text-sky-700',
    },
    {
      href: '/settings',
      label: 'CMS Website',
      description: 'Banner, Hero & Footer',
      icon: SlidersHorizontal,
      toneClass: 'bg-emerald-50 text-emerald-700',
    },
    {
      href: '/staff',
      label: 'Nhân sự & Quyền',
      description: 'Tài khoản & nhật ký truy cập',
      icon: UserCog,
      toneClass: 'bg-indigo-50 text-indigo-700',
    },
  ];

  const teacherQuickShortcuts: QuickShortcut[] = [
    {
      href: '/exams/reviews',
      label: 'Hàng đợi kiểm duyệt đề',
      description: 'Kiểm định & duyệt nội dung',
      icon: ClipboardCheck,
      toneClass: 'bg-rose-50 text-[#da2527]',
    },
    {
      href: '/lessons',
      label: 'Quản lý bài học',
      description: 'Hören, Lesen, Schreiben, Sprechen',
      icon: GraduationCap,
      toneClass: 'bg-sky-50 text-sky-700',
    },
    {
      href: '/media',
      label: 'Kho tài nguyên',
      description: 'Âm thanh & học liệu đính kèm',
      icon: Music,
      toneClass: 'bg-emerald-50 text-emerald-700',
    },
  ];

  const advisorQuickShortcuts: QuickShortcut[] = [
    {
      href: '/leads',
      label: 'Lead Lifecycle',
      description: 'Xử lý phễu & mở khóa SĐT',
      icon: Users,
      toneClass: 'bg-rose-50 text-[#da2527]',
    },
    {
      href: '/students',
      label: 'Hồ sơ học viên',
      description: 'Theo dõi kết quả & mục tiêu',
      icon: UserCheck,
      toneClass: 'bg-sky-50 text-sky-700',
    },
    ...(canonicalRole === 'advisor'
      ? [
          {
            href: '/gift-codes',
            label: 'Gift Codes',
            description: 'Tra cứu & gửi mã trải nghiệm',
            icon: Gift,
            toneClass: 'bg-emerald-50 text-emerald-700',
          },
        ]
      : [
          {
            href: '/staff',
            label: 'Nhân sự & Quyền',
            description: 'Giám sát nhật ký kiểm soát',
            icon: UserCog,
            toneClass: 'bg-indigo-50 text-indigo-700',
          },
        ]),
  ];

  const teacherFocusSection = (
    <section
      key="teacher-focus"
      className="rounded-2xl border border-rose-200/80 bg-gradient-to-br from-rose-50/70 via-white to-white p-5 shadow-xs"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-100 px-2.5 py-0.5 text-[11px] font-extrabold text-[#da2527]">
            Ưu tiên Giảng viên
          </span>
          <h2 className="mt-2 text-lg font-extrabold text-slate-900">
            Công việc học thuật hôm nay
          </h2>
          <p className="text-xs text-slate-600">
            Theo dõi hàng đợi bản nháp đề thi và truy cập nhanh các khu vực soạn giảng chuyên môn.
          </p>
        </div>
        <Link
          href="/exams/reviews"
          className="inline-flex items-center gap-1.5 rounded-xl bg-[#da2527] px-3.5 py-2 text-xs font-bold text-white transition-colors hover:bg-[#b81e20]"
        >
          <ClipboardCheck className="h-3.5 w-3.5" />
          <span>Mở hàng đợi kiểm duyệt</span>
        </Link>
      </div>

      {data.operations.draftPipeline && (
        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-xl border border-slate-200 bg-white px-4 py-3">
            <p className="text-[11px] font-bold text-slate-500">Đang soạn thảo</p>
            <p className="mt-1 text-2xl font-black text-slate-900">
              {data.operations.draftPipeline.draft}
            </p>
          </div>
          <div className="rounded-xl border border-amber-200 bg-amber-50/60 px-4 py-3">
            <p className="text-[11px] font-bold text-amber-800">Đã kiểm định · Chờ duyệt</p>
            <p className="mt-1 text-2xl font-black text-amber-900">
              {data.operations.draftPipeline.aiChecked}
            </p>
          </div>
          <div className="rounded-xl border border-sky-200 bg-sky-50/60 px-4 py-3">
            <p className="text-[11px] font-bold text-sky-800">Chờ xuất bản</p>
            <p className="mt-1 text-2xl font-black text-sky-900">
              {data.operations.draftPipeline.approved}
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white px-4 py-3">
            <p className="text-[11px] font-bold text-slate-500">Đề chờ quá 48 giờ</p>
            <p
              className={`mt-1 text-2xl font-black ${
                data.operations.draftPipeline.stalePendingOver48h > 0
                  ? 'text-[#da2527]'
                  : 'text-emerald-700'
              }`}
            >
              {data.operations.draftPipeline.stalePendingOver48h}
            </p>
          </div>
        </div>
      )}

      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
        {teacherQuickShortcuts.map((shortcut) => {
          const Icon = shortcut.icon;
          return (
            <Link
              key={shortcut.href}
              href={shortcut.href}
              className="group flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 transition-all hover:border-rose-200 hover:bg-rose-50/40"
            >
              <div className="flex items-center gap-3">
                <span
                  className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${shortcut.toneClass}`}
                >
                  <Icon className="h-4 w-4" />
                </span>
                <div>
                  <p className="text-xs font-extrabold text-slate-900 group-hover:text-[#da2527]">
                    {shortcut.label}
                  </p>
                  <p className="text-[11px] text-slate-500">{shortcut.description}</p>
                </div>
              </div>
              <ArrowRight className="h-4 w-4 shrink-0 text-slate-400 transition-transform group-hover:translate-x-0.5 group-hover:text-[#da2527]" />
            </Link>
          );
        })}
      </div>
    </section>
  );

  const leadFocusSection = data.conversion ? (
    <section
      key="lead-focus"
      className="rounded-2xl border border-rose-200/80 bg-gradient-to-br from-rose-50/70 via-white to-white p-5 shadow-xs"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-100 px-2.5 py-0.5 text-[11px] font-extrabold text-[#da2527]">
            Ưu tiên {roleDisplayLabel}
          </span>
          <h2 className="mt-2 text-lg font-extrabold text-slate-900">
            Hàng đợi Lead &amp; Việc cần xử lý
          </h2>
          <p className="text-xs text-slate-600">
            Tổng hợp Lead ưu tiên cao, hồ sơ dưới 18 tuổi chờ phụ huynh xác nhận và lối tắt xử lý trực tiếp.
          </p>
        </div>
        <Link
          href="/leads"
          className="inline-flex items-center gap-1.5 rounded-xl bg-[#da2527] px-3.5 py-2 text-xs font-bold text-white transition-colors hover:bg-[#b81e20]"
        >
          <TrendingUp className="h-3.5 w-3.5" />
          <span>Mở hàng đợi Lead</span>
        </Link>
      </div>

      <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-xl border border-rose-200 bg-white px-4 py-3">
          <p className="text-[11px] font-bold text-slate-500">Hot Lead ưu tiên</p>
          <p className="mt-1 text-2xl font-black text-[#da2527]">
            {data.conversion.hotProgramLeads}
          </p>
        </div>
        <div className="rounded-xl border border-amber-200 bg-amber-50/60 px-4 py-3">
          <p className="text-[11px] font-bold text-amber-800">Chờ duyệt PH (&lt;18t)</p>
          <p className="mt-1 text-2xl font-black text-amber-900">
            {data.conversion.under18PendingGuardianLeads}
          </p>
        </div>
        <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 px-4 py-3">
          <p className="text-[11px] font-bold text-emerald-800">Đủ ĐK chuyển CRM</p>
          <p className="mt-1 text-2xl font-black text-emerald-900">
            {data.conversion.eligibleForCrmCount}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white px-4 py-3">
          <p className="text-[11px] font-bold text-slate-500">Đồng bộ CRM thật</p>
          <p className="mt-1 text-lg font-black text-slate-900">
            {data.conversion.crmConfirmedCount !== null
              ? `${data.conversion.crmConfirmedCount} hồ sơ`
              : 'N/A'}
          </p>
          <p className="text-[11px] font-semibold text-amber-700">
            {data.conversion.crmStatusLabel}
          </p>
        </div>
      </div>

      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
        {advisorQuickShortcuts.map((shortcut) => {
          const Icon = shortcut.icon;
          return (
            <Link
              key={shortcut.href}
              href={shortcut.href}
              className="group flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 transition-all hover:border-rose-200 hover:bg-rose-50/40"
            >
              <div className="flex items-center gap-3">
                <span
                  className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${shortcut.toneClass}`}
                >
                  <Icon className="h-4 w-4" />
                </span>
                <div>
                  <p className="text-xs font-extrabold text-slate-900 group-hover:text-[#da2527]">
                    {shortcut.label}
                  </p>
                  <p className="text-[11px] text-slate-500">{shortcut.description}</p>
                </div>
              </div>
              <ArrowRight className="h-4 w-4 shrink-0 text-slate-400 transition-transform group-hover:translate-x-0.5 group-hover:text-[#da2527]" />
            </Link>
          );
        })}
      </div>
    </section>
  ) : null;

  const academicSection = (
    <section key="academic" className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-extrabold text-slate-900">
          Chỉ số Học thuật ({RANGE_LABELS[data.filters.range]})
        </h2>
        <StatusBadge label="M01.01" tone="info" />
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {academicCards.map((card) => {
          const Icon = card.icon;
          return (
            <article
              key={card.label}
              className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-xs font-bold text-slate-500">{card.label}</p>
                  <p className="mt-2 text-3xl font-black tracking-tight text-slate-900">
                    {card.value}
                  </p>
                </div>
                <span
                  className={`flex h-10 w-10 items-center justify-center rounded-xl ${card.tone}`}
                >
                  <Icon className="h-5 w-5" />
                </span>
              </div>
              <p className="mt-3 text-xs font-medium text-slate-500">{card.sub}</p>
            </article>
          );
        })}
      </div>

      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs lg:col-span-5">
          <h3 className="text-base font-extrabold text-slate-900">
            Phân bố lượt thi theo Chuẩn khảo thí
          </h3>
          <p className="text-xs text-slate-500">
            Thống kê từ lượt làm bài thực tế và số bộ đề đang xuất bản.
          </p>

          <div className="mt-4 space-y-3.5">
            {data.academic.distribution.length === 0 ? (
              <p className="text-xs text-slate-500">Chưa có chuẩn khảo thí phù hợp bộ lọc.</p>
            ) : (
              data.academic.distribution.map((item) => (
                <div
                  key={`${item.standardCode}-${item.levelCode}`}
                  className="rounded-xl border border-slate-100 bg-slate-50/70 p-3.5"
                >
                  <div className="flex items-center justify-between text-xs font-bold">
                    <span className="text-slate-900">{item.label}</span>
                    <span className="text-slate-600">
                      {item.attempts} lượt ({item.sharePct !== null ? `${item.sharePct}%` : 'N/A'})
                    </span>
                  </div>
                  <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-slate-200">
                    <div
                      className={`h-full rounded-full ${item.toneClass}`}
                      style={{
                        width: `${item.attempts > 0 && item.sharePct !== null ? Math.max(4, item.sharePct) : 0}%`,
                      }}
                    />
                  </div>
                  <p className="mt-1.5 text-[11px] font-medium text-slate-500">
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
              <h3 className="text-base font-extrabold text-slate-900">
                Top câu hỏi hay sai nhất
              </h3>
              <p className="text-xs text-slate-500">
                Thống kê câu sai thực tế từ các bài làm (luôn ẩn đáp án gốc).
              </p>
            </div>
            {data.academic.hasSmallSampleWrongQuestions && (
              <StatusBadge
                label="Cảnh báo: Có câu cỡ mẫu nhỏ (<5 lượt chấm)"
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
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 transition-colors hover:border-[#da2527] hover:text-[#da2527]"
              >
                {showAllWrongQuestions ? (
                  <>
                    <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Thu gọn (Top 5)</span>
                  </>
                ) : (
                  <>
                    <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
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

  const conversionSection =
    !isTeacher && data.conversion !== null ? (
      <section key="conversion" className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-extrabold text-slate-900">
            Phễu chuyển đổi &amp; Chỉ số Lead
          </h2>
          <StatusBadge label="M01.02" tone="info" />
        </div>

        <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs lg:col-span-7">
            <div className="mb-4 flex items-center justify-between">
              <div>
                <h3 className="text-base font-extrabold text-slate-900">
                  Phễu chuyển đổi theo Người học duy nhất
                </h3>
                <p className="text-xs text-slate-500">
                  Thống nhất mẫu số theo từng người học duy nhất trong cùng khung thời gian &amp; chuẩn thi; loại trừ hoàn toàn hồ sơ mẫu thử nghiệm.
                </p>
              </div>
              <Users className="h-5 w-5 text-slate-400" />
            </div>

            <div className="space-y-3.5">
              {data.conversion.funnel.map((stage, index) => {
                const barPct =
                  stage.count !== null && stage.count > 0
                    ? Math.max(6, Math.round((stage.count / maxFunnelCount) * 100))
                    : 0;
                const colors = [
                  'bg-slate-800',
                  'bg-sky-600',
                  'bg-emerald-600',
                  'bg-amber-500',
                  'bg-[#da2527]',
                ];
                return (
                  <div key={stage.key} className="space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-bold">
                      <span className="text-slate-700">
                        {index + 1}. {stage.label}
                      </span>
                      <span className="text-slate-900">
                        {stage.count !== null ? stage.count.toLocaleString('vi-VN') : 'N/A'}{' '}
                        <span className="ml-1 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-extrabold text-[#da2527]">
                          {stage.displayValue}
                        </span>
                      </span>
                    </div>
                    {stage.note && (
                      <p className="text-[11px] font-semibold text-amber-700">{stage.note}</p>
                    )}
                    <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
                      <div
                        className={`h-full rounded-full ${colors[index] ?? 'bg-[#da2527]'}`}
                        style={{ width: `${barPct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="space-y-4 lg:col-span-5">
            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
                <p className="text-xs font-bold text-slate-500">1. Lead đã xác thực SĐT</p>
                <p className="mt-1.5 text-2xl font-black text-slate-900">
                  {data.conversion.phoneVerifiedCount} / {data.conversion.totalLeads}
                </p>
                <p className="mt-1 text-[11px] text-slate-500">
                  Hot Lead: {data.conversion.hotProgramLeads}
                </p>
              </div>
              <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
                <p className="text-xs font-bold text-slate-500">2. Đồng ý dùng cho học tập</p>
                <p className="mt-1.5 text-2xl font-black text-sky-700">
                  {data.conversion.educationConsentCount}
                </p>
                <p className="mt-1 text-[11px] text-slate-500">
                  Không dùng thay đồng ý tư vấn
                </p>
              </div>
              <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
                <p className="text-xs font-bold text-slate-500">3. Đồng ý nhận tư vấn lộ trình</p>
                <p className="mt-1.5 text-2xl font-black text-emerald-700">
                  {data.conversion.careerMarketingConsentCount}
                </p>
                <p className="mt-1 text-[11px] text-slate-500">
                  Đã trừ hồ sơ thu hồi hoặc từ chối
                </p>
              </div>
              <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
                <p className="text-xs font-bold text-slate-500">4. Đủ 18+ hoặc PH &lt;18 duyệt</p>
                <p className="mt-1.5 text-2xl font-black text-slate-900">
                  {data.conversion.guardianVerifiedOrAdultCount}
                </p>
                <p className="mt-1 text-[11px] text-amber-700">
                  Chờ duyệt PH &lt;18: {data.conversion.under18PendingGuardianLeads}
                </p>
              </div>
              <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
                <p className="text-xs font-bold text-slate-500">5. Đủ ĐK chuyển CRM thật</p>
                <p className="mt-1.5 text-2xl font-black text-[#da2527]">
                  {data.conversion.eligibleForCrmCount}
                </p>
                <p className="mt-1 text-[11px] text-slate-500">
                  SĐT + đồng ý tư vấn + PH duyệt
                </p>
              </div>
              <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
                <p className="text-xs font-bold text-slate-500">6. Đã đồng bộ CRM thật</p>
                <p className="mt-1.5 text-2xl font-black text-slate-900">
                  {data.conversion.crmConfirmedCount !== null
                    ? `${data.conversion.crmConfirmedCount} (${data.conversion.crmSyncRatePct ?? 0}%)`
                    : 'N/A'}
                </p>
                <p className="mt-1 text-[11px] font-semibold text-amber-700">
                  {data.conversion.crmStatusLabel}
                </p>
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
              <p className="mb-3 text-xs font-extrabold uppercase tracking-wider text-slate-500">
                Chỉ số chờ kết nối nguồn ngoài
              </p>
              <div className="space-y-2.5">
                {Object.values(data.conversion.unconnectedMetrics).map((metric) => (
                  <div
                    key={metric.label}
                    className="flex items-center justify-between gap-3 rounded-xl bg-slate-50 px-3 py-2 text-xs"
                  >
                    <div>
                      <p className="font-bold text-slate-800">{metric.label}</p>
                      <p className="text-[11px] text-slate-500">{metric.reason}</p>
                    </div>
                    <StatusBadge label={metric.displayValue} tone="neutral" />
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
    <section key="operations" className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-extrabold text-slate-900">
          Vận hành &amp; Trạng thái Hệ thống
        </h2>
        <StatusBadge label="M01.03" tone="info" />
      </div>

      <div className={`grid grid-cols-1 gap-4 md:grid-cols-2 ${operationsGridCols}`}>
        <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-500">Cơ sở dữ liệu hệ thống</span>
            <Database className="h-4 w-4 text-emerald-600" />
          </div>
          <div className="mt-3">
            <StatusBadge
              dot
              tone={data.operations.database.status === 'connected' ? 'success' : 'danger'}
              label={
                data.operations.database.status === 'connected' ? 'Đang kết nối' : 'Mất kết nối'
              }
            />
          </div>
          <p className="mt-3 text-[11px] text-slate-500">
            Cập nhật lúc: {new Date(data.operations.runtime.asOf).toLocaleString('vi-VN')}
          </p>
        </article>

        <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-500">Kho lưu trữ media (R2)</span>
            <HardDrive className="h-4 w-4 text-slate-500" />
          </div>
          <div className="mt-3">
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
          <p className="mt-3 text-[11px] text-slate-500">
            Bảo mật SĐT:{' '}
            {data.operations.runtime.piiKeyConfigured
              ? 'Khóa mã hóa đã sẵn sàng'
              : 'Chưa cấu hình khóa bảo mật'}
          </p>
        </article>

        {data.operations.draftPipeline && (
          <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-500">Hàng đợi Bản nháp Đề thi</span>
              <ShieldAlert className="h-4 w-4 text-slate-400" />
            </div>
            <p className="mt-2 text-2xl font-black text-slate-900">
              {data.operations.draftPipeline.draft + data.operations.draftPipeline.aiChecked} chờ duyệt
            </p>
            <p className="mt-2 text-[11px] text-slate-500">
              {data.operations.draftPipeline.approved} đã duyệt ·{' '}
              {data.operations.draftPipeline.published} đã xuất bản
            </p>
          </article>
        )}

        {data.operations.crmOutbox && (
          <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-500">Hàng đợi đồng bộ CRM</span>
              <AlertTriangle className="h-4 w-4 text-slate-400" />
            </div>
            <p className="mt-2 text-2xl font-black text-slate-900">
              {data.operations.crmOutbox.failed + data.operations.crmOutbox.deadLetter} lỗi
            </p>
            <p className="mt-2 text-[11px] text-slate-500">
              {data.operations.crmOutbox.pending} đang chờ ·{' '}
              {data.operations.crmOutbox.delivered} đã đồng bộ
            </p>
          </article>
        )}
      </div>
    </section>
  );

  const alertsSection = (
    <section key="alerts" className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-lg font-extrabold text-slate-900">
            Cảnh báo &amp; Việc cần xử lý
          </h2>
          <p className="text-xs text-slate-500">
            Hiển thị các cảnh báo thuộc phạm vi phụ trách của vai trò{' '}
            <strong className="font-semibold text-slate-700">{roleDisplayLabel}</strong>.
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
              className="flex flex-col justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs"
            >
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <StatusBadge
                    dot
                    label={SEVERITY_LABEL[alert.severity]}
                    tone={SEVERITY_TONE[alert.severity]}
                  />
                  <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-extrabold text-slate-700">
                    {alert.count} mục
                  </span>
                </div>
                <h3 className="text-sm font-extrabold text-slate-900">{alert.title}</h3>
                <p className="text-xs leading-relaxed text-slate-600">{alert.detail}</p>
              </div>
              <div>
                <Link
                  href={alert.actionHref}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-800 transition-colors hover:border-[#da2527] hover:bg-rose-50 hover:text-[#da2527]"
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
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-[#da2527]">
            M01 · Bảng điều khiển Điều hành
          </p>
          <h1 className="mt-1 text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">
            Tổng quan Học thuật, Chuyển đổi &amp; Vận hành
          </h1>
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
              className="inline-flex items-center gap-2 rounded-xl bg-[#da2527] px-4 py-2 text-xs font-bold text-white transition-colors hover:bg-[#b81e20]"
            >
              <ClipboardCheck className="h-4 w-4" />
              <span>Kiểm duyệt đề</span>
            </Link>
          ) : (
            canViewLeads && (
              <Link
                href="/leads"
                className="inline-flex items-center gap-2 rounded-xl bg-[#da2527] px-4 py-2 text-xs font-bold text-white transition-colors hover:bg-[#b81e20]"
              >
                <TrendingUp className="h-4 w-4" />
                <span>Mở Lead Lifecycle</span>
              </Link>
            )
          )}
        </div>
      </div>

      {/* Phím tắt điều hành nhanh cho Quản trị viên & Kiểm toán */}
      {showAdminQuickLinks && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {adminQuickShortcuts.map((shortcut) => {
            const Icon = shortcut.icon;
            return (
              <Link
                key={shortcut.href}
                href={shortcut.href}
                className="group flex items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-4 py-3 shadow-xs transition-all hover:border-rose-200 hover:bg-rose-50/30"
              >
                <div className="flex items-center gap-3">
                  <span
                    className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${shortcut.toneClass}`}
                  >
                    <Icon className="h-4 w-4" />
                  </span>
                  <div>
                    <p className="text-xs font-extrabold text-slate-900 group-hover:text-[#da2527]">
                      {shortcut.label}
                    </p>
                    <p className="text-[11px] text-slate-500">{shortcut.description}</p>
                  </div>
                </div>
                <ArrowRight className="h-4 w-4 shrink-0 text-slate-400 transition-transform group-hover:translate-x-0.5 group-hover:text-[#da2527]" />
              </Link>
            );
          })}
        </div>
      )}

      {/* Filter Bar (M01.01 + M01.02) */}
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
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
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
