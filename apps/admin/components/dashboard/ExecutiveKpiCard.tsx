'use client';

import { ChevronRight, HelpCircle, Minus, TrendingDown, TrendingUp } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import type { PeriodComparisonDelta } from '../../lib/dashboard-analytics';
import { Sparkline } from '../ui/charts';

export interface ExecutiveKpiCardProps {
  title: string;
  value: string | number;
  subLabel: string;
  tooltipText: string;
  comparison?: PeriodComparisonDelta | null;
  sparklineValues?: readonly number[];
  warningActionLabel?: string | null;
  onWarningAction?: () => void;
  drillDownHref?: string;
  onDrillDown?: () => void;
  drillDownLabel?: string;
  isNa?: boolean;
}

export function ExecutiveKpiCard({
  title,
  value,
  subLabel,
  tooltipText,
  comparison,
  sparklineValues,
  warningActionLabel,
  onWarningAction,
  drillDownHref,
  onDrillDown,
  drillDownLabel,
  isNa = false,
}: ExecutiveKpiCardProps) {
  const [tooltipOpen, setTooltipOpen] = useState(false);

  const deltaToneClass =
    comparison?.status === 'up'
      ? 'text-emerald-700'
      : comparison?.status === 'down'
        ? 'text-[#DA2527]'
        : comparison?.status === 'new_baseline'
          ? 'text-sky-700'
          : 'text-[#6B7280]';

  return (
    <article className="relative flex flex-col justify-between rounded-lg border border-[#E5E7EB] bg-white p-4">
      <div>
        <div className="flex min-h-[2.25rem] items-start justify-between gap-2">
          <p className="text-xs font-medium leading-[1.125rem] text-[#6B7280]">{title}</p>

          <button
            type="button"
            aria-label={`Giải thích công thức ${title}`}
            aria-expanded={tooltipOpen}
            onClick={() => setTooltipOpen((prev) => !prev)}
            onMouseEnter={() => setTooltipOpen(true)}
            onMouseLeave={() => setTooltipOpen(false)}
            onBlur={() => setTooltipOpen(false)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') setTooltipOpen(false);
            }}
            className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[#6B7280] transition-colors hover:bg-slate-100 hover:text-[#111827] focus:outline-none focus:ring-1 focus:ring-[#DA2527]"
          >
            <HelpCircle className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>

        {tooltipOpen && (
          <div
            role="tooltip"
            className="absolute left-2 right-2 top-10 z-30 rounded-lg border border-[#E5E7EB] bg-white p-2.5 text-[11px] leading-relaxed text-[#374151] shadow-sm sm:left-auto sm:right-3 sm:w-60"
          >
            {tooltipText}
          </div>
        )}

        <div className="mt-2 flex items-baseline justify-between gap-2">
          <p
            className={`text-2xl font-semibold tracking-tight tabular-nums ${
              isNa ? 'text-[#6B7280]' : 'text-[#111827]'
            }`}
          >
            {typeof value === 'number' ? value.toLocaleString('vi-VN') : value}
          </p>
          {sparklineValues && sparklineValues.length >= 2 && (
            <Sparkline
              values={sparklineValues}
              label={`Xu hướng ngắn ${title}`}
              width={56}
              height={18}
              strokeColor={isNa ? '#9CA3AF' : '#DA2527'}
              className="shrink-0"
            />
          )}
        </div>
      </div>

      <div className="mt-2 space-y-1.5">
        {comparison && comparison.status !== 'not_applicable' && (
          <p className={`inline-flex items-center gap-1 text-[11px] font-medium tabular-nums ${deltaToneClass}`}>
            {comparison.status === 'up' ? (
              <TrendingUp className="h-3 w-3 shrink-0" aria-hidden="true" />
            ) : comparison.status === 'down' ? (
              <TrendingDown className="h-3 w-3 shrink-0" aria-hidden="true" />
            ) : (
              <Minus className="h-3 w-3 shrink-0" aria-hidden="true" />
            )}
            <span>{comparison.displayLabel}</span>
          </p>
        )}

        <div className="flex items-end justify-between gap-2">
          <p className="min-w-0 text-[11px] leading-snug text-[#6B7280] tabular-nums">{subLabel}</p>

          {drillDownHref ? (
            <Link
              href={drillDownHref}
              aria-label={drillDownLabel ?? `Xem chi tiết ${title}`}
              title={drillDownLabel ?? `Xem chi tiết ${title}`}
              className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded border border-[#E5E7EB] bg-[#FAFAFA] text-[#6B7280] transition-colors hover:border-[#DA2527] hover:text-[#DA2527]"
            >
              <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          ) : onDrillDown ? (
            <button
              type="button"
              onClick={onDrillDown}
              aria-label={drillDownLabel ?? `Xem chi tiết ${title}`}
              title={drillDownLabel ?? `Xem chi tiết ${title}`}
              className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded border border-[#E5E7EB] bg-[#FAFAFA] text-[#6B7280] transition-colors hover:border-[#DA2527] hover:text-[#DA2527]"
            >
              <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          ) : null}
        </div>

        {warningActionLabel && (
          <div>
            {onWarningAction ? (
              <button
                type="button"
                onClick={onWarningAction}
                className="inline-flex items-center gap-1 rounded bg-amber-50 px-1.5 py-0.5 text-[11px] font-semibold text-amber-800 transition-colors hover:bg-amber-100 tabular-nums"
              >
                <span className="h-1.5 w-1.5 rounded-full bg-amber-500" aria-hidden="true" />
                <span>{warningActionLabel}</span>
              </button>
            ) : (
              <span className="inline-flex items-center gap-1 rounded bg-amber-50 px-1.5 py-0.5 text-[11px] font-semibold text-amber-800 tabular-nums">
                <span className="h-1.5 w-1.5 rounded-full bg-amber-500" aria-hidden="true" />
                <span>{warningActionLabel}</span>
              </span>
            )}
          </div>
        )}
      </div>
    </article>
  );
}
