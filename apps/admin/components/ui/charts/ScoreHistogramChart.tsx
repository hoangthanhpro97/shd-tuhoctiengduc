'use client';

import { useState } from 'react';
import {
  buildScoreHistogramBuckets,
  classifyScoreHistogramBucket,
  SCORE_HISTOGRAM_BUCKET_SPECS,
  type ScoreHistogramBucketKey,
} from '../../../lib/dashboard-analytics';
import { EmptyState } from '../EmptyState';
import { ErrorBanner } from '../ErrorBanner';
import { LoadingSkeleton } from '../LoadingSkeleton';
import {
  computeChartTicks,
  formatChartValue,
  type ChartDisplayState,
  type ChartValueFormat,
} from './chart-utils';

export {
  buildScoreHistogramBuckets,
  classifyScoreHistogramBucket,
  SCORE_HISTOGRAM_BUCKET_SPECS,
  type ScoreHistogramBucketKey,
};

export interface HistogramBucket {
  key: string;
  label: string;
  min?: number;
  max?: number;
  count: number;
  pct?: number | null;
  isPassingRange?: boolean;
}

export interface ScoreHistogramChartProps {
  buckets: readonly HistogramBucket[];
  ariaLabel: string;
  valueFormat?: ChartValueFormat;
  loading?: boolean;
  error?: string | null;
  onRetry?: () => void;
  emptyTitle?: string;
  emptyDescription?: string;
  smallSampleThreshold?: number;
  passingLegendLabel?: string;
  className?: string;
}

export function resolveScoreHistogramState(
  buckets: readonly HistogramBucket[],
  loading?: boolean,
  error?: string | null,
  smallSampleThreshold = 5,
): ChartDisplayState {
  if (loading) return 'loading';
  if (error) return 'error';
  const totalCount = buckets.reduce((sum, bucket) => sum + Math.max(0, bucket.count), 0);
  if (buckets.length === 0 || totalCount === 0) return 'empty';
  if (totalCount < smallSampleThreshold) return 'insufficient_data';
  return 'ready';
}

/**
 * Clean 5-bucket score distribution SVG histogram with accessible focus tooltips
 * and explicit small-sample disclosure banner.
 */
