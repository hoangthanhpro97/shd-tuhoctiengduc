'use client';

import { ArrowRight } from 'lucide-react';
import Link from 'next/link';
import type {
  AdvisorWorkspaceData,
  ConversionKpiBlock,
} from '../../lib/server/kpi-service';
import {
  CohortFunnelChart,
  DistributionBarChart,
  DONUT_PALETTE,
  DonutChart,
} from '../ui/charts';
import { DashboardActionCenterCard } from './DashboardActionCenterCard';
import { ExecutiveKpiCard } from './ExecutiveKpiCard';

export interface AdvisorConsultingWorkspaceProps {
  conversion: ConversionKpiBlock;
  workspace: AdvisorWorkspaceData;
  onOpenMissingResults: () => void;
}

const TIER_COLORS: Record<'hot' | 'warm' | 'nurture' | 'unclassified', string> = {
  hot: '#DA2527',
  warm: '#D97706',
  nurture: '#0284C7',
  unclassified: '#64748B',
};

/**
 * Dedicated Consulting Workspace for `advisor` ("Trung tâm tư vấn").
 * Prioritizes Lead Lifecycle, Conversion Funnel, Consent/<18 compliance and Student Goals;
 * hides technical exam-draft/audio backlogs and system infrastructure blocks.
 */
