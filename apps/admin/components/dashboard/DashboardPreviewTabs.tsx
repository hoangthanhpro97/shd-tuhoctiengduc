'use client';

import type {
  DashboardAcademicScopeFilter,
  DashboardAcademicSkillFilter,
  DashboardDateRange,
  DashboardTabKey,
} from '../../lib/dashboard-analytics';
import type { DashboardKpiData } from '../../lib/server/kpi-service';
import { AcademicAnalyticsTab } from './AcademicAnalyticsTab';
import { ContentIntelligenceTab } from './ContentIntelligenceTab';
import { GrowthAnalyticsTab } from './GrowthAnalyticsTab';
import { LearnerAnalyticsTab } from './LearnerAnalyticsTab';
import { LearningEngagementTab } from './LearningEngagementTab';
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

  if (tab === 'engagement') {
    return (
      <LearningEngagementTab
        analytics={data.engagementAnalytics}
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

  return (
    <SystemOperationsTab
      analytics={data.operationsAnalytics}
      range={range}
      isReadOnlyAuditor={isReadOnlyAuditor}
    />
  );
}