export function ScoreHistogramChart({
  buckets,
  ariaLabel,
  valueFormat = 'integer',
  loading = false,
  error = null,
  onRetry,
  emptyTitle = 'Chưa có bài thi đã chấm điểm trong kỳ lọc',
  emptyDescription = 'Khi có lượt thi hoàn tất chấm điểm, phân bố theo 5 dải điểm thang 100 sẽ hiển thị tại đây.',
  smallSampleThreshold = 5,
  passingLegendLabel = 'Ngưỡng đạt chuẩn (≥ 61%)',
  className = '',
}: ScoreHistogramChartProps) {
  const [activeIndex, setActiveIndex] = useState<number | null>(null);

  const state = resolveScoreHistogramState(buckets, loading, error, smallSampleThreshold);

  if (state === 'loading') {
    return <LoadingSkeleton lines={4} className={className} />;
  }
  if (state === 'error') {
    return (
      <ErrorBanner
        message={error ?? 'Không thể tải biểu đồ phân bố điểm.'}
        onRetry={onRetry}
        className={className}
      />
    );
  }
  if (state === 'empty') {
    return <EmptyState title={emptyTitle} description={emptyDescription} className={className} />;
  }

  const totalCount = buckets.reduce((sum, bucket) => sum + Math.max(0, bucket.count), 0);
  const resolvedValues = buckets.map((bucket) => {
    if (valueFormat === 'percent') {
      return typeof bucket.pct === 'number'
        ? bucket.pct
        : totalCount > 0
          ? Number(((bucket.count / totalCount) * 100).toFixed(1))
          : 0;
    }
    return bucket.count;
  });

  const width = 560;
  const height = 200;
  const padLeft = valueFormat === 'integer' ? 32 : 42;
  const padRight = 14;
  const padTop = 18;
  const padBottom = 34;
  const innerW = width - padLeft - padRight;
  const innerH = height - padTop - padBottom;

  const rawMax = Math.max(...resolvedValues, 1);
  const ticks = computeChartTicks(rawMax, valueFormat);
  const yMax = ticks[ticks.length - 1] ?? 1;

  const slotWidth = innerW / Math.max(1, buckets.length);
  const barWidth = Math.min(54, Math.max(24, slotWidth * 0.52));

  const mapY = (val: number) =>
    Number((padTop + innerH - (Math.max(0, val) / yMax) * innerH).toFixed(2));

  const activeBucket = activeIndex !== null ? buckets[activeIndex] ?? null : null;
  const activeValue = activeIndex !== null ? resolvedValues[activeIndex] ?? 0 : 0;

  return (
    <div className={`space-y-3 ${className}`.trim()}>
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-3">
          <span className="inline-flex items-center gap-1.5 font-medium text-[#374151]">
            <span className="h-2.5 w-2.5 rounded-sm bg-[#64748B]" aria-hidden="true" />
            <span>Dưới ngưỡng (0–60%)</span>
          </span>
          <span className="inline-flex items-center gap-1.5 font-medium text-[#111827]">
            <span className="h-2.5 w-2.5 rounded-sm bg-[#0F766E]" aria-hidden="true" />
            <span>{passingLegendLabel}</span>
          </span>
        </div>

        <div className="min-h-[20px] text-[11px] font-medium text-[#374151] tabular-nums" aria-live="polite">
          {activeBucket ? (
            <span>
              Dải {activeBucket.label}:{' '}
              <strong className="text-[#111827]">{formatChartValue(activeValue, valueFormat)}</strong>
              <span className="text-[#6B7280]">
                {' '}
                ({activeBucket.count} lượt · {totalCount > 0 ? Math.round((activeBucket.count / totalCount) * 100) : 0}%)
              </span>
            </span>
          ) : state === 'insufficient_data' ? (
            <span className="rounded border border-amber-200 bg-amber-50 px-2 py-0.5 font-medium text-amber-800">
              Cỡ mẫu nhỏ ({totalCount} lượt &lt; {smallSampleThreshold}) — chỉ mang tính tham khảo
            </span>
          ) : (
            <span className="text-[#6B7280]">Tổng {totalCount.toLocaleString('vi-VN')} lượt đã chấm</span>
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

          {buckets.map((bucket, idx) => {
            const val = resolvedValues[idx] ?? 0;
            const centerX = padLeft + idx * slotWidth + slotWidth / 2;
            const barX = Number((centerX - barWidth / 2).toFixed(2));
            const topY = mapY(val);
            const barHeight = Math.max(0, Number((padTop + innerH - topY).toFixed(2)));
            const isActive = activeIndex === idx;
            const fillColor = isActive
              ? '#DA2527'
              : bucket.isPassingRange
                ? '#0F766E'
                : '#64748B';
            const pctText =
              totalCount > 0 ? Math.round((bucket.count / totalCount) * 100) : 0;

            return (
              <g key={bucket.key}>
                {barHeight > 0 && (
                  <rect
                    x={barX}
                    y={topY}
                    width={barWidth}
                    height={barHeight}
                    rx={4}
                    fill={fillColor}
                  />
                )}

                {bucket.count > 0 && (
                  <text
                    x={centerX}
                    y={Math.max(12, topY - 6)}
                    textAnchor="middle"
                    fill="#111827"
                    fontSize="10"
                    fontWeight="600"
                  >
                    {formatChartValue(val, valueFormat)}
                  </text>
                )}

                <text
                  x={centerX}
                  y={height - 11}
                  textAnchor="middle"
                  fill={isActive ? '#111827' : '#6B7280'}
                  fontSize="10"
                  fontWeight={isActive ? '600' : '500'}
                >
                  {bucket.label}
                </text>

                <rect
                  x={padLeft + idx * slotWidth}
                  y={padTop}
                  width={slotWidth}
                  height={innerH + 12}
                  fill="transparent"
                  className="cursor-pointer outline-none"
                  tabIndex={0}
                  role="button"
                  aria-label={`Dải điểm ${bucket.label}: ${formatChartValue(val, valueFormat)} (${bucket.count} lượt, ${pctText}%)`}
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
