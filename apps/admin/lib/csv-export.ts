import { normalizeAdminRole, type AnyAdminRole } from './roles';
import type { DashboardKpiData } from './server/kpi-service';

export const UTF8_BOM = '\uFEFF';

const PII_FORBIDDEN_KEY_PATTERN = /lead|consent|phone|sdt|email|guardian|crm|ph_18/i;

export interface CsvColumn<TRow> {
  key: string;
  header: string;
  piiSensitive?: boolean;
  value: (row: TRow) => string | number | null | undefined;
}

/**
 * Escapes one CSV cell per RFC 4180 and neutralizes spreadsheet formula injection (`=`, `+`, `-`, `@`).
 */
export function escapeCsvCell(raw: string | number | null | undefined): string {
  if (raw === null || raw === undefined) return '';
  let str = String(raw);
  if (/^[=+\t\r@]/.test(str) || (/^-/.test(str) && !/^-\d+(\.\d+)?$/.test(str))) {
    str = `'${str}`;
  }
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/**
 * Serializes tabular rows into UTF-8 BOM CSV with automatic Zero-PII column stripping for `teacher`.
 */
export function serializeRowsToCsv<TRow>(input: {
  columns: ReadonlyArray<CsvColumn<TRow>>;
  rows: readonly TRow[];
  actorRole: AnyAdminRole;
}): string {
  const canonicalRole = normalizeAdminRole(input.actorRole);
  const isTeacher = canonicalRole === 'teacher';

  const safeColumns = isTeacher
    ? input.columns.filter((col) => !col.piiSensitive && !PII_FORBIDDEN_KEY_PATTERN.test(col.key))
    : input.columns;

  const headerLine = safeColumns.map((c) => escapeCsvCell(c.header)).join(',');
  const dataLines = input.rows.map((row) =>
    safeColumns.map((col) => escapeCsvCell(col.value(row))).join(','),
  );

  return `${UTF8_BOM}${[headerLine, ...dataLines].join('\r\n')}`;
}

export interface ExecutiveCsvMetricRow {
  section: string;
  metricKey: string;
  label: string;
  value: string | number;
  detail: string;
}

/**
 * Builds the global Executive Growth Console CSV export in UTF-8 BOM.
 * Enforces Zero-PII when `actorRole === 'teacher'` (omits Lead/Consent/Guardian/Funnel rows).
 */
export function buildExecutiveConsoleCsv(data: DashboardKpiData, actorRole: AnyAdminRole): string {
  const canonicalRole = normalizeAdminRole(actorRole);
  const isTeacher = canonicalRole === 'teacher';
  const rows: ExecutiveCsvMetricRow[] = [];

  for (const bm of data.executive.proposalBenchmarks) {
    if (isTeacher && bm.key === 'eligible_leads') continue;
    rows.push({
      section: 'Mục tiêu Proposal V4.1 (60 ngày)',
      metricKey: bm.key,
      label: bm.label,
      value: bm.current !== null ? `${bm.current}/${bm.target}` : `N/A/${bm.target}`,
      detail: bm.statusLabel,
    });
  }

  rows.push({
    section: 'KPI Kinh doanh',
    metricKey: 'learning_active_users',
    label: 'Người học hoạt động (Learning Active)',
    value: data.executive.learningActiveUsers ?? 'N/A',
    detail:
      data.executive.learningActiveUsers !== null
        ? `Mới: ${data.executive.newLearningUsers ?? 0} | Quay lại: ${data.executive.returningLearningUsers ?? 0}`
        : 'Chưa có dữ liệu Learning Event',
  });

  rows.push({
    section: 'KPI Kinh doanh',
    metricKey: 'published_exams',
    label: 'Đề đã xuất bản',
    value: data.executive.publishedExamsCount,
    detail: `Mục tiêu: ${data.executive.publishedExamsCount}/${data.executive.contentHealth.targetExamsProposal}`,
  });

  if (!isTeacher) {
    rows.push({
      section: 'KPI Kinh doanh',
      metricKey: 'unique_visitors',
      label: 'Khách truy cập duy nhất',
      value: data.executive.uniqueVisitors ?? 'N/A',
      detail: `${data.learnerAnalytics?.multiDayVisitorsInPeriod ?? 0} quay lại nhiều ngày`,
    });

    if (data.conversion) {
      rows.push(
        {
          section: 'KPI Kinh doanh',
          metricKey: 'identified_leads',
          label: 'Lead định danh',
          value: data.conversion.totalLeads,
          detail: `Học -> Lead: ${data.executive.learnToLeadRatePct ?? 'N/A'}% | SĐT OTP: ${data.conversion.phoneVerifiedCount}`,
        },
        {
          section: 'KPI Kinh doanh',
          metricKey: 'eligible_and_hot_leads',
          label: 'Lead đủ ĐK & Hot Lead',
          value: data.conversion.eligibleForCrmCount,
          detail: `Hot: ${data.conversion.hotProgramLeads} | Chờ xử lý: ${data.executive.eligiblePendingCount} | Chờ PH <18: ${data.conversion.under18PendingGuardianLeads}`,
        },
        {
          section: 'KPI Kinh doanh',
          metricKey: 'net_consent_asset',
          label: 'Tài sản Consent ròng',
          value: data.executive.netConsentAsset,
          detail: `Cấp mới: ${data.executive.consentGrantedInRange} | Thu hồi: ${data.executive.consentRevokedInRange}`,
        },
        {
          section: 'KPI Kinh doanh',
          metricKey: 'cost_pipeline_efficiency',
          label: 'Hiệu quả Chi phí & Pipeline (Ước tính nội bộ)',
          value: data.executive.cplAndPipeline?.fullyLoadedCplVnd ?? 'N/A',
          detail: data.executive.cplAndPipeline
            ? `Media CPL: ${data.executive.cplAndPipeline.mediaCplVnd ?? 'N/A'} | Blended CPL: ${data.executive.cplAndPipeline.blendedCplVnd ?? 'N/A'} | Pipeline ước tính nội bộ: ${data.executive.cplAndPipeline.estimatedPipelineVnd ?? 'N/A'}`
            : 'Chưa có sổ chi phí trong kỳ lọc',
        },
      );

      for (const stage of data.conversion.funnel.slice(0, 4)) {
        rows.push({
          section: 'Phễu Cohort duy nhất',
          metricKey: `funnel_${stage.key}`,
          label: stage.label,
          value: stage.count ?? 'N/A',
          detail: stage.displayValue,
        });
      }
    }
  }

  for (const item of data.executive.topEngagingContent) {
    rows.push({
      section: 'Top Nội dung / Đề thi',
      metricKey: `content_${item.slug}`,
      label: item.title,
      value: item.interactionsCount,
      detail: isTeacher
        ? `${item.categoryLabel} | Tương tác: ${item.interactionsCount}`
        : `${item.categoryLabel} | Tương tác: ${item.interactionsCount} | Lead: ${item.leadsCount ?? 0}`,
    });
  }

  return serializeRowsToCsv({
    actorRole,
    rows,
    columns: [
      { key: 'section', header: 'Nhóm chỉ số', value: (r) => r.section },
      { key: 'metricKey', header: 'Mã chỉ số', value: (r) => r.metricKey },
      { key: 'label', header: 'Tên chỉ số', value: (r) => r.label },
      { key: 'value', header: 'Giá trị', value: (r) => r.value },
      { key: 'detail', header: 'Phân rã / Trạng thái', value: (r) => r.detail },
    ],
  });
}

export interface TrendCsvPointInput {
  dateKey: string;
  fullLabel: string;
  value: number;
  previousValue?: number | null;
}

/**
 * Serializes chart daily trend points into UTF-8 BOM CSV cleanly for Business / Teacher review.
 */
export function buildTrendSeriesCsv(input: {
  metricTitle: string;
  points: readonly TrendCsvPointInput[];
  actorRole: AnyAdminRole;
}): string {
  return serializeRowsToCsv({
    actorRole: input.actorRole,
    rows: input.points,
    columns: [
      { key: 'dateKey', header: 'Ngày (GMT+7)', value: (p) => p.fullLabel || p.dateKey },
      { key: 'metricTitle', header: 'Chỉ số', value: () => input.metricTitle },
      { key: 'currentValue', header: 'Kỳ hiện tại', value: (p) => p.value },
      {
        key: 'previousValue',
        header: 'Kỳ trước',
        value: (p) => (p.previousValue !== null && p.previousValue !== undefined ? p.previousValue : 'N/A'),
      },
    ],
  });
}

/**
 * Triggers client-side browser download for generated UTF-8 BOM CSV content.
 */
export function triggerCsvDownload(filename: string, csvContent: string): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}
