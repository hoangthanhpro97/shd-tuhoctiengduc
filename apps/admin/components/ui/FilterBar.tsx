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
      className={`flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-3.5 shadow-xs ${className}`.trim()}
    >
      <div className="flex flex-1 flex-wrap items-center gap-2.5">
        {onSearchChange && (
          <label className="relative min-w-[220px] flex-1 sm:max-w-xs">
            <span className="sr-only">{searchPlaceholder}</span>
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchValue}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder={searchPlaceholder}
              className="w-full rounded-xl border border-slate-200 bg-slate-50/70 py-2 pl-9 pr-3 text-sm text-slate-800 outline-none transition-colors focus:border-[#da2527] focus:bg-white"
            />
          </label>
        )}

        {filters.map((filter) => (
          <label key={filter.key} className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600">
            <span className="sr-only">{filter.label}</span>
            <select
              aria-label={filter.label}
              value={filter.value}
              onChange={(e) => filter.onChange(e.target.value)}
              className="rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 text-xs font-bold text-slate-700 outline-none transition-colors focus:border-[#da2527] focus:bg-white"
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
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-600 transition-colors hover:border-rose-200 hover:bg-rose-50 hover:text-[#da2527]"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Xóa lọc ({computedActiveCount})</span>
          </button>
        )}
      </div>

      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}
