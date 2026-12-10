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
import { ContentIntelligenceTab } from './ContentIntelligenceTab';
import { GrowthAnalyticsTab } from './GrowthAnalyticsTab';
import { LearnerAnalyticsTab } from './LearnerAnalyticsTab';
import { SystemOperationsTab } from './SystemOperationsTab';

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

const ENGAGEMENT_PREVIEW_CONFIG = {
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
} as const;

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

  if (tab === 'content') {
    return (
      <ContentIntelligenceTab
        analytics={data.contentAnalytics}
        isReadOnlyAuditor={isReadOnlyAuditor}
      />
    );
  }

  if (tab === 'growth') {
    return (
      <GrowthAnalyticsTab
        analytics={data.growthAnalytics}
        range={range}
        isTeacher={isTeacher}
        isReadOnlyAuditor={isReadOnlyAuditor}
      />
    );
  }

  if (tab === 'operations') {
    return (
      <SystemOperationsTab
        analytics={data.operationsAnalytics}
        range={range}
        isReadOnlyAuditor={isReadOnlyAuditor}
      />
    );
  }

  const config = ENGAGEMENT_PREVIEW_CONFIG;
  return (
    <section className="rounded-lg border border-[#E5E7EB] bg-white p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="max-w-2xl space-y-1.5">
          <StatusBadge dot tone="info" label={config.phaseBadge} />
          <h2 className="pt-1 text-base font-semibold text-[#111827]">{config.title}</h2>
          <p className="text-xs leading-relaxed text-[#6B7280]">{config.description}</p>
        </div>

        {!isReadOnlyAuditor && config.ctaHref && config.ctaLabel && (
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
