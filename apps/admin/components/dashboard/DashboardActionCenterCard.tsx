'use client';

import { ArrowRight } from 'lucide-react';
import Link from 'next/link';
import type { ExecutiveActionItem } from '../../lib/server/kpi-service';
import { StatusBadge } from '../ui';

const ACTION_DOT_CLASSES: Record<ExecutiveActionItem['tone'], string> = {
  danger: 'bg-[#DA2527]',
  warning: 'bg-amber-500',
  info: 'bg-sky-500',
  success: 'bg-emerald-500',
};

export interface DashboardActionCenterCardProps {
  title?: string;
  subtitle?: string;
  items: readonly ExecutiveActionItem[];
  onOpenMissingResults: () => void;
  className?: string;
}

/**
 * Shared Action Center list used across role-specific workspaces with consistent badge wrapping
 * and read-only missing-results drawer trigger support.
 */
export function DashboardActionCenterCard({
  title = 'Công việc cần xử lý',
  subtitle = 'Danh mục hành động thực tế theo quyền phụ trách.',
  items,
  onOpenMissingResults,
  className = '',
}: DashboardActionCenterCardProps) {
  return (
    <div className={`rounded-lg border border-[#E5E7EB] bg-white p-5 ${className}`.trim()}>
      <div className="mb-3.5 flex items-center justify-between gap-2">
        <div className="min-w-0">
          <h2 className="text-sm font-semibold text-[#111827]">{title}</h2>
          <p className="mt-0.5 text-xs text-[#6B7280]">{subtitle}</p>
        </div>
        <StatusBadge
          label={`${items.length} đầu việc`}
          tone="neutral"
          className="shrink-0 whitespace-nowrap"
        />
      </div>

      <ul className="divide-y divide-[#E5E7EB]/80">
        {items.map((item) => (
          <li
            key={item.id}
            className="flex flex-wrap items-start justify-between gap-3 py-3 first:pt-1 last:pb-0 sm:flex-nowrap"
          >
            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex items-start gap-2">
                <span
                  className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${ACTION_DOT_CLASSES[item.tone]}`}
                  aria-hidden="true"
                />
                <p className="text-xs font-semibold leading-snug text-[#111827]">
                  <span>{item.title}</span>
                  <span className="ml-1.5 inline-flex shrink-0 align-middle rounded bg-slate-100 px-1.5 py-0.5 text-[11px] font-semibold text-[#111827] tabular-nums">
                    {item.count.toLocaleString('vi-VN')}
                  </span>
                </p>
              </div>
              <p className="pl-4 text-[11px] leading-relaxed text-[#6B7280]">{item.detail}</p>
            </div>

            <div className="shrink-0 pt-0.5">
              {item.actionType === 'drawer_missing_results' ? (
                <button
                  type="button"
                  onClick={onOpenMissingResults}
                  className="inline-flex items-center gap-1 whitespace-nowrap rounded-md border border-[#E5E7EB] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#111827] transition-colors hover:border-[#DA2527] hover:text-[#DA2527]"
                >
                  <span>{item.actionLabel}</span>
                  <ArrowRight className="h-3 w-3 shrink-0" aria-hidden="true" />
                </button>
              ) : (
                item.actionHref && (
                  <Link
                    href={item.actionHref}
                    className="inline-flex items-center gap-1 whitespace-nowrap rounded-md border border-[#E5E7EB] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#111827] transition-colors hover:border-[#DA2527] hover:text-[#DA2527]"
                  >
                    <span>{item.actionLabel}</span>
                    <ArrowRight className="h-3 w-3 shrink-0" aria-hidden="true" />
                  </Link>
                )
              )}
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
