import { hasPermission } from './permissions';
import { normalizeAdminRole, type AnyAdminRole } from './roles';

export type DashboardDateRange = '7d' | '30d' | '90d' | 'all';
export type DashboardExamStandard = string;
export type DashboardAcademicSkillFilter = 'all' | 'hoeren' | 'lesen' | 'schreiben' | 'sprechen';
export type DashboardAcademicScopeFilter = 'all' | 'full_test' | 'skill_only';
export type DashboardDataOriginFilter = 'production' | 'demo' | 'test' | 'legacy_unclassified';
export type DashboardTabKey =
  | 'overview'
  | 'learners'
  | 'engagement'
  | 'academic'
  | 'content'
  | 'growth'
  | 'operations';

export function resolveEffectiveDataOrigin(
  requested: string | null | undefined,
  runtimeStage: 'development' | 'test' | 'demo' | 'production',
): DashboardDataOriginFilter {
  // Production MUST NEVER mix demo, test, or legacy_unclassified events.
  if (runtimeStage === 'production') {
    return 'production';
  }
  const normalized = requested?.trim().toLowerCase();
  if (
    normalized === 'production' ||
    normalized === 'demo' ||
    normalized === 'test' ||
    normalized === 'legacy_unclassified'
  ) {
    return normalized;
  }
  return runtimeStage === 'demo' ? 'demo' : 'test';
}

export function normalizeAcademicSkillFilter(
  raw?: string | null,
): DashboardAcademicSkillFilter {
  const val = raw?.trim().toLowerCase() ?? 'all';
  if (val === 'hoeren' || val === 'hören') return 'hoeren';
  if (val === 'lesen' || val === 'schreiben' || val === 'sprechen') return val;
  return 'all';
}

export function normalizeAcademicScopeFilter(
  raw?: string | null,
): DashboardAcademicScopeFilter {
  const val = raw?.trim().toLowerCase() ?? 'all';
  if (val === 'full_test' || val === 'skill_only') return val;
  return 'all';
}

export interface DashboardTabDefinition {
  key: DashboardTabKey;
  label: string;
  phaseNote: string;
}

export const ALL_DASHBOARD_TABS: readonly DashboardTabDefinition[] = [
  { key: 'overview', label: '01. Tổng quan', phaseNote: 'Executive Growth Console' },
  { key: 'growth', label: '02. Tăng trưởng', phaseNote: 'Phễu · Consent · Vòng đời' },
  { key: 'learners', label: '03. Học viên', phaseNote: 'Visitor · Active Users · Cohort' },
  { key: 'engagement', label: '04. Hành vi học', phaseNote: 'Event Tracking · Phiên học' },
  { key: 'academic', label: '05. Học thuật', phaseNote: 'Điểm số · Top câu sai · Đối soát' },
  { key: 'content', label: '06. Học liệu', phaseNote: 'Đề thi · Bài học · R2 Audio' },
  { key: 'operations', label: '07. Vận hành', phaseNote: 'Hệ thống · Data Readiness · Audit' },
];

export const DATA_READINESS_BREAKDOWN = {
  total: 65,
  snapshotLabel: 'Snapshot sau Phase 3 · LI-QA-01',
  available: 40, // Đã triển khai & có dữ liệu thực
  partial: 8, // Dữ liệu một phần (117 R2 thiếu byte size, thiếu timer Teil / time-on-question)
  needTracking: 12, // Đã triển khai tracking (Phase 3 + LI-QA-01), chờ chu kỳ quan sát / Neon 0046
  blocked: 5, // Ngoài phạm vi R1 · chờ tích hợp R2 (CRM thật, GA4/UTM, CAC/ROI)
} as const;

export interface PeriodComparisonDelta {
  current: number | null;
  previous: number | null;
  status: 'up' | 'down' | 'flat' | 'new_baseline' | 'not_applicable';
  deltaValue: number | null;
  deltaPct: number | null;
  displayLabel: string;
}

export function normalizeDashboardTab(rawTab?: string | null): DashboardTabKey {
  const normalized = rawTab?.trim().toLowerCase() ?? 'overview';
  const match = ALL_DASHBOARD_TABS.find((t) => t.key === normalized);
  return match ? match.key : 'overview';
}

