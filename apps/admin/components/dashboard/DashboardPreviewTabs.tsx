'use client';

import { ArrowRight } from 'lucide-react';
import Link from 'next/link';
import type {
  DashboardAcademicScopeFilter,
  DashboardAcademicSkillFilter,
  DashboardDateRange,
  DashboardTabKey,
} from '../../lib/dashboard-analytics';
import type { DashboardKpiData } from '../../lib/server/kpi-service';
import { StatusBadge } from '../ui';
import { AcademicAnalyticsTab } from './AcademicAnalyticsTab';
import { LearnerAnalyticsTab } from './LearnerAnalyticsTab';

export interface DashboardTabPanelProps {
  tab: Exclude<DashboardTabKey, 'overview'>;
  data: DashboardKpiData;
  range: DashboardDateRange;
  skill: DashboardAcademicSkillFilter;
  examScope: DashboardAcademicScopeFilter;
  isTeacher: boolean;
  isReadOnlyAuditor?: boolean;
  canViewAcademicTab?: boolean;
  onAcademicFilterChange: (
    nextSkill: DashboardAcademicSkillFilter,
    nextExamScope: DashboardAcademicScopeFilter,
  ) => void;
  onOpenMissingResults: () => void;
}

const PHASE_PREVIEW_CONFIG: Record<
  Exclude<DashboardTabKey, 'overview' | 'learners' | 'academic'>,
  {
    title: string;
    phaseBadge: string;
    description: string;
    metricsSummary: readonly string[];
    ctaHref?: string;
    ctaLabel?: string;
  }
> = {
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
  range,
  skill,
  examScope,
  isTeacher,
  isReadOnlyAuditor = false,
  canViewAcademicTab = true,
  onAcademicFilterChange,
  onOpenMissingResults,
}: DashboardTabPanelProps) {
  if (tab === 'learners') {
    return (
      <LearnerAnalyticsTab
        analytics={data.learnerAnalytics}
        range={range}
        isTeacher={isTeacher}
        isReadOnlyAuditor={isReadOnlyAuditor}
      />
    );
  }

  if (tab === 'academic') {
    return (
      <AcademicAnalyticsTab
        data={data}
        range={range}
        skill={skill}
        examScope={examScope}
        onFilterChange={onAcademicFilterChange}
        onOpenMissingResults={onOpenMissingResults}
        isReadOnlyAuditor={isReadOnlyAuditor}
        canViewAcademicTab={canViewAcademicTab}
      />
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
