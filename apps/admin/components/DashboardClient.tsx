'use client';

import { BookOpenCheck, ClipboardCheck, Eye, RefreshCw, ShieldCheck, TrendingUp } from 'lucide-react';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import {
  getVisibleDashboardTabs,
  type DashboardAcademicScopeFilter,
  type DashboardAcademicSkillFilter,
  type DashboardDataOriginFilter,
  type DashboardDateRange,
  type DashboardExamStandard,
  type DashboardTabKey,
} from '../lib/dashboard-analytics';
import { normalizeAdminRole, type AdminUser, type StaffCanonicalRole } from '../lib/roles';
import type { DashboardKpiData } from '../lib/server/kpi-service';
import { AdminOverviewWorkspace } from './dashboard/AdminOverviewWorkspace';
import { AdvisorConsultingWorkspace } from './dashboard/AdvisorConsultingWorkspace';
import { DashboardSecondaryTabPanel } from './dashboard/DashboardPreviewTabs';
import { DpoComplianceWorkspace } from './dashboard/DpoComplianceWorkspace';
import { MissingResultsDrawer } from './dashboard/MissingResultsDrawer';
import { TeacherAcademicWorkspace } from './dashboard/TeacherAcademicWorkspace';
import { ErrorBanner, LoadingSkeleton, StatusBadge } from './ui';

const RANGE_OPTIONS: ReadonlyArray<{ value: DashboardDateRange; label: string }> = [
  { value: '7d', label: '7 ngày' },
  { value: '30d', label: '30 ngày' },
  { value: '90d', label: '90 ngày' },
  { value: 'all', label: 'Toàn thời gian' },
];

const ROLE_CENTER_META: Record<
  StaffCanonicalRole,
  {
    title: string;
    subtitle: string;
    ctaHref: string | null;
    ctaLabel: string | null;
  }
