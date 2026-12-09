'use client';

import type { DpoWorkspaceData } from '../../lib/server/kpi-service';
import { DistributionBarChart } from '../ui/charts';
import { DashboardActionCenterCard } from './DashboardActionCenterCard';
import { ExecutiveKpiCard } from './ExecutiveKpiCard';

export interface DpoComplianceWorkspaceProps {
  workspace: DpoWorkspaceData;
  onOpenMissingResults: () => void;
}

/**
 * Dedicated Privacy & Compliance Workspace for `dpo` ("Trung tâm giám sát tuân thủ").
 * Focuses strictly on Consent separation, <18 Guardian approvals, opt-out & data requests.
 */
export function DpoComplianceWorkspace({
  workspace,
  onOpenMissingResults,
}: DpoComplianceWorkspaceProps) {
  const complianceTotalActionable =
    workspace.marketingOptOutCount + workspace.dataRequestsPending;
  const maxLeadBase = Math.max(1, workspace.totalLeads);

  return (
    <div className="space-y-5">
      {/* Tier 1 — 4 Compliance KPIs */}
      <section aria-label="Chỉ số giám sát tuân thủ dữ liệu">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <ExecutiveKpiCard
            title="Hồ sơ Lead thực tế"
            value={workspace.totalLeads}
            subLabel={`${workspace.phoneVerifiedCount} đã xác thực SĐT OTP`}
            tooltipText="Tổng số Lead định danh hợp lệ trên nền tảng (tách biệt hoàn toàn dữ liệu thử nghiệm)."
          />

          <ExecutiveKpiCard
            title="Consent tư vấn hợp lệ"
            value={workspace.activeCareerConsentCount}
            subLabel={`Consent học tập: ${workspace.activeEducationConsentCount} (tách bạch)`}
            tooltipText="Chỉ tính các Lead có đồng ý tư vấn nghề nghiệp/tiếp thị còn hiệu lực và chưa thu hồi."
          />

          <ExecutiveKpiCard
            title="Chờ xác minh PH (<18)"
            value={workspace.under18PendingGuardianCount}
            subLabel={`${workspace.guardianVerifiedOrAdultCount} hồ sơ đủ ĐK tuổi hoặc đã có PH`}
            tooltipText="Hồ sơ học viên dưới 18 tuổi đang tạm giữ chờ phụ huynh xác nhận trước khi tư vấn."
          />

          <ExecutiveKpiCard
            title="Opt-out & Yêu cầu dữ liệu"
            value={complianceTotalActionable}
            subLabel={`${workspace.dataRequestsPending}/${workspace.dataRequestsTotal} yêu cầu chờ · ${workspace.anonymizedLearnersCount} đã ẩn danh`}
            tooltipText="Tổng số hồ sơ bật chặn liên hệ tiếp thị (opt-out) và yêu cầu quyền riêng tư đang chờ xử lý."
          />
        </div>
      </section>

      {/* Tier 2 — 6-Metric Consent Matrix (7/12) + DPO Action Center (5/12) */}
      <section
        aria-label="Chi tiết trạng thái Consent và hành động DPO"
        className="grid grid-cols-1 items-start gap-5 lg:grid-cols-12"
      >
        <div className="rounded-lg border border-[#E5E7EB] bg-white p-5 lg:col-span-7">
          <div className="mb-4">
            <h2 className="text-sm font-semibold text-[#111827]">
              Tình trạng 6 chỉ số Consent &amp; Bảo vệ dữ liệu
            </h2>
            <p className="mt-0.5 text-xs text-[#6B7280]">
              Tách biệt hoàn toàn đồng ý học tập với đồng ý tư vấn và điều kiện phụ huynh dưới 18 tuổi.
            </p>
          </div>

          <DistributionBarChart
            ariaLabel="Tình trạng 6 chỉ số Consent và bảo vệ dữ liệu"
            items={[
              {
                key: 'phone_verified',
                label: '1. Xác thực SĐT qua OTP',
                value: workspace.phoneVerifiedCount,
                maxTarget: maxLeadBase,
                color: '#111827',
              },
              {
                key: 'education_consent',
                label: '2. Đồng ý lưu kết quả học tập',
                value: workspace.activeEducationConsentCount,
                maxTarget: maxLeadBase,
                color: '#0284C7',
              },
              {
                key: 'career_consent',
                label: '3. Đồng ý tư vấn lộ trình / tiếp thị',
                value: workspace.activeCareerConsentCount,
                maxTarget: maxLeadBase,
                color: '#0F766E',
              },
              {
                key: 'guardian_or_adult',
                label: '4. Đủ 18+ hoặc đã có xác minh phụ huynh',
                value: workspace.guardianVerifiedOrAdultCount,
                maxTarget: maxLeadBase,
                color: '#111827',
              },
              {
                key: 'eligible_crm',
                label: '5. Đủ toàn bộ điều kiện chuyển tư vấn',
                value: workspace.eligibleForCrmCount,
                maxTarget: maxLeadBase,
                color: '#047857',
              },
              {
                key: 'under18_pending',
                label: '6. Hồ sơ <18 đang tạm giữ chờ phụ huynh',
                value: workspace.under18PendingGuardianCount,
                maxTarget: maxLeadBase,
                color: '#D97706',
              },
            ]}
          />

          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#E5E7EB] bg-[#FAFAFA] px-3.5 py-2.5 text-xs text-[#374151] tabular-nums">
            <span>
              Hồ sơ đang hoạt động: <strong className="text-[#111827]">{workspace.activeLearnersCount}</strong>
            </span>
            <span>
              Đã ẩn danh: <strong className="text-[#111827]">{workspace.anonymizedLearnersCount}</strong>
            </span>
            <span>
              Thu hồi tiếp thị: <strong className="text-[#111827]">{workspace.marketingOptOutCount}</strong>
            </span>
          </div>
        </div>

        <DashboardActionCenterCard
          title="Hạng mục tuân thủ cần kiểm tra"
          subtitle="Ưu tiên xử lý xác minh phụ huynh <18, thu hồi Consent và yêu cầu dữ liệu cá nhân."
          items={workspace.actionItems}
          onOpenMissingResults={onOpenMissingResults}
          className="lg:col-span-5"
        />
      </section>
    </div>
  );
}
