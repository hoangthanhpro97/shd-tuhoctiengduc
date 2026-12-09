'use client';

import { RotateCcw, Search } from 'lucide-react';
import type { ReactNode } from 'react';

export interface FilterSelectOption {
  value: string;
  label: string;
}

export interface FilterSelectConfig {
  key: string;
  label: string;
  value: string;
  options: readonly FilterSelectOption[];
  onChange: (nextValue: string) => void;
}

export interface FilterBarProps {
  searchValue?: string;
  onSearchChange?: (value: string) => void;
  searchPlaceholder?: string;
  filters?: readonly FilterSelectConfig[];
  onReset?: () => void;
  activeFilterCount?: number;
  actions?: ReactNode;
  className?: string;
}

export function FilterBar({
  searchValue = '',
  onSearchChange,
  searchPlaceholder = 'Tìm kiếm...',
  filters = [],
  onReset,
  activeFilterCount,
  actions,
  className = '',
}: FilterBarProps) {
  const computedActiveCount =
    activeFilterCount ??
    (searchValue.trim() ? 1 : 0) + filters.filter((f) => f.value !== '' && f.value !== 'all').length;

  return (
    <div
      className={`flex flex-wrap items-center justify-between gap-2.5 rounded-lg border border-[#E5E7EB] bg-white p-2.5 ${className}`.trim()}
    >
      <div className="flex flex-1 flex-wrap items-center gap-2">
        {onSearchChange && (
          <label className="relative min-w-[220px] flex-1 sm:max-w-xs">
            <span className="sr-only">{searchPlaceholder}</span>
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#6B7280]"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchValue}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder={searchPlaceholder}
              className="h-9 w-full rounded-lg border border-[#E5E7EB] bg-[#FAFAFA] pl-8 pr-3 text-xs text-[#111827] placeholder-[#6B7280] outline-none transition-colors focus:border-[#DA2527] focus:bg-white"
            />
          </label>
        )}

        {filters.map((filter) => (
          <label key={filter.key} className="inline-flex items-center gap-1.5 text-xs font-medium text-[#6B7280]">
            <span className="sr-only">{filter.label}</span>
            <select
              aria-label={filter.label}
              value={filter.value}
              onChange={(e) => filter.onChange(e.target.value)}
              className="h-9 rounded-lg border border-[#E5E7EB] bg-[#FAFAFA] px-3 text-xs font-medium text-[#374151] outline-none transition-colors hover:bg-white focus:border-[#DA2527] focus:bg-white"
            >
              {filter.options.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </label>
        ))}

        {onReset && computedActiveCount > 0 && (
          <button
            type="button"
            onClick={onReset}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#E5E7EB] bg-white px-3 text-xs font-medium text-[#374151] transition-colors hover:bg-slate-50 hover:text-[#111827] tabular-nums"
          >
            <RotateCcw className="h-3.5 w-3.5 text-[#6B7280]" aria-hidden="true" />
            <span>Xóa lọc ({computedActiveCount})</span>
          </button>
        )}
      </div>

      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}