export function getVisibleDashboardTabs(role: AnyAdminRole): readonly DashboardTabDefinition[] {
  const canonical = normalizeAdminRole(role);
  const canViewLeads = hasPermission(role, 'leads:read');

  if (canonical === 'teacher' || !canViewLeads) {
    // Teacher MUST NOT see Growth/Lead tab or Lead/PII metrics
    return ALL_DASHBOARD_TABS.filter(
      (t) => t.key !== 'growth' && t.key !== 'learners' && t.key !== 'operations',
    );
  }
  if (canonical === 'advisor' || canonical === 'dpo') {
    return ALL_DASHBOARD_TABS.filter(
      (t) => t.key === 'overview' || t.key === 'growth' || t.key === 'learners',
    );
  }
  return ALL_DASHBOARD_TABS;
}

export function resolveVisibleDashboardTab(
  requestedTab: string | null | undefined,
  role: AnyAdminRole,
): DashboardTabKey {
  const candidate = normalizeDashboardTab(requestedTab);
  const allowed = getVisibleDashboardTabs(role);
  return allowed.some((t) => t.key === candidate) ? candidate : 'overview';
}

/**
 * Pure deterministic period-over-period delta calculator.
 * - `range === 'all'` returns `not_applicable` (no period comparison).
 * - `previous === 0 && current > 0` returns `new_baseline` ("Kỳ nền mới"), never dividing by 0.
 */
export function computePeriodComparison(input: {
  current: number | null;
  previous: number | null;
  range: DashboardDateRange;
  unit?: 'count' | 'pct';
}): PeriodComparisonDelta {
  const { current, previous, range, unit = 'count' } = input;

  if (range === 'all') {
    return {
      current,
      previous: null,
      status: 'not_applicable',
      deltaValue: null,
      deltaPct: null,
      displayLabel: 'Toàn thời gian',
    };
  }

  if (current === null || previous === null) {
    return {
      current,
      previous,
      status: 'not_applicable',
      deltaValue: null,
      deltaPct: null,
      displayLabel: 'N/A',
    };
  }

  if (previous === 0) {
    if (current > 0) {
      return {
        current,
        previous: 0,
        status: 'new_baseline',
        deltaValue: current,
        deltaPct: null,
        displayLabel: 'Kỳ nền mới',
      };
    }
    return {
      current: 0,
      previous: 0,
      status: 'flat',
      deltaValue: 0,
      deltaPct: 0,
      displayLabel: 'Không đổi (0)',
    };
  }

  if (unit === 'pct') {
    const deltaPp = Math.round((current - previous) * 10) / 10;
    const sign = deltaPp > 0 ? '+' : '';
    return {
      current,
      previous,
      status: deltaPp > 0 ? 'up' : deltaPp < 0 ? 'down' : 'flat',
      deltaValue: deltaPp,
      deltaPct: null,
      displayLabel:
        deltaPp === 0 ? 'Không đổi vs kỳ trước' : `${sign}${deltaPp} điểm % vs kỳ trước`,
    };
  }

  const delta = current - previous;
  const pct = Math.round((delta / previous) * 1000) / 10;
  const deltaSign = delta > 0 ? '+' : '';
  const pctSign = pct > 0 ? '+' : '';

  return {
    current,
    previous,
    status: delta > 0 ? 'up' : delta < 0 ? 'down' : 'flat',
    deltaValue: delta,
    deltaPct: pct,
    displayLabel:
      delta === 0
        ? 'Không đổi vs kỳ trước'
        : `${deltaSign}${delta} (${pctSign}${pct}%) vs kỳ trước`,
  };
}

export interface RawDailySeriesRow {
  day_vn: string;
  attempts: number;
  unique_starters: number;
}

export interface LearningTrendPoint {
  dateKey: string;
  label: string;
  fullLabel: string;
  attempts: number;
  uniqueStarters: number;
  previousAttempts: number | null;
  previousUniqueStarters: number | null;
}

export interface RawLearnerDailyRow {
  day_vn: string;
  visitors: number;
  new_learners: number;
}

export interface LearnerTrendPoint {
  dateKey: string;
  label: string;
  fullLabel: string;
  visitors: number;
  newLearners: number;
  previousVisitors: number | null;
  previousNewLearners: number | null;
}

export interface RawAcademicDailyRow {
  day_vn: string;
  avg_score_pct: string | number | null;
  pass_rate_pct: string | number | null;
  graded_count: number;
}

export interface AcademicScoreTrendPoint {
  dateKey: string;
  label: string;
  fullLabel: string;
  avgScorePct: number | null;
  passRatePct: number | null;
  gradedCount: number;
}

export interface RawGrowthDailyRow {
  day_vn: string;
  new_leads: number;
  eligible_leads: number;
}