export function AdvisorConsultingWorkspace({
  conversion,
  workspace,
  onOpenMissingResults,
}: AdvisorConsultingWorkspaceProps) {
  const goalSlices = workspace.learningGoals.map((goal, idx) => ({
    key: goal.key,
    label: goal.label,
    value: goal.count,
    subLabel: 'Hồ sơ hoạt động',
    color: DONUT_PALETTE[idx % DONUT_PALETTE.length]!,
  }));

  return (
    <div className="space-y-5">
      {/* Tier 1 — 4 Priority Consulting KPIs */}
      <section aria-label="Chỉ số công việc tư vấn Lead">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <ExecutiveKpiCard
            title="Lead mới phát sinh"
            value={workspace.newLeadsInRange}
            subLabel="Không trộn hồ sơ thử nghiệm Demo"
            comparison={workspace.newLeadsComparison}
            tooltipText="Tổng số Lead định danh mới phát sinh trong khung thời gian và chuẩn thi đang lọc."
          />

          <ExecutiveKpiCard
            title="Hot Lead"
            value={workspace.hotLeadsCount}
            subLabel="Ưu tiên liên hệ trong ngày"
            tooltipText="Số lượng Lead được gắn phân tầng Hot dựa trên tín hiệu lịch hẹn 1-1, mục tiêu gấp hoặc phân tầng chủ động từ tư vấn viên."
          />

          <ExecutiveKpiCard
            title="Lead đủ điều kiện tư vấn"
            value={workspace.eligibleForCrmCount}
            subLabel={`Trên ${conversion.totalLeads} Lead thật (SĐT + Consent + PH)`}
            tooltipText="Lead đã xác thực SĐT, có đồng ý tư vấn/tiếp thị hợp lệ chưa thu hồi và đủ 18+ hoặc đã có xác nhận phụ huynh."
          />

          <ExecutiveKpiCard
            title="Hồ sơ cần bổ sung"
            value={workspace.incompleteProfilesCount}
            subLabel={`${workspace.under18PendingGuardianCount} chờ phụ huynh <18 · ${workspace.activeLearnersCount} hồ sơ hoạt động`}
            tooltipText="Hồ sơ học viên đang hoạt động còn thiếu mục tiêu học, trình độ đích hoặc SĐT xác thực."
          />
        </div>
      </section>

      {/* Tier 2 — Lead Tiers & 5 Lifecycle Groups (6/12) + Unique Cohort Funnel (6/12) */}
      <section
        aria-label="Phân tầng Lead, 5 nhóm vòng đời và phễu chuyển đổi"
        className="grid grid-cols-1 items-start gap-5 lg:grid-cols-12"
      >
        <div className="space-y-5 rounded-lg border border-[#E5E7EB] bg-white p-5 lg:col-span-6">
          <div>
            <div className="mb-3 flex items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold text-[#111827]">
                  Phân tầng ưu tiên Lead
                </h2>
                <p className="mt-0.5 text-xs text-[#6B7280]">
                  Phân nhóm Hot / Warm / Nurture từ hồ sơ Lead thực tế.
                </p>
              </div>
              <Link
                href="/leads"
                className="inline-flex items-center gap-1 whitespace-nowrap text-xs font-semibold text-[#111827] hover:text-[#DA2527]"
              >
                <span>Mở bộ lọc Lead</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </div>

            <DistributionBarChart
              ariaLabel="Phân tầng ưu tiên Lead"
              items={workspace.leadTiers.map((tier) => ({
                key: tier.key,
                label: tier.label,
                value: tier.count,
                maxTarget: Math.max(conversion.totalLeads, 1),
                color: TIER_COLORS[tier.key],
              }))}
            />
          </div>

          <div className="border-t border-[#E5E7EB] pt-4">
            <h3 className="mb-3 text-xs font-semibold uppercase tracking-wider text-[#6B7280]">
              5 nhóm vòng đời khách hàng
            </h3>
            <DistributionBarChart
              ariaLabel="Phân bố 5 nhóm vòng đời khách hàng"
              items={workspace.lifecycleGroups.map((grp) => ({
                key: grp.key,
                label: grp.label,
                value: grp.count,
                maxTarget: Math.max(conversion.totalLeads, 1),
                color: '#111827',
              }))}
            />
          </div>
        </div>

        <div className="rounded-lg border border-[#E5E7EB] bg-white p-5 lg:col-span-6">
          <div className="mb-4 flex flex-wrap items-start justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-[#111827]">
                Phễu chuyển đổi người học
              </h2>
              <p className="mt-0.5 text-xs text-[#6B7280]">
                Theo dõi xuyên suốt từ lượt bắt đầu thi đến Lead đủ điều kiện tư vấn.
              </p>
            </div>
            <Link
              href="/leads"
              className="inline-flex items-center gap-1 whitespace-nowrap text-xs font-semibold text-[#111827] hover:text-[#DA2527]"
            >
              <span>Chi tiết Lead</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>

          <CohortFunnelChart
            ariaLabel="Phễu chuyển đổi người học duy nhất"
            steps={conversion.funnel.slice(0, 4)}
          />

          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#E5E7EB] bg-[#FAFAFA] px-3.5 py-2.5 text-xs">
            <div className="flex flex-wrap items-center gap-3 text-[#374151] tabular-nums">
              <span>
                SĐT OTP: <strong className="text-[#111827]">{conversion.phoneVerifiedCount}</strong>
              </span>
              <span aria-hidden="true">·</span>
              <span>
                Đồng ý tư vấn: <strong className="text-[#111827]">{conversion.careerMarketingConsentCount}</strong>
              </span>
              <span aria-hidden="true">·</span>
              <span>
                Chờ PH &lt;18: <strong className="text-[#111827]">{conversion.under18PendingGuardianLeads}</strong>
              </span>
            </div>
            <span className="whitespace-nowrap font-medium text-[#6B7280]">
              One Center CRM: {conversion.crmStatusLabel} (N/A)
            </span>
          </div>
        </div>
      </section>

      {/* Tier 3 — Learning Goals Donut (6/12) + Advisor Action Center (6/12) */}
      <section
        aria-label="Mục tiêu học tập và danh sách tư vấn ưu tiên"
        className="grid grid-cols-1 items-start gap-5 lg:grid-cols-12"
      >
        <div className="rounded-lg border border-[#E5E7EB] bg-white p-5 lg:col-span-6">
          <div className="mb-4 flex flex-wrap items-start justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-[#111827]">
                Phân bố mục tiêu học tập
              </h2>
              <p className="mt-0.5 text-xs text-[#6B7280]">
                Tổng hợp từ {workspace.activeLearnersCount} hồ sơ đang hoạt động ({workspace.anonymizedLearnersCount} hồ sơ đã ẩn danh).
              </p>
            </div>
            <Link
              href="/students"
              className="inline-flex items-center gap-1 whitespace-nowrap text-xs font-semibold text-[#111827] hover:text-[#DA2527]"
            >
              <span>Danh bạ học viên</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>

          <DonutChart
            slices={goalSlices}
            centerValue={workspace.activeLearnersCount.toLocaleString('vi-VN')}
            centerLabel="Hồ sơ"
            ariaLabel="Phân bố mục tiêu học tập"
            emptyTitle="Chưa có dữ liệu mục tiêu học tập"
          />
        </div>

        <DashboardActionCenterCard
          title="Hàng đợi tư vấn cần xử lý"
          subtitle="Tập trung vào Lead đủ điều kiện liên hệ, xác minh phụ huynh <18 và hồ sơ thiếu mục tiêu."
          items={workspace.actionItems}
          onOpenMissingResults={onOpenMissingResults}
          className="lg:col-span-6"
        />
      </section>
    </div>
  );
}
