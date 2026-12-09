'use client';

import { useState } from 'react';
import { EmptyState } from '../EmptyState';
import { ErrorBanner } from '../ErrorBanner';
import { LoadingSkeleton } from '../LoadingSkeleton';

export interface FunnelChartStep {
  key: string;
  label: string;
  count: number | null;
  displayValue: string;
  cohortConversionPct: number | null;
  note?: string;
}

export interface CohortFunnelChartProps {
  steps: readonly FunnelChartStep[];
  ariaLabel: string;
  loading?: boolean;
  error?: string | null;
  onRetry?: () => void;
  emptyTitle?: string;
  emptyDescription?: string;
  className?: string;
}

const STEP_COLORS = ['#111827', '#0284C7', '#059669', '#D97706', '#DA2527'] as const;

export function CohortFunnelChart({
  steps,
  ariaLabel,
  loading = false,
  error = null,
  onRetry,
  emptyTitle = 'Chưa phát sinh dữ liệu phễu người học',
  emptyDescription = 'Khi có người học bắt đầu làm bài thi, tỷ lệ chuyển đổi qua từng bước sẽ hiện tại đây.',
  className = '',
}: CohortFunnelChartProps) {
  const [focusedKey, setFocusedKey] = useState<string | null>(null);

  if (loading) {
    return <LoadingSkeleton lines={5} className={className} />;
  }

  if (error) {
    return <ErrorBanner message={error} onRetry={onRetry} className={className} />;
  }

  if (steps.length === 0) {
    return <EmptyState title={emptyTitle} description={emptyDescription} className={className} />;
  }

  const maxCount = Math.max(
    1,
    ...steps.map((s) => (typeof s.count === 'number' && s.count > 0 ? s.count : 0)),
  );
  const allZero = steps.every((s) => s.count === null || s.count === 0);

  return (
    <div className={`space-y-3.5 ${className}`.trim()} role="region" aria-label={ariaLabel}>
      {allZero && (
        <p className="rounded-md border border-[#E5E7EB] bg-[#FAFAFA] px-3 py-2 text-xs text-[#6B7280]">
          Chưa có người học nào trong khung thời gian &amp; chuẩn thi đã chọn.
        </p>
      )}
      {steps.map((step, index) => {
        const isNa = step.count === null;
        const barWidthPct =
          step.count !== null && step.count > 0 && !allZero
            ? Math.max(4, Math.round((step.count / maxCount) * 100))
            : 0;
        const color = STEP_COLORS[index % STEP_COLORS.length]!;
        const isFocused = focusedKey === step.key;

        return (
          <div
            key={step.key}
            tabIndex={0}
            onMouseEnter={() => setFocusedKey(step.key)}
            onMouseLeave={() => setFocusedKey(null)}
            onFocus={() => setFocusedKey(step.key)}
            onBlur={() => setFocusedKey(null)}
            className={`space-y-1.5 rounded-md px-1.5 py-1 outline-none transition-colors ${
              isFocused ? 'bg-slate-50' : ''
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="inline-flex items-center gap-2 font-medium text-[#374151]">
                <span
                  className="h-2 w-2 shrink-0 rounded-full"
                  style={{ backgroundColor: isNa ? '#9CA3AF' : color }}
                  aria-hidden="true"
                />
                <span>
                  {index + 1}. {step.label}
                </span>
              </span>

              <span className="inline-flex items-center gap-2 tabular-nums">
                <span className={`font-semibold ${isNa ? 'text-[#6B7280]' : 'text-[#111827]'}`}>
                  {step.count !== null ? step.count.toLocaleString('vi-VN') : 'N/A'}
                </span>
                <span
                  className={`rounded px-1.5 py-0.5 text-[11px] font-medium ${
                    step.displayValue === 'N/A'
                      ? 'bg-slate-100 text-[#6B7280]'
                      : 'bg-slate-100 text-[#374151]'
                  }`}
                >
                  {step.displayValue}
                </span>
                {step.cohortConversionPct !== null && index > 0 && (
                  <span className="text-[11px] text-[#6B7280]">({step.cohortConversionPct}% tổng)</span>
                )}
              </span>
            </div>

            {step.note && (
              <p className="pl-4 text-[11px] font-medium text-[#6B7280]">{step.note}</p>
            )}

            <svg
              viewBox="0 0 400 8"
              preserveAspectRatio="none"
              className="h-2 w-full overflow-hidden rounded-full bg-slate-100"
              aria-hidden="true"
            >
              {barWidthPct > 0 && (
                <rect x={0} y={0} width={(barWidthPct / 100) * 400} height={8} rx={4} fill={color} />
              )}
            </svg>
          </div>
        );
      })}
    </div>
  );
}
