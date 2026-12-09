'use client';

import { EmptyState } from '../EmptyState';
import { ErrorBanner } from '../ErrorBanner';
import { LoadingSkeleton } from '../LoadingSkeleton';

export interface DistributionBarItem {
  key: string;
  label: string;
  value: number;
  maxTarget?: number;
  meta?: string;
  color?: string;
}

export interface DistributionBarChartProps {
  items: readonly DistributionBarItem[];
  ariaLabel: string;
  loading?: boolean;
  error?: string | null;
  onRetry?: () => void;
  emptyTitle?: string;
  className?: string;
}

export function DistributionBarChart({
  items,
  ariaLabel,
  loading = false,
  error = null,
  onRetry,
  emptyTitle = 'Chưa có dữ liệu phân bố',
  className = '',
}: DistributionBarChartProps) {
  if (loading) {
    return <LoadingSkeleton lines={4} className={className} />;
  }
  if (error) {
    return <ErrorBanner message={error} onRetry={onRetry} className={className} />;
  }
  if (items.length === 0) {
    return <EmptyState title={emptyTitle} className={className} />;
  }

  const maxFallback = Math.max(1, ...items.map((item) => item.maxTarget ?? item.value));

  return (
    <div className={`space-y-3 ${className}`.trim()} role="region" aria-label={ariaLabel}>
      {items.map((item) => {
        const denom = Math.max(1, item.maxTarget ?? maxFallback);
        const pct = Math.min(100, Math.round((item.value / denom) * 100));
        const fill = item.color ?? '#111827';
        return (
          <div key={item.key} className="space-y-1.5">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="truncate font-medium text-[#111827]">{item.label}</span>
              <span className="shrink-0 font-semibold text-[#111827] tabular-nums">
                {item.value.toLocaleString('vi-VN')}
                {item.maxTarget ? (
                  <span className="font-normal text-[#6B7280]"> / {item.maxTarget.toLocaleString('vi-VN')}</span>
                ) : null}
                {item.meta ? (
                  <span className="ml-1.5 font-medium text-[#6B7280]">· {item.meta}</span>
                ) : null}
              </span>
            </div>
            <svg
              viewBox="0 0 400 7"
              preserveAspectRatio="none"
              className="h-[7px] w-full overflow-hidden rounded-full bg-slate-100"
              aria-hidden="true"
            >
              {pct > 0 && <rect x={0} y={0} width={(pct / 100) * 400} height={7} rx={3.5} fill={fill} />}
            </svg>
          </div>
        );
      })}
    </div>
  );
}
