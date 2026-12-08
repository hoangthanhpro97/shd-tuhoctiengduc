'use client';

import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Award,
  CheckCircle2,
  Database,
  Flame,
  HardDrive,
  RefreshCw,
  ShieldAlert,
  TrendingUp,
  Users,
} from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { hasPermission } from '../lib/permissions';
import { type AdminUser } from '../lib/roles';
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

  const canViewLeads = hasPermission(user.role, 'leads:read');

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
        throw new Error(payload?.detail ?? 'Không thể tải dữ liệu Dashboard.');
      }
      setData(payload);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Lỗi kết nối Dashboard.');
    } finally {
      setLoading(false);
    }
  }

  const maxFunnelCount = Math.max(1, data.conversion?.funnel[0]?.count ?? 1);

  const academicCards = [
    {
      label: 'Hoạt động thi (Attempt Metrics)',
      value: data.academic.totalAttempts.toLocaleString('vi-VN'),
      sub: `Full Test: ${data.academic.fullTest.totalAttempts} lượt · Kỹ năng đơn: ${data.academic.skillOnly.totalAttempts} lượt`,
      icon: Activity,
      tone: 'bg-sky-50 text-sky-700',
    },
    {
      label: 'Tỷ lệ hoàn thành theo lượt',
      value: data.academic.completionRatePct !== null ? `${data.academic.completionRatePct}%` : 'N/A',
      sub: `${data.academic.completedAttempts}/${data.academic.totalAttempts} lượt nộp · ${data.academic.gradedCount} đã chấm`,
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
      label: 'Tỷ lệ đạt chuẩn Full Test (Pass)',
      value: data.academic.passRatePct !== null ? `${data.academic.passRatePct}%` : 'N/A',
      sub:
        data.academic.skillOnly.gradedCount > 0
          ? `Full Test: ${data.academic.fullTest.passRatePct ?? 'N/A'}% · Kỹ năng đơn: ${data.academic.skillOnly.passRatePct ?? 'N/A'}%`
          : data.academic.passRatePct !== null
            ? 'Mức benchmark pass trên Full Test thật'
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
      render: (row) => (
        <div className="flex flex-col items-end gap-1">
          <span className="font-semibold text-slate-700">{row.attemptCount}</span>
          {row.isSmallSample && <StatusBadge label="Mẫu nhỏ (<5)" tone="warning" />}
        </div>
      ),
    },
    {
      key: 'wrongCount',
      header: 'Số lượt sai',
      align: 'right',
      render: (row) => <span className="font-bold text-slate-900">{row.wrongCount}</span>,
    },
    {
      key: 'wrongRatePct',
      header: 'Tỷ lệ sai',
      align: 'right',
      render: (row) => <StatusBadge label={`${row.wrongRatePct}%`} tone="danger" />,
    },
  ];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-[#da2527]">
            M01 · Dashboard Điều Hành · Real-Only Neon PostgreSQL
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
                ? 'Production Real-Only'
                : `Stage: ${data.operations.runtime.stage} (Demo tách biệt)`
            }
          />
          {canViewLeads && (
            <Link
              href="/leads"
              className="inline-flex items-center gap-2 rounded-xl bg-[#da2527] px-4 py-2 text-xs font-bold text-white transition-colors hover:bg-[#b81e20]"
            >
              <TrendingUp className="h-4 w-4" />
              <span>Mở Lead CRM</span>
            </Link>
          )}
        </div>
      </div>

      {/* SEC-07 Demo Context Separation Notice (never mixed into real KPI numbers) */}
      {data.demoContext && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-amber-200 bg-amber-50/80 px-4 py-3 text-xs text-amber-900">
          <p className="font-semibold">
            <strong>Môi trường Demo được cô lập:</strong> {data.demoContext.note} (Hiện có{' '}
            <code className="font-mono font-bold">{data.demoContext.isolatedDemoLeadsCount}</code>{' '}
            bản ghi demo trong <code className="font-mono">admin_demo_leads</code> — không cộng vào
            chỉ số bên dưới).
          </p>
          <StatusBadge label="SEC-07 · Tách sạch Demo" tone="warning" />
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

      {loading ? (
        <LoadingSkeleton lines={5} />
      ) : (
        <>
          {/* KHỐI 1: M01.01 KPI HỌC THUẬT */}
          <section className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-extrabold text-slate-900">
                1. KPI Học thuật (Real-only · {data.filters.range === 'all' ? 'Toàn thời gian' : data.filters.range})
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

            <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
              <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs lg:col-span-5">
                <h3 className="text-base font-extrabold text-slate-900">
                  Phân bổ lượt thi theo Chuẩn khảo thí
                </h3>
                <p className="text-xs text-slate-500">
                  Đếm thực từ <code className="font-mono">exam_attempts</code> &amp; số đề{' '}
                  <code className="font-mono">published</code>.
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

              <div className="lg:col-span-7">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-base font-extrabold text-slate-900">
                      Top câu hỏi hay sai nhất (result_item_scores)
                    </h3>
                    <p className="text-xs text-slate-500">
                      Thống kê câu sai thực tế không lộ đáp án kín.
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
                  rows={data.academic.topWrongQuestions}
                  rowKey={(row) => `${row.examSlug}-${row.sourceQuestionId}`}
                  emptyTitle="Chưa phát sinh câu trả lời sai"
                  emptyDescription="Khi học viên hoàn thành và nộp bài trên Web Tự Học, các câu có tỷ lệ sai cao sẽ hiện ở đây."
                />
              </div>
            </div>
          </section>

          {/* KHỐI 2: M01.02 KPI CHUYỂN ĐỔI & PHỄU (RBAC-GATED) */}
          <section className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-extrabold text-slate-900">
                2. KPI Chuyển đổi &amp; Phễu Lead (Real-only)
              </h2>
              <StatusBadge label="M01.02" tone="info" />
            </div>

            {data.conversion === null ? (
              <EmptyState
                title="Số liệu chuyển đổi Lead/CRM được ẩn theo phân quyền RBAC"
                description="Vai trò hiện tại không có quyền xem dữ liệu Lead/CRM. Chỉ Quản trị viên, Tư vấn, DPO hoặc Kiểm toán mới truy cập phễu chuyển đổi."
              />
            ) : (
              <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
                <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs lg:col-span-7">
                  <div className="mb-4 flex items-center justify-between">
                    <div>
                      <h3 className="text-base font-extrabold text-slate-900">
                        Phễu chuyển đổi theo Người học duy nhất (Unique Cohort Funnel)
                      </h3>
                      <p className="text-xs text-slate-500">
                        Thống nhất mẫu số theo người học duy nhất trong cùng khung thời gian &amp; chuẩn thi; loại trừ hoàn toàn bản ghi <code className="font-mono">OC-DEMO-*</code>.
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
                      <p className="text-xs font-bold text-slate-500">2. Consent học tập (shd_education)</p>
                      <p className="mt-1.5 text-2xl font-black text-sky-700">
                        {data.conversion.educationConsentCount}
                      </p>
                      <p className="mt-1 text-[11px] text-slate-500">
                        Không dùng thay Consent tư vấn
                      </p>
                    </div>
                    <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
                      <p className="text-xs font-bold text-slate-500">3. Consent tư vấn (shd_career)</p>
                      <p className="mt-1.5 text-2xl font-black text-emerald-700">
                        {data.conversion.careerMarketingConsentCount}
                      </p>
                      <p className="mt-1 text-[11px] text-slate-500">
                        Đã trừ bản ghi thu hồi/opt-out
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
                        SĐT + shd_career + PH &lt;18 hợp lệ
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

                  {/* Nguồn ngoài chưa kết nối => luôn hiện N/A minh bạch */}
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
            )}
          </section>

          {/* KHỐI 3: M01.03 KPI VẬN HÀNH */}
          <section className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-extrabold text-slate-900">
                3. KPI Vận hành &amp; Trạng thái Hệ thống
              </h2>
              <StatusBadge label="M01.03" tone="info" />
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
              <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-500">Neon PostgreSQL</span>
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
                  <span className="text-xs font-bold text-slate-500">Cloudflare R2 Storage</span>
                  <HardDrive className="h-4 w-4 text-slate-500" />
                </div>
                <div className="mt-3">
                  <StatusBadge
                    dot
                    tone={data.operations.r2Storage.status === 'configured' ? 'success' : 'warning'}
                    label={
                      data.operations.r2Storage.status === 'configured'
                        ? 'Đã cấu hình R2'
                        : 'Chưa cấu hình R2'
                    }
                  />
                </div>
                <p className="mt-3 text-[11px] text-slate-500">
                  Mã hóa PII:{' '}
                  {data.operations.runtime.piiKeyConfigured ? 'Khóa 32+ ký tự sẵn sàng' : 'Chưa đặt khóa Production'}
                </p>
              </article>

              <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-500">Hàng đợi Bản nháp Đề thi</span>
                  <ShieldAlert className="h-4 w-4 text-slate-400" />
                </div>
                {data.operations.draftPipeline ? (
                  <>
                    <p className="mt-2 text-2xl font-black text-slate-900">
                      {data.operations.draftPipeline.draft + data.operations.draftPipeline.aiChecked} chờ duyệt
                    </p>
                    <p className="mt-2 text-[11px] text-slate-500">
                      {data.operations.draftPipeline.approved} đã duyệt ·{' '}
                      {data.operations.draftPipeline.published} đã xuất bản
                    </p>
                  </>
                ) : (
                  <p className="mt-3 text-xs text-slate-500">Ẩn theo quyền vai trò</p>
                )}
              </article>

              <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-500">Hàng đợi CRM Outbox</span>
                  <AlertTriangle className="h-4 w-4 text-slate-400" />
                </div>
                {data.operations.crmOutbox ? (
                  <>
                    <p className="mt-2 text-2xl font-black text-slate-900">
                      {data.operations.crmOutbox.failed + data.operations.crmOutbox.deadLetter} lỗi
                    </p>
                    <p className="mt-2 text-[11px] text-slate-500">
                      {data.operations.crmOutbox.pending} pending ·{' '}
                      {data.operations.crmOutbox.delivered} delivered
                    </p>
                  </>
                ) : (
                  <p className="mt-3 text-xs text-slate-500">Ẩn theo quyền vai trò</p>
                )}
              </article>
            </div>
          </section>

          {/* KHỐI 4: M01.04 CẢNH BÁO CẦN XỬ LÝ (THEO RBAC) */}
          <section className="space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-lg font-extrabold text-slate-900">
                  4. Cảnh báo cần xử lý (Actionable Alerts)
                </h2>
                <p className="text-xs text-slate-500">
                  Hiển thị chính xác các cảnh báo thuộc phạm vi quyền của vai trò{' '}
                  <code className="font-mono">{user.role}</code>.
                </p>
              </div>
              <StatusBadge label={`${data.alerts.length} cảnh báo`} tone={data.alerts.length > 0 ? 'warning' : 'success'} />
            </div>

            {data.alerts.length === 0 ? (
              <EmptyState
                title="Không có cảnh báo tồn đọng trong phạm vi quyền của bạn"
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
                        <StatusBadge dot label={SEVERITY_LABEL[alert.severity]} tone={SEVERITY_TONE[alert.severity]} />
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
        </>
      )}
    </div>
  );
}
