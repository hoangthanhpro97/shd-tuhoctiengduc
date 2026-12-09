'use client';

import { useState } from 'react';
import { EmptyState } from '../EmptyState';
import { ErrorBanner } from '../ErrorBanner';
import { LoadingSkeleton } from '../LoadingSkeleton';

export interface DonutSlice {
  key: string;
  label: string;
  value: number;
  subLabel?: string;
  color: string;
}

export interface DonutChartProps {
  slices: readonly DonutSlice[];
  centerLabel: string;
  centerValue: string | number;
  unitLabel?: string;
  ariaLabel: string;
  loading?: boolean;
  error?: string | null;
  onRetry?: () => void;
  emptyTitle?: string;
  emptyDescription?: string;
  className?: string;
}

export const DONUT_PALETTE = [
  '#DA2527',
  '#111827',
  '#475569',
  '#94A3B8',
  '#D97706',
  '#059669',
] as const;

export function DonutChart({
  slices,
  centerLabel,
  centerValue,
  unitLabel = 'lượt',
  ariaLabel,
  loading = false,
  error = null,
  onRetry,
  emptyTitle = 'Chưa có phân bố dữ liệu',
  emptyDescription = 'Khi phát sinh dữ liệu trong kỳ lọc, tỷ trọng từng nhóm sẽ hiển thị tại đây.',
  className = '',
}: DonutChartProps) {
  const [hoveredKey, setHoveredKey] = useState<string | null>(null);

  if (loading) {
    return <LoadingSkeleton lines={4} className={className} />;
  }

  if (error) {
    return <ErrorBanner message={error} onRetry={onRetry} className={className} />;
  }

  const positiveSlices = slices.filter((s) => s.value > 0);
  const total = positiveSlices.reduce((acc, s) => acc + s.value, 0);

  if (slices.length === 0 || total <= 0) {
    return <EmptyState title={emptyTitle} description={emptyDescription} className={className} />;
  }

  const size = 160;
  const cx = size / 2;
  const cy = size / 2;
  const radius = 58;
  const strokeWidth = 18;
  const circumference = 2 * Math.PI * radius;

  let cumulativeOffset = 0;
  const arcs = positiveSlices.map((slice) => {
    const fraction = slice.value / total;
    const dashLength = fraction * circumference;
    const dashOffset = -cumulativeOffset;
    cumulativeOffset += dashLength;
    const pct = Math.round(fraction * 100);
    return {
      ...slice,
      pct,
      dashArray: `${dashLength.toFixed(2)} ${(circumference - dashLength).toFixed(2)}`,
      dashOffset: Number(dashOffset.toFixed(2)),
    };
  });

  const activeSlice = hoveredKey ? arcs.find((a) => a.key === hoveredKey) ?? null : null;

  return (
    <div className={`space-y-4 ${className}`.trim()}>
      <div className="flex flex-col items-center gap-4 sm:flex-row sm:items-center lg:flex-col">
        <div className="relative h-36 w-36 shrink-0">
          <svg
            viewBox={`0 0 ${size} ${size}`}
            className="h-full w-full -rotate-90"
            role="img"
            aria-label={ariaLabel}
          >
            <circle
              cx={cx}
              cy={cy}
              r={radius}
              fill="none"
              stroke="#F1F5F9"
              strokeWidth={strokeWidth}
            />
            {arcs.map((arc) => {
              const dimmed = hoveredKey !== null && hoveredKey !== arc.key;
              return (
                <circle
                  key={arc.key}
                  cx={cx}
                  cy={cy}
                  r={radius}
                  fill="none"
                  stroke={arc.color}
                  strokeWidth={hoveredKey === arc.key ? strokeWidth + 2 : strokeWidth}
                  strokeDasharray={arc.dashArray}
                  strokeDashoffset={arc.dashOffset}
                  opacity={dimmed ? 0.35 : 1}
                  tabIndex={0}
                  role="button"
                  aria-label={`${arc.label}: ${arc.value} ${unitLabel} (${arc.pct}%)`}
                  className="cursor-pointer outline-none transition-opacity"
                  onMouseEnter={() => setHoveredKey(arc.key)}
                  onMouseLeave={() => setHoveredKey(null)}
                  onFocus={() => setHoveredKey(arc.key)}
                  onBlur={() => setHoveredKey(null)}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') setHoveredKey(null);
                  }}
                />
              );
            })}
          </svg>

          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
            <span className="text-2xl font-semibold tracking-tight text-[#111827] tabular-nums">
              {activeSlice ? activeSlice.value.toLocaleString('vi-VN') : centerValue}
            </span>
            <span className="max-w-[92px] truncate text-[11px] font-medium text-[#6B7280]">
              {activeSlice ? activeSlice.label : centerLabel}
            </span>
          </div>
        </div>

        <ul className="w-full min-w-0 flex-1 divide-y divide-[#E5E7EB]/70">
          {slices.map((slice) => {
            const pct = total > 0 ? Math.round((slice.value / total) * 100) : null;
            const isHovered = hoveredKey === slice.key;
            return (
              <li
                key={slice.key}
                onMouseEnter={() => slice.value > 0 && setHoveredKey(slice.key)}
                onMouseLeave={() => setHoveredKey(null)}
                className={`flex items-center justify-between gap-2 py-2 text-xs first:pt-0 last:pb-0 ${
                  isHovered ? 'bg-slate-50/70' : ''
                }`}
              >
                <span className="inline-flex min-w-0 items-center gap-2 font-medium text-[#111827]">
                  <span
                    className="h-2 w-2 shrink-0 rounded-full"
                    style={{ backgroundColor: slice.color }}
                    aria-hidden="true"
                  />
                  <span className="truncate">{slice.label}</span>
                  {slice.subLabel && (
                    <span className="shrink-0 text-[11px] font-normal text-[#6B7280] tabular-nums">
                      ({slice.subLabel})
                    </span>
                  )}
                </span>
                <span className="shrink-0 font-semibold text-[#111827] tabular-nums">
                  {slice.value.toLocaleString('vi-VN')}
                  {pct !== null && slice.value > 0 ? (
                    <span className="ml-1 font-medium text-[#6B7280]">({pct}%)</span>
                  ) : null}
                </span>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}
