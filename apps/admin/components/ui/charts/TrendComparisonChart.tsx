'use client';

import { useState } from 'react';
import { EmptyState } from '../EmptyState';
import { ErrorBanner } from '../ErrorBanner';
import { LoadingSkeleton } from '../LoadingSkeleton';
import {
  computeChartTicks,
  formatChartValue,
  formatChartValueWithUnit,
  type ChartDisplayState,
  type ChartValueFormat,
} from './chart-utils';

export type { ChartDisplayState, ChartValueFormat };

export interface TrendPoint {
  key: string;
  label: string;
  fullLabel: string;
  value: number;
  previousValue?: number | null;
}

export interface TrendComparisonChartProps {
  points: readonly TrendPoint[];
  metricLabel: string;
  unitLabel?: string;
  valueFormat?: ChartValueFormat;
  ariaLabel: string;
  loading?: boolean;
  error?: string | null;
  onRetry?: () => void;
  emptyTitle?: string;
  emptyDescription?: string;
  showPreviousSeries?: boolean;
  previousLegendLabel?: string;
  insufficientDataMessage?: string;
  className?: string;
}

export function resolveTrendChartState(
  points: readonly TrendPoint[],
  loading?: boolean,
  error?: string | null,
): ChartDisplayState {
  if (loading) return 'loading';
  if (error) return 'error';
  if (points.length === 0) return 'empty';
  const nonZeroPoints = points.filter((p) => p.value > 0 || (p.previousValue ?? 0) > 0);
  if (points.length === 1 || nonZeroPoints.length === 0) {
    return points.every((p) => p.value === 0 && (p.previousValue ?? 0) === 0)
      ? 'empty'
      : 'insufficient_data';
  }
  return 'ready';
}