export interface GrowthTrendPoint {
  dateKey: string;
  label: string;
  fullLabel: string;
  newLeads: number;
  eligibleLeads: number;
  previousNewLeads: number | null;
  previousEligibleLeads: number | null;
}

export interface RawAuditDailyRow {
  day_vn: string;
  admin_events: number;
  pii_and_limit_events: number;
}

export interface AuditDailyTrendPoint {
  dateKey: string;
  label: string;
  fullLabel: string;
  adminEvents: number;
  piiAndLimitEvents: number;
  previousAdminEvents: number | null;
  previousPiiAndLimitEvents: number | null;
}

export interface RawEngagementDailyRow {
  day_vn: string;
  sessions: number;
  active_minutes: number;
}

export interface EngagementTrendPoint {
  dateKey: string;
  label: string;
  fullLabel: string;
  sessions: number;
  activeMinutes: number;
  previousSessions: number | null;
  previousActiveMinutes: number | null;
}

export interface RawExecutiveActivityDailyRow {
  day_vn: string;
  learning_active_users: number;
  consent_net: number;
}

export interface ExecutiveActivityTrendPoint {
  dateKey: string;
  label: string;
  fullLabel: string;
  learningActiveUsers: number;
  consentNet: number;
  previousLearningActiveUsers: number | null;
  previousConsentNet: number | null;
}

export interface CohortRetentionBucket {
  dayOffset: 1 | 7 | 30;
  key: 'd1' | 'd7' | 'd30';
  label: string;
  eligibleCohortSize: number;
  retainedCount: number;
  ratePct: number | null;
  status: 'ready' | 'insufficient_observation';
  displayLabel: string;
}

export interface CohortRetentionSummary {
  scope?: 'visitor' | 'identified_learner';
  scopeLabel?: string;
  observationEndDayVn?: string;
  excludedTodayVn?: string;
  d1: CohortRetentionBucket;
  d7: CohortRetentionBucket;
  d30: CohortRetentionBucket;
}

const VN_OFFSET_MS = 7 * 60 * 60 * 1000;

