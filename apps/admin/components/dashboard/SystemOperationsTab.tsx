'use client';

import {
  Activity,
  ArrowRight,
  Database,
  Gift,
  Globe,
  HardDrive,
  Link2,
  ShieldCheck,
  Users,
} from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import type { DashboardDateRange } from '../../lib/dashboard-analytics';
import type { SystemOperationsData } from '../../lib/server/kpi-service';
import { EmptyState, StatusBadge } from '../ui';
import {
  DistributionBarChart,
  TrendComparisonChart,
  type TrendPoint,
} from '../ui/charts';

export interface SystemOperationsTabProps {
  analytics: SystemOperationsData | null | undefined;
  range: DashboardDateRange;
  isReadOnlyAuditor?: boolean;
}

type AuditChartView = 'trend' | 'groups';

export function SystemOperationsTab({
  analytics,
  range,
  isReadOnlyAuditor = false,
}: SystemOperationsTabProps) {
  const [auditChartView, setAuditChartView] = useState<AuditChartView>('trend');
  const [trendSeriesMode, setTrendSeriesMode] = useState<'all' | 'sensitive'>('all');

  if (!analytics) {
    return (
      <EmptyState
        title="Không có quyền truy cập phân khu Vận hành hệ thống"
        description="Phân khu sức khỏe hạ tầng, nhật ký bảo mật và quyền lợi chỉ hiển thị cho Quản trị viên và Kiểm toán viên."
      />
    );
  }

  const { services, environment, securityAudit, entitlementsAndGiftCodes, staffAndPrivacy } =
    analytics;

  const readiness = analytics.dataReadiness;
  const readinessSegments = [
    {
      key: 'available',
      label: 'đã có dữ liệu đầy đủ',
      count: readiness.available,
      pct: Math.round((readiness.available / readiness.total) * 100),
      barClass: 'bg-emerald-600',
      dotClass: 'bg-emerald-600',
    },
    {
      key: 'need_tracking',
      label: 'đã triển khai · chờ chu kỳ / 0046',
      count: readiness.needTracking,
      pct: Math.round((readiness.needTracking / readiness.total) * 100),
      barClass: 'bg-sky-500',
      dotClass: 'bg-sky-500',
    },
    {
      key: 'partial',
      label: 'có dữ liệu một phần / thiếu R2',
      count: readiness.partial,
      pct: Math.round((readiness.partial / readiness.total) * 100),
      barClass: 'bg-amber-500',
      dotClass: 'bg-amber-500',
    },
    {
      key: 'blocked',
      label: 'chờ tích hợp R2 (CRM/GA4)',
      count: readiness.blocked,
      pct: Math.max(
        0,
        100 -
          Math.round((readiness.available / readiness.total) * 100) -
          Math.round((readiness.needTracking / readiness.total) * 100) -
          Math.round((readiness.partial / readiness.total) * 100),
      ),
      barClass: 'bg-slate-400',
      dotClass: 'bg-slate-400',
    },
  ];

  const trendPoints: TrendPoint[] = securityAudit.dailyTrend.map((point) => ({
    key: point.dateKey,
    label: point.label,
    fullLabel: point.fullLabel,
    value: trendSeriesMode === 'all' ? point.adminEvents : point.piiAndLimitEvents,
    previousValue:
      trendSeriesMode === 'all' ? point.previousAdminEvents : point.previousPiiAndLimitEvents,
  }));

  const actionGroupBars = securityAudit.actionGroups.map((grp) => ({
    key: grp.key,
    label: grp.label,
    value: grp.count,
    meta: 'sự kiện',
    color: grp.key === 'rate_limited' || grp.key === 'pii_reveal' ? '#DA2527' : '#334155',
  }));

  return (
    <div className="space-y-6">
      {/* Environment & Runtime Isolation Banner */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#E5E7EB] bg-[#FAFAFA] px-4 py-2.5 text-xs text-[#374151]">
        <div className="flex flex-wrap items-center gap-2.5">
          <Activity className="h-3.5 w-3.5 text-[#6B7280]" aria-hidden="true" />
          <span>
            Môi trường vận hành:{' '}
            <strong className="text-[#111827]">
              {environment.runtimeStage === 'production' ? 'Production chính thức' : 'Demo cô lập'}
            </strong>
          </span>
          <span aria-hidden="true">·</span>
          <span>
            Khóa mã hóa SĐT:{' '}
            <strong className="text-[#111827]">
              {environment.piiKeyConfigured ? 'Đạt chuẩn 32+ ký tự' : 'Chưa cấu hình chuẩn'}
            </strong>
          </span>
          {environment.isolatedDemoLeadsCount !== null && (
            <>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">
                Hồ sơ mẫu Demo tách riêng:{' '}
                <strong className="text-[#111827]">
                  {environment.isolatedDemoLeadsCount.toLocaleString('vi-VN')}
                </strong>
              </span>
            </>
          )}
        </div>
        {isReadOnlyAuditor && <StatusBadge dot tone="info" label="Chế độ kiểm toán chỉ đọc" />}
      </div>

      {/* Tier 1 — 4 Live Service Health Cards */}
      <section aria-label="Sức khỏe 4 dịch vụ hạ tầng">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <article className="rounded-lg border border-[#E5E7EB] bg-white p-4">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#6B7280]">
                <Database className="h-3.5 w-3.5" aria-hidden="true" />
                <span>PostgreSQL Database</span>
              </span>
              <StatusBadge
                dot
                tone={services.database.status === 'connected' ? 'success' : 'danger'}
                label={services.database.status === 'connected' ? 'Đã kết nối' : 'Gián đoạn'}
              />
            </div>
            <p className="mt-3 text-2xl font-semibold tracking-tight text-[#111827] tabular-nums">
              {services.database.latencyMs !== null ? `${services.database.latencyMs} ms` : 'N/A'}
            </p>
            <p className="mt-1.5 text-xs text-[#6B7280]">
              Độ trễ truy vấn trực tiếp ở lần tải dữ liệu vừa qua.
            </p>
          </article>

          <article className="rounded-lg border border-[#E5E7EB] bg-white p-4">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#6B7280]">
                <HardDrive className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Cloudflare R2 Storage</span>
              </span>
              <StatusBadge
                dot
                tone={services.r2Storage.status === 'configured' ? 'success' : 'warning'}
                label={services.r2Storage.status === 'configured' ? 'Đã cấu hình' : 'Chưa cấu hình'}
              />
            </div>
            <div className="mt-3 flex flex-wrap items-baseline gap-2">
              <p className="text-2xl font-semibold tracking-tight text-[#111827] tabular-nums">
                {services.r2Storage.verifiedAssetsCount.toLocaleString('vi-VN')} tệp
              </p>
              {services.r2Storage.metadataStatus === 'partial' && (
                <StatusBadge dot={false} tone="warning" label="PARTIAL" />
              )}
            </div>
            <p className="mt-1.5 text-xs text-[#6B7280] tabular-nums">
              {services.r2Storage.verifiedStorageMb !== null
                ? `${services.r2Storage.verifiedStorageMb} MB đã xác minh · ${services.r2Storage.failedAssetsCount} tệp lỗi`
                : `${services.r2Storage.missingSizeCount}/${services.r2Storage.verifiedAssetsCount} tệp chưa có dung lượng byte · Khóa PII: ${services.r2Storage.piiKeyConfigured ? 'Sẵn sàng' : 'Thiếu'}`}
            </p>
          </article>

          <article className="rounded-lg border border-[#E5E7EB] bg-white p-4">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#6B7280]">
                <Globe className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Website học viên</span>
              </span>
              <StatusBadge
                dot
                tone={services.studentWeb.status === 'configured' ? 'info' : 'neutral'}
                label={services.studentWeb.status === 'configured' ? 'Đã cấu hình' : 'Chưa rõ'}
              />
            </div>
            <p className="mt-3 truncate text-sm font-semibold text-[#111827]">
              {services.studentWeb.url
                ? services.studentWeb.url.replace(/^https?:\/\//i, '')
                : 'Chưa khai báo địa chỉ'}
            </p>
            <p className="mt-2 text-xs text-[#6B7280]">{services.studentWeb.note}</p>
          </article>

          <article className="rounded-lg border border-[#E5E7EB] bg-white p-4">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#6B7280]">
                <Link2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>One Center CRM</span>
              </span>
              <StatusBadge
                dot
                tone={services.oneCenterCrm.status === 'configured' ? 'success' : 'neutral'}
                label={
                  services.oneCenterCrm.status === 'configured'
                    ? 'Đã kết nối'
                    : 'Chưa kết nối · R2'
                }
              />
            </div>
            <p className="mt-3 text-xs font-semibold text-[#111827] tabular-nums">
              Hàng đợi gửi: {services.oneCenterCrm.outboxPending} chờ ·{' '}
              {services.oneCenterCrm.outboxDelivered} đã giao ·{' '}
              {services.oneCenterCrm.outboxFailed + services.oneCenterCrm.outboxDeadLetter} lỗi
            </p>
            <p className="mt-1.5 text-xs text-[#6B7280] tabular-nums">
              Sự kiện đến:{' '}
              {services.oneCenterCrm.inboundViewAvailable
                ? `${services.oneCenterCrm.inboundTotalEvents ?? 0} bản ghi (${services.oneCenterCrm.inboundProcessedEvents ?? 0} đã xử lý)`
                : 'N/A · Security view chưa áp dụng'}
            </p>
          </article>
        </div>
      </section>

      {/* Tier 2 — Security & Audit (7/12) + Entitlements, Gift Codes, Staff & Privacy (5/12) */}
      <section
        aria-label="Giám sát bảo mật, quyền lợi và nhân sự"
        className="grid grid-cols-1 items-start gap-5 lg:grid-cols-12"
      >
        <div className="space-y-4 rounded-lg border border-[#E5E7EB] bg-white p-5 lg:col-span-7">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-[#111827]">
                Hoạt động quản trị &amp; Cảnh báo bảo mật
              </h2>
              <p className="mt-0.5 text-xs text-[#6B7280]">
                Tổng hợp thao tác quản trị, mở khóa SĐT và giới hạn 429 (không hiển thị PII, IP hoặc raw payload).
              </p>
            </div>
            {!isReadOnlyAuditor && (
              <Link
                href="/staff"
                className="inline-flex items-center gap-1 whitespace-nowrap text-xs font-semibold text-[#111827] hover:text-[#DA2527]"
              >
                <span>Nhân sự &amp; Phiên</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            )}
          </div>

          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            <div className="rounded-lg border border-[#E5E7EB] bg-[#FAFAFA] p-3">
              <p className="text-[11px] font-medium text-[#6B7280]">Thao tác quản trị</p>
              <p className="mt-1 text-lg font-semibold text-[#111827] tabular-nums">
                {securityAudit.totalAdminAuditEvents.toLocaleString('vi-VN')}
              </p>
            </div>
            <div className="rounded-lg border border-[#E5E7EB] bg-[#FAFAFA] p-3">
              <p className="text-[11px] font-medium text-[#6B7280]">Mở khóa SĐT (PII)</p>
              <p className="mt-1 text-lg font-semibold text-[#111827] tabular-nums">
                {securityAudit.phoneRevealCount.toLocaleString('vi-VN')}
              </p>
            </div>
            <div className="rounded-lg border border-[#E5E7EB] bg-[#FAFAFA] p-3">
              <p className="text-[11px] font-medium text-[#6B7280]">Chặn 429 Reveal</p>
              <p
                className={`mt-1 text-lg font-semibold tabular-nums ${
                  securityAudit.phoneRevealRateLimitedCount > 0 ? 'text-[#DA2527]' : 'text-[#111827]'
                }`}
              >
                {securityAudit.phoneRevealRateLimitedCount.toLocaleString('vi-VN')}
              </p>
            </div>
            <div className="rounded-lg border border-[#E5E7EB] bg-[#FAFAFA] p-3">
              <p className="text-[11px] font-medium text-[#6B7280]">Đăng nhập lỗi / từ chối</p>
              <p className="mt-1 text-lg font-semibold text-[#111827] tabular-nums">
                {securityAudit.coreAuditViewAvailable
                  ? (securityAudit.failedOrDeniedLoginCount ?? 0).toLocaleString('vi-VN')
                  : 'N/A'}
              </p>
              <p className="text-[10px] text-[#6B7280] tabular-nums">
                {securityAudit.coreAuditViewAvailable
                  ? `Trên ${securityAudit.totalCoreAuditEvents ?? 0} bản ghi core`
                  : 'Security view chưa áp dụng'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div
              role="group"
              aria-label="Chế độ biểu đồ bảo mật"
              className="inline-flex items-center gap-0.5 rounded-lg border border-[#E5E7EB] bg-[#FAFAFA] p-0.5"
            >
              <button
                type="button"
                aria-pressed={auditChartView === 'trend'}
                onClick={() => setAuditChartView('trend')}
                className={`rounded-md px-2.5 py-1 text-[11px] transition-colors ${
                  auditChartView === 'trend'
                    ? 'bg-white font-semibold text-[#111827] ring-1 ring-[#E5E7EB]'
                    : 'font-medium text-[#6B7280] hover:text-[#111827]'
                }`}
              >
                Xu hướng theo ngày
              </button>
              <button
                type="button"
                aria-pressed={auditChartView === 'groups'}
                onClick={() => setAuditChartView('groups')}
                className={`rounded-md px-2.5 py-1 text-[11px] transition-colors ${
                  auditChartView === 'groups'
                    ? 'bg-white font-semibold text-[#111827] ring-1 ring-[#E5E7EB]'
                    : 'font-medium text-[#6B7280] hover:text-[#111827]'
                }`}
              >
                Phân bổ nhóm hành động
              </button>
            </div>

            {auditChartView === 'trend' && (
              <div
                role="group"
                aria-label="Nhánh sự kiện xu hướng"
                className="inline-flex items-center gap-1 text-[11px]"
              >
                <button
                  type="button"
                  onClick={() => setTrendSeriesMode('all')}
                  className={`rounded px-2 py-0.5 ${
                    trendSeriesMode === 'all'
                      ? 'bg-[#111827] font-semibold text-white'
                      : 'border border-[#E5E7EB] bg-white text-[#374151]'
                  }`}
                >
                  Tất cả thao tác
                </button>
                <button
                  type="button"
                  onClick={() => setTrendSeriesMode('sensitive')}
                  className={`rounded px-2 py-0.5 ${
                    trendSeriesMode === 'sensitive'
                      ? 'bg-[#DA2527] font-semibold text-white'
                      : 'border border-[#E5E7EB] bg-white text-[#374151]'
                  }`}
                >
                  Nhạy cảm (PII &amp; Nhân sự)
                </button>
              </div>
            )}
          </div>

          {auditChartView === 'trend' ? (
            <TrendComparisonChart
              points={trendPoints}
              metricLabel={
                trendSeriesMode === 'all' ? 'Thao tác quản trị theo ngày' : 'Thao tác nhạy cảm theo ngày'
              }
              unitLabel="sự kiện"
              ariaLabel="Biểu đồ xu hướng nhật ký bảo mật theo ngày"
              showPreviousSeries={range !== 'all' && securityAudit.hasPreviousTrendData}
              emptyTitle="Chưa phát sinh nhật ký quản trị trong khung thời gian lọc"
              emptyDescription="Thử mở rộng sang 30 ngày hoặc Toàn thời gian để theo dõi lịch sử thao tác."
            />
          ) : (
            <DistributionBarChart
              items={actionGroupBars}
              ariaLabel="Biểu đồ phân bổ nhóm thao tác quản trị"
              emptyTitle="Chưa có dữ liệu thao tác quản trị"
            />
          )}
        </div>

        <div className="space-y-4 lg:col-span-5">
          {/* Entitlements & Gift Codes Card */}
          <div className="rounded-lg border border-[#E5E7EB] bg-white p-5">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="flex items-center gap-2">
                <Gift className="h-4 w-4 text-[#DA2527]" aria-hidden="true" />
                <h2 className="text-sm font-semibold text-[#111827]">
                  Quyền lợi &amp; Mã quà tặng
                </h2>
              </div>
              {!isReadOnlyAuditor && (
                <Link
                  href="/gift-codes"
                  className="inline-flex items-center gap-1 whitespace-nowrap text-xs font-semibold text-[#111827] hover:text-[#DA2527]"
                >
                  <span>Quản lý Gift Codes</span>
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              )}
            </div>

            <div className="mt-3 grid grid-cols-2 gap-3">
              <div className="rounded-lg border border-[#E5E7EB] bg-[#FAFAFA] p-3">
                <p className="text-[11px] font-medium text-[#6B7280]">Quyền lợi đã cấp (View)</p>
                <p className="mt-1 text-lg font-semibold text-[#111827] tabular-nums">
                  {entitlementsAndGiftCodes.entitlementViewAvailable
                    ? (entitlementsAndGiftCodes.totalEntitlements ?? 0).toLocaleString('vi-VN')
                    : 'N/A'}
                </p>
                <p className="text-[11px] text-[#6B7280] tabular-nums">
                  {entitlementsAndGiftCodes.entitlementViewAvailable
                    ? `${entitlementsAndGiftCodes.unlockedEntitlements ?? 0} đã mở giải thích đầy đủ`
                    : 'Security view chưa áp dụng'}
                </p>
              </div>

              <div className="rounded-lg border border-[#E5E7EB] bg-[#FAFAFA] p-3">
                <p className="text-[11px] font-medium text-[#6B7280]">Gift Code Demo R1</p>
                <p className="mt-1 text-lg font-semibold text-[#111827] tabular-nums">
                  {entitlementsAndGiftCodes.activeGiftCodes}/{entitlementsAndGiftCodes.totalGiftCodes}{' '}
                  <span className="text-xs font-normal text-[#6B7280]">đang mở</span>
                </p>
                <p className="text-[11px] text-[#6B7280] tabular-nums">
                  Đã dùng {entitlementsAndGiftCodes.totalGiftCodeUsed}/
                  {entitlementsAndGiftCodes.totalGiftCodeMaxUses} lượt (
                  {entitlementsAndGiftCodes.giftCodeUtilizationPct ?? 0}%)
                </p>
              </div>
            </div>

            <p className="mt-3 rounded-md border border-[#E5E7EB] bg-[#FAFAFA] px-3 py-2 text-[11px] text-[#6B7280]">
              {entitlementsAndGiftCodes.scopeNote}
            </p>
          </div>

          {/* Staff Sessions & Data Requests Card */}
          <div className="rounded-lg border border-[#E5E7EB] bg-white p-5">
            <div className="flex items-center gap-2">
              <Users className="h-4 w-4 text-[#111827]" aria-hidden="true" />
              <h2 className="text-sm font-semibold text-[#111827]">
                Nhân sự, Phiên đăng nhập &amp; Quyền dữ liệu
              </h2>
            </div>

            <div className="mt-3 grid grid-cols-3 gap-2.5">
              <div className="rounded-lg border border-[#E5E7EB] bg-[#FAFAFA] p-3">
                <p className="text-[11px] font-medium text-[#6B7280]">Nhân sự hoạt động</p>
                <p className="mt-1 text-lg font-semibold text-[#111827] tabular-nums">
                  {staffAndPrivacy.activeStaffCount}
                </p>
              </div>
              <div className="rounded-lg border border-[#E5E7EB] bg-[#FAFAFA] p-3">
                <p className="text-[11px] font-medium text-[#6B7280]">Phiên đang mở</p>
                <p className="mt-1 text-lg font-semibold text-[#111827] tabular-nums">
                  {staffAndPrivacy.activeSessionsCount}
                </p>
              </div>
              <div className="rounded-lg border border-[#E5E7EB] bg-[#FAFAFA] p-3">
                <p className="text-[11px] font-medium text-[#6B7280]">Yêu cầu dữ liệu</p>
                <p className="mt-1 text-lg font-semibold text-[#111827] tabular-nums">
                  {staffAndPrivacy.dataRequestsPending}/{staffAndPrivacy.dataRequestsTotal}
                </p>
              </div>
            </div>

            {staffAndPrivacy.staffByRole.length > 0 && (
              <div className="mt-3 flex flex-wrap gap-1.5">
                {staffAndPrivacy.staffByRole.map((item) => (
                  <span
                    key={item.role}
                    className="inline-flex items-center gap-1.5 rounded-md border border-[#E5E7EB] bg-[#FAFAFA] px-2.5 py-1 text-xs text-[#374151] tabular-nums"
                  >
                    <span>{item.label}</span>
                    <strong className="font-semibold text-[#111827]">{item.count}</strong>
                  </span>
                ))}
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Tier 3 — Data Readiness Snapshot & Unconfigured R2 Infrastructure Monitors */}
      <section
        aria-label="Mức độ sẵn sàng dữ liệu và hạng mục giám sát R2"
        className="grid grid-cols-1 items-start gap-5 lg:grid-cols-12"
      >
        <div className="rounded-lg border border-[#E5E7EB] bg-white p-5 lg:col-span-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-emerald-600" aria-hidden="true" />
              <h2 className="text-xs font-semibold uppercase tracking-wider text-[#6B7280]">
                Mức độ sẵn sàng dữ liệu ({readiness.total} chỉ số)
              </h2>
            </div>
            <span className="whitespace-nowrap rounded bg-[#FAFAFA] px-2 py-0.5 text-[11px] font-medium text-[#6B7280] ring-1 ring-[#E5E7EB]">
              {readiness.snapshotLabel}
            </span>
          </div>

          <div className="mt-4 flex h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
            {readinessSegments.map((seg) => (
              <div
                key={seg.key}
                className={seg.barClass}
                style={{ width: `${seg.pct}%` }}
                title={`${seg.count} chỉ số ${seg.label} (${seg.pct}%)`}
              />
            ))}
          </div>

          <div className="mt-3 grid grid-cols-1 gap-2 text-xs text-[#374151] tabular-nums sm:grid-cols-2">
            {readinessSegments.map((seg) => (
              <span key={seg.key} className="inline-flex items-center gap-2">
                <span className={`h-2 w-2 rounded-full ${seg.dotClass}`} aria-hidden="true" />
                <strong className="font-semibold text-[#111827]">{seg.count}</strong>
                <span>{seg.label}</span>
              </span>
            ))}
          </div>
        </div>

        <div className="overflow-hidden rounded-lg border border-[#E5E7EB] bg-white lg:col-span-6">
          <div className="flex items-center justify-between border-b border-[#E5E7EB] bg-[#FAFAFA] px-4 py-2.5">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-[#6B7280]">
              Chỉ số giám sát hạ tầng R2
            </h2>
            <span className="text-[11px] text-[#6B7280]">Chưa gắn cảnh báo tự động</span>
          </div>
          <div className="divide-y divide-[#E5E7EB]">
            {analytics.unconfiguredMonitors.map((monitor) => (
              <div
                key={monitor.key}
                className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-xs"
              >
                <div className="min-w-[180px]">
                  <p className="font-medium text-[#111827]">{monitor.label}</p>
                  <p className="mt-0.5 text-[11px] text-[#6B7280]">{monitor.detail}</p>
                </div>
                <StatusBadge dot={false} tone="neutral" label={monitor.statusLabel} />
              </div>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}