export function TrendComparisonChart({
  points,
  metricLabel,
  unitLabel = 'lượt',
  valueFormat = 'integer',
  ariaLabel,
  loading = false,
  error = null,
  onRetry,
  emptyTitle = 'Chưa có dữ liệu xu hướng trong kỳ đã chọn',
  emptyDescription = 'Khi học viên phát sinh lượt làm bài, chuỗi xu hướng theo ngày sẽ hiển thị tại đây.',
  showPreviousSeries = false,
  previousLegendLabel = 'Kỳ liền trước',
  insufficientDataMessage = 'Mới ghi nhận dữ liệu tại 1 mốc ngày — chưa đủ điểm để vẽ đường xu hướng liên tục.',
  className = '',
}: TrendComparisonChartProps) {
  const [activeIndex, setActiveIndex] = useState<number | null>(null);

  const state = resolveTrendChartState(points, loading, error);

  if (state === 'loading') {
    return <LoadingSkeleton lines={5} className={className} />;
  }

  if (state === 'error') {
    return <ErrorBanner message={error ?? 'Không thể tải biểu đồ xu hướng.'} onRetry={onRetry} className={className} />;
  }

  if (state === 'empty') {
    return <EmptyState title={emptyTitle} description={emptyDescription} className={className} />;
  }

  const singlePoint = points.find((p) => p.value > 0) ?? points[0]!;
  if (state === 'insufficient_data') {
    return (
      <div className={`rounded-lg border border-[#E5E7EB] bg-[#FAFAFA] p-4 ${className}`.trim()}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-xs font-semibold text-[#111827]">
              {singlePoint.fullLabel}:{' '}
              <span className="tabular-nums text-[#DA2527]">
                {formatChartValueWithUnit(singlePoint.value, valueFormat, unitLabel)}
              </span>
            </p>
            <p className="mt-1 text-xs text-[#6B7280]">{insufficientDataMessage}</p>
          </div>
          <span className="rounded-md border border-[#E5E7EB] bg-white px-2.5 py-1 text-[11px] font-medium text-[#6B7280]">
            Cỡ mẫu: 1 ngày
          </span>
        </div>
      </div>
    );
  }

  const width = 640;
  const height = 220;
  const padLeft = valueFormat === 'integer' ? 36 : 46;
  const padRight = 16;
  const padTop = 16;
  const padBottom = 32;
  const innerW = width - padLeft - padRight;
  const innerH = height - padTop - padBottom;

  const hasPrevious =
    showPreviousSeries && points.some((p) => typeof p.previousValue === 'number' && p.previousValue > 0);

  const rawMax = Math.max(
    ...points.map((p) => Math.max(p.value, hasPrevious ? (p.previousValue ?? 0) : 0)),
    1,
  );
  const ticks = computeChartTicks(rawMax, valueFormat);
  const yMax = ticks[ticks.length - 1] ?? 1;

  const mapX = (index: number) =>
    points.length <= 1
      ? padLeft + innerW / 2
      : Number((padLeft + (index / (points.length - 1)) * innerW).toFixed(2));
  const mapY = (val: number) =>
    Number((padTop + innerH - (Math.max(0, val) / yMax) * innerH).toFixed(2));

  const currentCoords = points.map((p, idx) => ({
    x: mapX(idx),
    y: mapY(p.value),
    point: p,
  }));

  const currentLine = currentCoords
    .map((pt, i) => `${i === 0 ? 'M' : 'L'} ${pt.x} ${pt.y}`)
    .join(' ');

  const areaPath = `${currentLine} L ${currentCoords[currentCoords.length - 1]!.x} ${
    padTop + innerH
  } L ${currentCoords[0]!.x} ${padTop + innerH} Z`;

  const previousLine = hasPrevious
    ? points
        .map((p, idx) => {
          const prevY = mapY(p.previousValue ?? 0);
          return `${idx === 0 ? 'M' : 'L'} ${mapX(idx)} ${prevY}`;
        })
        .join(' ')
    : null;

  const activeItem = activeIndex !== null ? currentCoords[activeIndex] ?? null : null;

  // Render at most ~7 readable x-axis labels without crowding
  const labelStride = Math.max(1, Math.ceil(points.length / 7));

  return (
    <div className={`space-y-3 ${className}`.trim()}>
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-4">
          <span className="inline-flex items-center gap-1.5 font-medium text-[#111827]">
            <span className="h-0.5 w-3.5 bg-[#DA2527]" aria-hidden="true" />
            <span>{metricLabel}</span>
          </span>
          {hasPrevious && (
            <span className="inline-flex items-center gap-1.5 font-medium text-[#6B7280]">
              <span className="h-0.5 w-3.5 border-t border-dashed border-[#9CA3AF]" aria-hidden="true" />
              <span>{previousLegendLabel}</span>
            </span>
          )}
        </div>

        <div className="min-h-[20px] text-[11px] font-medium text-[#374151] tabular-nums" aria-live="polite">
          {activeItem ? (
            <span>
              {activeItem.point.fullLabel}:{' '}
              <strong className="text-[#111827]">
                {formatChartValueWithUnit(activeItem.point.value, valueFormat, unitLabel)}
              </strong>
              {hasPrevious && typeof activeItem.point.previousValue === 'number' && (
                <span className="text-[#6B7280]">
                  {' '}
                  · Kỳ trước: {formatChartValueWithUnit(activeItem.point.previousValue, valueFormat, unitLabel)}
                </span>
              )}
            </span>
          ) : (
            <span className="text-[#6B7280]">Di chuột hoặc dùng phím Tab vào từng điểm để xem chi tiết</span>
          )}
        </div>
      </div>

      <div className="w-full overflow-hidden">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="h-auto w-full select-none"
          role="img"
          aria-label={ariaLabel}
          onMouseLeave={() => setActiveIndex(null)}
        >
          {/* Y-axis integer gridlines */}
          {ticks.map((tick) => {
            const y = mapY(tick);
            return (
              <g key={tick}>
                <line
                  x1={padLeft}
                  y1={y}
                  x2={width - padRight}
                  y2={y}
                  stroke={tick === 0 ? '#D1D5DB' : '#E5E7EB'}
                  strokeWidth={1}
                />
                <text
                  x={padLeft - 8}
                  y={y + 3.5}
                  textAnchor="end"
                  fill="#6B7280"
                  fontSize="10"
                  fontWeight="500"
                >
                  {formatChartValue(tick, valueFormat)}
                </text>
              </g>
            );
          })}

          {/* Soft gradient tint under primary trend */}
          <path d={areaPath} fill="#DA2527" fillOpacity={0.06} />

          {/* Previous comparison series (dashed) */}
          {previousLine && (
            <path
              d={previousLine}
              fill="none"
              stroke="#9CA3AF"
              strokeWidth={1.5}
              strokeDasharray="4 4"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          )}

          {/* Primary series */}
          <path
            d={currentLine}
            fill="none"
            stroke="#DA2527"
            strokeWidth={2}
            strokeLinecap="round"
            strokeLinejoin="round"
          />

          {/* Active vertical guide */}
          {activeItem && (
            <line
              x1={activeItem.x}
              y1={padTop}
              x2={activeItem.x}
              y2={padTop + innerH}
              stroke="#E5E7EB"
              strokeWidth={1.25}
            />
          )}

          {/* Data markers + accessible focus targets */}
          {currentCoords.map((pt, idx) => {
            const isActive = activeIndex === idx;
            const showXLabel = idx === 0 || idx === points.length - 1 || idx % labelStride === 0;
            return (
              <g key={pt.point.key}>
                {showXLabel && (
                  <text
                    x={pt.x}
                    y={height - 10}
                    textAnchor={idx === 0 ? 'start' : idx === points.length - 1 ? 'end' : 'middle'}
                    fill="#6B7280"
                    fontSize="10"
                    fontWeight="500"
                  >
                    {pt.point.label}
                  </text>
                )}

                <circle
                  cx={pt.x}
                  cy={pt.y}
                  r={isActive ? 4.5 : 3}
                  fill={isActive ? '#DA2527' : '#FFFFFF'}
                  stroke="#DA2527"
                  strokeWidth={2}
                />

                {/* Hit target for mouse hover & keyboard focus */}
                <circle
                  cx={pt.x}
                  cy={pt.y}
                  r={12}
                  fill="transparent"
                  className="cursor-pointer outline-none"
                  tabIndex={0}
                  role="button"
                  aria-label={`${pt.point.fullLabel}: ${formatChartValueWithUnit(
                    pt.point.value,
                    valueFormat,
                    unitLabel,
                  )}${
                    hasPrevious && typeof pt.point.previousValue === 'number'
                      ? `, kỳ trước ${formatChartValueWithUnit(
                          pt.point.previousValue,
                          valueFormat,
                          unitLabel,
                        )}`
                      : ''
                  }`}
                  onMouseEnter={() => setActiveIndex(idx)}
                  onFocus={() => setActiveIndex(idx)}
                  onBlur={() => setActiveIndex(null)}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') setActiveIndex(null);
                  }}
                />
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
}