export function formatVnDateKey(utcDate: Date): string {
  const vnShifted = new Date(utcDate.getTime() + VN_OFFSET_MS);
  const y = vnShifted.getUTCFullYear();
  const m = String(vnShifted.getUTCMonth() + 1).padStart(2, '0');
  const d = String(vnShifted.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function addDaysToVnDateKey(dateKey: string, deltaDays: number): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  const dt = new Date(Date.UTC(y ?? 2026, (m ?? 1) - 1, d ?? 1) + deltaDays * 24 * 60 * 60 * 1000);
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

function formatDayLabels(dateKey: string): { short: string; full: string } {
  const [y, m, d] = dateKey.split('-');
  return {
    short: `${d}/${m}`,
    full: `${d}/${m}/${y}`,
  };
}

interface DualMetricTrendPoint {
  dateKey: string;
  label: string;
  fullLabel: string;
  primary: number;
  secondary: number;
  previousPrimary: number | null;
  previousSecondary: number | null;
}

function buildPairedDailySeries<TRow extends { day_vn: string }>(input: {
  range: DashboardDateRange;
  currentRows: readonly TRow[];
  previousRows?: readonly TRow[];
  getPrimary: (row: TRow | undefined) => number;
  getSecondary: (row: TRow | undefined) => number;
  now?: Date;
}): DualMetricTrendPoint[] {
  const { range, currentRows, previousRows = [], getPrimary, getSecondary, now = new Date() } = input;
  const currentMap = new Map(currentRows.map((r) => [r.day_vn, r]));
  const prevMap = new Map(previousRows.map((r) => [r.day_vn, r]));

  if (range === 'all') {
    if (currentRows.length === 0) return [];
    const sortedKeys = [...currentMap.keys()].sort();
    const minKey = sortedKeys[0]!;
    const maxKey = sortedKeys[sortedKeys.length - 1]!;
    if (minKey === maxKey) {
      const row = currentMap.get(minKey);
      const labels = formatDayLabels(minKey);
      return [
        {
          dateKey: minKey,
          label: labels.short,
          fullLabel: labels.full,
          primary: getPrimary(row),
          secondary: getSecondary(row),
          previousPrimary: null,
          previousSecondary: null,
        },
      ];
    }

    const points: DualMetricTrendPoint[] = [];
    let cursor = minKey;
    let guard = 0;
    while (cursor <= maxKey && guard < 180) {
      const row = currentMap.get(cursor);
      const labels = formatDayLabels(cursor);
      points.push({
        dateKey: cursor,
        label: labels.short,
        fullLabel: labels.full,
        primary: getPrimary(row),
        secondary: getSecondary(row),
        previousPrimary: null,
        previousSecondary: null,
      });
      cursor = addDaysToVnDateKey(cursor, 1);
      guard += 1;
    }
    return points;
  }

  const windowDays = range === '7d' ? 7 : range === '30d' ? 30 : 90;
  const todayKey = formatVnDateKey(now);
  const startKey = addDaysToVnDateKey(todayKey, -(windowDays - 1));
  const hasPreviousSignal = previousRows.some((r) => getPrimary(r) > 0 || getSecondary(r) > 0);

  const points: DualMetricTrendPoint[] = [];
  for (let i = 0; i < windowDays; i += 1) {
    const dateKey = addDaysToVnDateKey(startKey, i);
    const prevKey = addDaysToVnDateKey(startKey, i - windowDays);
    const row = currentMap.get(dateKey);
    const prevRow = prevMap.get(prevKey);
    const labels = formatDayLabels(dateKey);
    points.push({
      dateKey,
      label: labels.short,
      fullLabel: labels.full,
      primary: getPrimary(row),
      secondary: getSecondary(row),
      previousPrimary: hasPreviousSignal ? getPrimary(prevRow) : null,
      previousSecondary: hasPreviousSignal ? getSecondary(prevRow) : null,
    });
  }
  return points;
}

/**
 * Builds deterministic daily trend points in `Asia/Ho_Chi_Minh`.
 * - For bounded windows (`7d`/`30d`/`90d`), fills the full window and attaches equal-length previous period counts only if previous period actually had data.
 * - For `all`, spans real min..max observed calendar days (never inserts artificial future/empty padding before first record).
 */
export function buildDailyTrendSeries(input: {
  range: DashboardDateRange;
  currentRows: readonly RawDailySeriesRow[];
  previousRows?: readonly RawDailySeriesRow[];
  now?: Date;
}): LearningTrendPoint[] {
  return buildPairedDailySeries({
    ...input,
    getPrimary: (r) => r?.attempts ?? 0,
    getSecondary: (r) => r?.unique_starters ?? 0,
  }).map((p) => ({
    dateKey: p.dateKey,
    label: p.label,
    fullLabel: p.fullLabel,
    attempts: p.primary,
    uniqueStarters: p.secondary,
    previousAttempts: p.previousPrimary,
    previousUniqueStarters: p.previousSecondary,
  }));
}

/**
 * Builds daily visitor & new-learner trend points in `Asia/Ho_Chi_Minh`.
 */
export function buildLearnerDailyTrendSeries(input: {
  range: DashboardDateRange;
  currentRows: readonly RawLearnerDailyRow[];
  previousRows?: readonly RawLearnerDailyRow[];
  now?: Date;
}): LearnerTrendPoint[] {
  return buildPairedDailySeries({
    ...input,
    getPrimary: (r) => r?.visitors ?? 0,
    getSecondary: (r) => r?.new_learners ?? 0,
  }).map((p) => ({
    dateKey: p.dateKey,
    label: p.label,
    fullLabel: p.fullLabel,
    visitors: p.primary,
    newLearners: p.secondary,
    previousVisitors: p.previousPrimary,
    previousNewLearners: p.previousSecondary,
  }));
}

/**
 * Builds daily new leads & eligible-for-CRM trend points in `Asia/Ho_Chi_Minh`.
 */
export function buildGrowthDailyTrendSeries(input: {
  range: DashboardDateRange;
  currentRows: readonly RawGrowthDailyRow[];
  previousRows?: readonly RawGrowthDailyRow[];
  now?: Date;
}): GrowthTrendPoint[] {
  return buildPairedDailySeries({
    ...input,
    getPrimary: (r) => r?.new_leads ?? 0,
    getSecondary: (r) => r?.eligible_leads ?? 0,
  }).map((p) => ({
    dateKey: p.dateKey,
    label: p.label,
    fullLabel: p.fullLabel,
    newLeads: p.primary,
    eligibleLeads: p.secondary,
    previousNewLeads: p.previousPrimary,
    previousEligibleLeads: p.previousSecondary,
  }));
}

/**
 * Builds daily admin audit & PII/rate-limit activity trend points in `Asia/Ho_Chi_Minh`.
 */
export function buildAuditDailyTrendSeries(input: {
  range: DashboardDateRange;
  currentRows: readonly RawAuditDailyRow[];
  previousRows?: readonly RawAuditDailyRow[];
  now?: Date;
}): AuditDailyTrendPoint[] {
  return buildPairedDailySeries({
    ...input,
    getPrimary: (r) => r?.admin_events ?? 0,
    getSecondary: (r) => r?.pii_and_limit_events ?? 0,
  }).map((p) => ({
    dateKey: p.dateKey,
    label: p.label,
    fullLabel: p.fullLabel,
    adminEvents: p.primary,
    piiAndLimitEvents: p.secondary,
    previousAdminEvents: p.previousPrimary,
    previousPiiAndLimitEvents: p.previousSecondary,
  }));
}

/**
 * Builds daily learning sessions & active duration (minutes) trend points in `Asia/Ho_Chi_Minh`.
 */
export function buildEngagementDailySeries(input: {
  range: DashboardDateRange;
  currentRows: readonly RawEngagementDailyRow[];
  previousRows?: readonly RawEngagementDailyRow[];
  now?: Date;
}): EngagementTrendPoint[] {
  return buildPairedDailySeries({
    ...input,
    getPrimary: (r) => r?.sessions ?? 0,
    getSecondary: (r) => r?.active_minutes ?? 0,
  }).map((p) => ({
    dateKey: p.dateKey,
    label: p.label,
    fullLabel: p.fullLabel,
    sessions: p.primary,
    activeMinutes: p.secondary,
    previousSessions: p.previousPrimary,
    previousActiveMinutes: p.previousSecondary,
  }));
}

/**
 * Builds daily Learning Active Users and Net Consent series in `Asia/Ho_Chi_Minh`.
 */
export function buildExecutiveActivityDailySeries(input: {
  range: DashboardDateRange;
  currentRows: readonly RawExecutiveActivityDailyRow[];
  previousRows?: readonly RawExecutiveActivityDailyRow[];
  now?: Date;
}): ExecutiveActivityTrendPoint[] {
  return buildPairedDailySeries({
    ...input,
    getPrimary: (r) => r?.learning_active_users ?? 0,
    getSecondary: (r) => r?.consent_net ?? 0,
  }).map((p) => ({
    dateKey: p.dateKey,
    label: p.label,
    fullLabel: p.fullLabel,
    learningActiveUsers: p.primary,
    consentNet: p.secondary,
    previousLearningActiveUsers: p.previousPrimary,
    previousConsentNet: p.previousSecondary,
  }));
}

/**
 * Computes honest D1 / D7 / D30 Cohort Retention using `Asia/Ho_Chi_Minh` calendar days:
 * - Excludes the unfinished current calendar day (`todayKey` GMT+7) from completed observation cycles:
 *   an actor's target day `firstDayVn + dayOffset` must be `<= yesterdayKey (todayKey - 1)`.
 * - When `eligibleCohortSize === 0`, returns `status = 'insufficient_observation'` (`Chưa đủ chu kỳ quan sát`), never `0%`.
 */
export function computeCohortRetentionMetrics(
  actors: ReadonlyArray<{
    visitor_id?: string;
    actor_id?: string;
    active_days_vn: readonly string[];
  }>,
  now = new Date(),
  options?: {
    scope?: 'visitor' | 'identified_learner';
    scopeLabel?: string;
  },
): CohortRetentionSummary {
  const todayKey = formatVnDateKey(now);
  const lastCompletedDayKey = addDaysToVnDateKey(todayKey, -1);

  const parsedActors = actors
    .map((v) => {
      const uniqueDays = [...new Set((v.active_days_vn ?? []).filter(Boolean))].sort();
      if (uniqueDays.length === 0) return null;
      return {
        firstDayVn: uniqueDays[0]!,
        activeDaySet: new Set(uniqueDays),
      };
    })
    .filter((v): v is { firstDayVn: string; activeDaySet: Set<string> } => v !== null);

  const computeOffset = (dayOffset: 1 | 7 | 30, key: 'd1' | 'd7' | 'd30'): CohortRetentionBucket => {
    const cutoffDay = addDaysToVnDateKey(lastCompletedDayKey, -dayOffset);
    const eligible = parsedActors.filter((v) => v.firstDayVn <= cutoffDay);
    const eligibleCohortSize = eligible.length;

    if (eligibleCohortSize === 0) {
      return {
        dayOffset,
        key,
        label: `D${dayOffset} (Sau ${dayOffset} ngày)`,
        eligibleCohortSize: 0,
        retainedCount: 0,
        ratePct: null,
        status: 'insufficient_observation',
        displayLabel: 'Chưa đủ chu kỳ quan sát',
      };
    }

    let retainedCount = 0;
    for (const v of eligible) {
      const targetDay = addDaysToVnDateKey(v.firstDayVn, dayOffset);
      if (v.activeDaySet.has(targetDay)) {
        retainedCount += 1;
      }
    }
    const ratePct = Math.round((retainedCount / eligibleCohortSize) * 1000) / 10;
    return {
      dayOffset,
      key,
      label: `D${dayOffset} (Sau ${dayOffset} ngày)`,
      eligibleCohortSize,
      retainedCount,
      ratePct,
      status: 'ready',
      displayLabel: `${ratePct}%`,
    };
  };

  return {
    ...(options?.scope ? { scope: options.scope } : {}),
    ...(options?.scopeLabel ? { scopeLabel: options.scopeLabel } : {}),
    observationEndDayVn: lastCompletedDayKey,
    excludedTodayVn: todayKey,
    d1: computeOffset(1, 'd1'),
    d7: computeOffset(7, 'd7'),
    d30: computeOffset(30, 'd30'),
  };
}

/**
 * Maps graded exam days into academic trend points without inventing 0% values for non-graded days.
 */
export function buildAcademicScoreTrendPoints(
  rows: readonly RawAcademicDailyRow[],
): AcademicScoreTrendPoint[] {
  return [...rows]
    .filter((row) => Boolean(row.day_vn) && row.graded_count > 0)
    .sort((a, b) => String(a.day_vn).localeCompare(String(b.day_vn)))
    .map((row) => {
      const labels = formatDayLabels(row.day_vn);
      return {
        dateKey: row.day_vn,
        label: labels.short,
        fullLabel: labels.full,
        avgScorePct: row.avg_score_pct !== null ? Number(row.avg_score_pct) : null,
        passRatePct: row.pass_rate_pct !== null ? Number(row.pass_rate_pct) : null,
        gradedCount: row.graded_count,
      };
    });
}

export type ScoreHistogramBucketKey = '0-20' | '21-40' | '41-60' | '61-80' | '81-100';

export interface ScoreHistogramBucketSpec {
  key: ScoreHistogramBucketKey;
  label: string;
  min: number;
  max: number;
  isPassingRange: boolean;
}

export interface ScoreHistogramBucketValue extends ScoreHistogramBucketSpec {
  count: number;
  pct: number | null;
}

export const SCORE_HISTOGRAM_BUCKET_SPECS: readonly ScoreHistogramBucketSpec[] = [
  { key: '0-20', label: '0–20%', min: 0, max: 20, isPassingRange: false },
  { key: '21-40', label: '>20–40%', min: 20, max: 40, isPassingRange: false },
  { key: '41-60', label: '>40–60%', min: 40, max: 60, isPassingRange: false },
  { key: '61-80', label: '>60–80%', min: 60, max: 80, isPassingRange: true },
  { key: '81-100', label: '>80–100%', min: 80, max: 100, isPassingRange: true },
];

/**
 * Classifies a normalized 0..100 score using continuous non-overlapping half-open intervals:
 * `[0, 20]`, `(20, 40]`, `(40, 60]`, `(60, 80]`, `(80, 100]`.
 */
export function classifyScoreHistogramBucket(scorePct: number): ScoreHistogramBucketKey | null {
  if (!Number.isFinite(scorePct)) return null;
  const clamped = Math.min(100, Math.max(0, scorePct));
  if (clamped <= 20) return '0-20';
  if (clamped <= 40) return '21-40';
  if (clamped <= 60) return '41-60';
  if (clamped <= 80) return '61-80';
  return '81-100';
}

/**
 * Aggregates raw numeric scores (integers or decimals) cleanly into the 5 continuous buckets.
 */
export function buildScoreHistogramBuckets(scores: readonly number[]): ScoreHistogramBucketValue[] {
  const counts: Record<ScoreHistogramBucketKey, number> = {
    '0-20': 0,
    '21-40': 0,
    '41-60': 0,
    '61-80': 0,
    '81-100': 0,
  };
  let validTotal = 0;
  for (const score of scores) {
    const key = classifyScoreHistogramBucket(score);
    if (!key) continue;
    counts[key] += 1;
    validTotal += 1;
  }
  return SCORE_HISTOGRAM_BUCKET_SPECS.map((spec) => {
    const count = counts[spec.key];
    return {
      ...spec,
      count,
      pct: validTotal > 0 ? Math.round((count / validTotal) * 100) : null,
    };
  });
}
