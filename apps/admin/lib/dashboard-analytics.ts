import { hasPermission } from './permissions';
import { normalizeAdminRole, type AnyAdminRole } from './roles';

export type DashboardDateRange = '7d' | '30d' | '90d' | 'all';
export type DashboardExamStandard = string;
export type DashboardTabKey =
  | 'overview'
  | 'learners'
  | 'engagement'
  | 'academic'
  | 'content'
  | 'growth'
  | 'operations';

export interface DashboardTabDefinition {
  key: DashboardTabKey;
  label: string;
  phaseNote: string;
}

export const ALL_DASHBOARD_TABS: readonly DashboardTabDefinition[] = [
  { key: 'overview', label: 'Tổng quan', phaseNote: 'Phase 1 · Sẵn sàng' },
  { key: 'learners', label: 'Học viên', phaseNote: 'Phase 2 · Dự kiến' },
  { key: 'engagement', label: 'Hành vi học', phaseNote: 'Phase 3–4 · Cần Event Tracking' },
  { key: 'academic', label: 'Học thuật', phaseNote: 'Phase 1–2 · Top câu sai + chuẩn' },
  { key: 'content', label: 'Học liệu', phaseNote: 'Phase 2 · Dự kiến' },
  { key: 'growth', label: 'Tăng trưởng', phaseNote: 'Phase 2 · Phễu & Consent' },
  { key: 'operations', label: 'Vận hành', phaseNote: 'Phase 2 · Hệ thống & Audit' },
];

export const DATA_READINESS_BREAKDOWN = {
  total: 65,
  available: 40,
  partial: 14,
  needTracking: 6,
  blocked: 5,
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
  if (canonical === 'advisor') {
    return ALL_DASHBOARD_TABS.filter(
      (t) => t.key === 'overview' || t.key === 'growth' || t.key === 'learners',
    );
  }
  if (canonical === 'dpo') {
    return ALL_DASHBOARD_TABS.filter(
      (t) => t.key === 'overview' || t.key === 'growth' || t.key === 'learners' || t.key === 'operations',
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

const VN_OFFSET_MS = 7 * 60 * 60 * 1000;

export function formatVnDateKey(utcDate: Date): string {
  const vnShifted = new Date(utcDate.getTime() + VN_OFFSET_MS);
  const y = vnShifted.getUTCFullYear();
  const m = String(vnShifted.getUTCMonth() + 1).padStart(2, '0');
  const d = String(vnShifted.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function addDaysToVnDateKey(dateKey: string, deltaDays: number): string {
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
  const { range, currentRows, previousRows = [], now = new Date() } = input;
  const currentMap = new Map(currentRows.map((r) => [r.day_vn, r]));
  const prevMap = new Map(previousRows.map((r) => [r.day_vn, r]));

  if (range === 'all') {
    if (currentRows.length === 0) return [];
    const sortedKeys = [...currentMap.keys()].sort();
    const minKey = sortedKeys[0]!;
    const maxKey = sortedKeys[sortedKeys.length - 1]!;
    if (minKey === maxKey) {
      const row = currentMap.get(minKey)!;
      const labels = formatDayLabels(minKey);
      return [
        {
          dateKey: minKey,
          label: labels.short,
          fullLabel: labels.full,
          attempts: row.attempts,
          uniqueStarters: row.unique_starters,
          previousAttempts: null,
          previousUniqueStarters: null,
        },
      ];
    }

    const points: LearningTrendPoint[] = [];
    let cursor = minKey;
    let guard = 0;
    while (cursor <= maxKey && guard < 180) {
      const row = currentMap.get(cursor);
      const labels = formatDayLabels(cursor);
      points.push({
        dateKey: cursor,
        label: labels.short,
        fullLabel: labels.full,
        attempts: row?.attempts ?? 0,
        uniqueStarters: row?.unique_starters ?? 0,
        previousAttempts: null,
        previousUniqueStarters: null,
      });
      cursor = addDaysToVnDateKey(cursor, 1);
      guard += 1;
    }
    return points;
  }

  const windowDays = range === '7d' ? 7 : range === '30d' ? 30 : 90;
  const todayKey = formatVnDateKey(now);
  const startKey = addDaysToVnDateKey(todayKey, -(windowDays - 1));
  const hasPreviousSignal = previousRows.some((r) => r.attempts > 0 || r.unique_starters > 0);

  const points: LearningTrendPoint[] = [];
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
      attempts: row?.attempts ?? 0,
      uniqueStarters: row?.unique_starters ?? 0,
      previousAttempts: hasPreviousSignal ? (prevRow?.attempts ?? 0) : null,
      previousUniqueStarters: hasPreviousSignal ? (prevRow?.unique_starters ?? 0) : null,
    });
  }
  return points;
}
