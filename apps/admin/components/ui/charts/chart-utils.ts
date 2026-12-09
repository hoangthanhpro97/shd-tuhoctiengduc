export type ChartDisplayState = 'ready' | 'loading' | 'empty' | 'error' | 'insufficient_data';

export type ChartValueFormat = 'integer' | 'percent' | 'decimal';

/**
 * Formats chart values consistently across SVG axes, tooltips, and summary bars.
 */
export function formatChartValue(value: number, valueFormat: ChartValueFormat = 'integer'): string {
  if (!Number.isFinite(value)) return '0';
  if (valueFormat === 'percent') {
    const rounded = Number(value.toFixed(1));
    return Number.isInteger(rounded)
      ? `${rounded.toLocaleString('vi-VN')}%`
      : `${rounded.toLocaleString('vi-VN', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`;
  }
  if (valueFormat === 'decimal') {
    return Number(value.toFixed(1)).toLocaleString('vi-VN', {
      minimumFractionDigits: 1,
      maximumFractionDigits: 1,
    });
  }
  return Math.round(value).toLocaleString('vi-VN');
}

/**
 * Resolves the optional trailing unit suffix so percent formatting never duplicates `%` or `lượt`.
 */
export function formatChartValueWithUnit(
  value: number,
  valueFormat: ChartValueFormat = 'integer',
  unitLabel?: string,
): string {
  const base = formatChartValue(value, valueFormat);
  if (!unitLabel) return base;
  if (valueFormat === 'percent' && (unitLabel === '%' || unitLabel === 'lượt')) {
    return base;
  }
  return `${base} ${unitLabel}`;
}

/**
 * Computes evenly spaced Y-axis ticks matching the active chart value format.
 */
export function computeChartTicks(
  maxValue: number,
  valueFormat: ChartValueFormat = 'integer',
): number[] {
  if (valueFormat === 'percent') {
    const clamped = Math.max(10, Math.min(100, maxValue));
    if (clamped <= 20) return [0, 5, 10, 15, 20];
    if (clamped <= 40) return [0, 10, 20, 30, 40];
    if (clamped <= 80) return [0, 20, 40, 60, 80];
    return [0, 25, 50, 75, 100];
  }

  if (valueFormat === 'decimal') {
    const safeMax = Math.max(1, maxValue);
    const step = Math.max(0.5, Math.ceil((safeMax / 4) * 10) / 10);
    return Array.from({ length: 5 }, (_, idx) => Number((idx * step).toFixed(1)));
  }

  const safeMax = Math.max(1, Math.ceil(maxValue));
  if (safeMax <= 4) {
    return Array.from({ length: safeMax + 1 }, (_, i) => i);
  }
  const step = Math.max(1, Math.ceil(safeMax / 4));
  const ticks: number[] = [];
  for (let val = 0; val < safeMax; val += step) {
    ticks.push(val);
  }
  const topTick = ticks[ticks.length - 1] === safeMax ? safeMax : ticks[ticks.length - 1]! + step;
  if (ticks[ticks.length - 1] !== topTick) {
    ticks.push(topTick);
  }
  return ticks;
}