> = {
  admin: {
    title: 'Trung tâm điều hành',
    subtitle: 'Learning Intelligence · Toàn nền tảng SHD Tự Học Tiếng Đức',
    ctaHref: '/leads',
    ctaLabel: 'Mở Lead CRM',
  },
  auditor: {
    title: 'Trung tâm điều hành · Giám sát',
    subtitle: 'Kiểm toán toàn hệ thống (Chế độ chỉ đọc)',
    ctaHref: null,
    ctaLabel: null,
  },
  teacher: {
    title: 'Trung tâm học thuật',
    subtitle: 'Học liệu · Đề thi · Kết quả học tập (Zero-PII)',
    ctaHref: '/exams/reviews',
    ctaLabel: 'Mở hàng đợi duyệt đề',
  },
  advisor: {
    title: 'Trung tâm tư vấn',
    subtitle: 'Lead Lifecycle · Hồ sơ học viên · Consent & Phụ huynh <18',
    ctaHref: '/leads',
    ctaLabel: 'Mở danh sách Lead',
  },
  dpo: {
    title: 'Trung tâm giám sát tuân thủ',
    subtitle: 'Consent · Vị thành niên · Quyền dữ liệu',
    ctaHref: '/leads',
    ctaLabel: 'Kiểm tra trạng thái Consent',
  },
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

function renderRoleCtaIcon(role: StaffCanonicalRole) {
  if (role === 'teacher') return <ClipboardCheck className="h-3.5 w-3.5" aria-hidden="true" />;
  if (role === 'dpo') return <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />;
  if (role === 'advisor') return <BookOpenCheck className="h-3.5 w-3.5" aria-hidden="true" />;
  return <TrendingUp className="h-3.5 w-3.5" aria-hidden="true" />;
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
  const [dataOrigin, setDataOrigin] = useState<DashboardDataOriginFilter>(
    initialData.filters.dataOrigin ??
      (initialData.operations.runtime.stage === 'production' ? 'production' : 'demo'),
  );
  const [skill, setSkill] = useState<DashboardAcademicSkillFilter>(
    initialData.academicAnalytics?.filters.skill ?? 'all',
  );
  const [examScope, setExamScope] = useState<DashboardAcademicScopeFilter>(
    initialData.academicAnalytics?.filters.examScope ?? 'all',
  );
  const [activeTab, setActiveTab] = useState<DashboardTabKey>(initialTab);
  const [missingDrawerOpen, setMissingDrawerOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const canonicalRole = normalizeAdminRole(user.role);
  const isTeacher = canonicalRole === 'teacher';
  const isReadOnlyAuditor = canonicalRole === 'auditor';
  const canViewAcademicTab =
    canonicalRole === 'admin' || canonicalRole === 'teacher' || canonicalRole === 'auditor';
  const centerMeta = ROLE_CENTER_META[canonicalRole];
  const visibleTabs = useMemo(() => getVisibleDashboardTabs(user.role), [user.role]);
  const safeActiveTab: DashboardTabKey = visibleTabs.some((t) => t.key === activeTab)
    ? activeTab
    : 'overview';

  async function fetchFilteredDashboard(
    nextRange: DashboardDateRange,
    nextStandard: DashboardExamStandard,
    nextSkill: DashboardAcademicSkillFilter = skill,
    nextExamScope: DashboardAcademicScopeFilter = examScope,
    nextDataOrigin: DashboardDataOriginFilter = dataOrigin,
  ) {
    setRange(nextRange);
    setStandard(nextStandard);
    setSkill(nextSkill);
    setExamScope(nextExamScope);
    setDataOrigin(nextDataOrigin);
    setLoading(true);
    setErrorMsg(null);
    try {
      const qs = new URLSearchParams({
        range: nextRange,
        standard: nextStandard,
        skill: nextSkill,
        examScope: nextExamScope,
      });
      if (data.operations.runtime.stage !== 'production') {
        qs.set('dataOrigin', nextDataOrigin);
      }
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

  function renderRoleOverview() {
    if (canonicalRole === 'teacher' && data.teacherWorkspace) {
      return (
        <TeacherAcademicWorkspace
          data={data}
          workspace={data.teacherWorkspace}
          onOpenMissingResults={() => setMissingDrawerOpen(true)}
          onSelectTab={handleTabChange}
        />
      );
    }

    if (canonicalRole === 'advisor' && data.advisorWorkspace && data.conversion) {
      return (
        <AdvisorConsultingWorkspace
          conversion={data.conversion}
          workspace={data.advisorWorkspace}
          onOpenMissingResults={() => setMissingDrawerOpen(true)}
        />
      );
    }

    if (canonicalRole === 'dpo' && data.dpoWorkspace) {
      return (
        <DpoComplianceWorkspace
          workspace={data.dpoWorkspace}
          onOpenMissingResults={() => setMissingDrawerOpen(true)}
        />
      );
    }

    return (
      <AdminOverviewWorkspace
        data={data}
        range={range}
        userRole={user.role}
        onSelectTab={handleTabChange}
      />
    );
  }

  return (
    <div className="space-y-5">
      {/* A. Role-Specific Header + Controls + RBAC-Scoped Tab Strip */}
      <header className="space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-[#111827]">
              {centerMeta.title}
            </h1>
            <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-[#6B7280]">
              <span>{centerMeta.subtitle}</span>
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
              className="whitespace-nowrap"
            />

            {canonicalRole === 'auditor' ? (
              <span className="inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-lg border border-[#E5E7EB] bg-[#FAFAFA] px-3 text-xs font-medium text-[#374151]">
                <Eye className="h-3.5 w-3.5 text-[#6B7280]" aria-hidden="true" />
                <span>Chế độ kiểm toán chỉ đọc</span>
              </span>
            ) : (
              centerMeta.ctaHref &&
              centerMeta.ctaLabel && (
                <Link
                  href={centerMeta.ctaHref}
                  className="inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-lg bg-[#DA2527] px-3.5 text-xs font-semibold text-white transition-colors hover:bg-[#b81e20]"
                >
                  {renderRoleCtaIcon(canonicalRole)}
                  <span>{centerMeta.ctaLabel}</span>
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

            {data.operations.runtime.stage !== 'production' && (
              <label className="inline-flex items-center text-xs">
                <span className="sr-only">Lọc theo nguồn dữ liệu sự kiện</span>
                <select
                  aria-label="Nguồn dữ liệu sự kiện"
                  value={dataOrigin}
                  disabled={loading}
                  onChange={(e) =>
                    void fetchFilteredDashboard(
                      range,
                      standard,
                      skill,
                      examScope,
                      e.target.value as DashboardDataOriginFilter,
                    )
                  }
                  className="h-8 rounded-lg border border-[#E5E7EB] bg-[#FAFAFA] px-2.5 text-xs font-medium text-[#374151] outline-none transition-colors hover:bg-white focus:border-[#DA2527]"
                >
                  <option value="demo">Nguồn: Demo (Cô lập)</option>
                  <option value="production">Nguồn: Production</option>
                  <option value="test">Nguồn: Test / Dev</option>
                  <option value="legacy_unclassified">Nguồn: Cũ chưa phân loại</option>
                </select>
              </label>
            )}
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

        {/* Role-Filtered Tab Navigation Underline Strip */}
        <nav
          aria-label="Phân khu bảng điều khiển"
          className="flex items-center gap-1 overflow-x-auto border-b border-[#E5E7EB]"
        >
          {visibleTabs.map((tab) => {
            const active = safeActiveTab === tab.key;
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
      ) : safeActiveTab !== 'overview' ? (
        <DashboardSecondaryTabPanel
          tab={safeActiveTab}
          data={data}
          range={range}
          dataOrigin={dataOrigin}
          skill={skill}
          examScope={examScope}
          isTeacher={isTeacher}
          isReadOnlyAuditor={isReadOnlyAuditor}
          canManageCostLedger={canonicalRole === 'admin'}
          canViewAcademicTab={canViewAcademicTab}
          onAcademicFilterChange={(nextSkill, nextScope) =>
            void fetchFilteredDashboard(range, standard, nextSkill, nextScope)
          }
          onRefreshDashboard={() =>
            void fetchFilteredDashboard(range, standard, skill, examScope, dataOrigin)
          }
          onOpenMissingResults={() => setMissingDrawerOpen(true)}
        />
      ) : (
        renderRoleOverview()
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
