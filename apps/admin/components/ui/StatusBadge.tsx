import type { ReactNode } from 'react';

export type StatusTone = 'success' | 'warning' | 'danger' | 'info' | 'neutral';

const TONE_CLASSES: Record<StatusTone, string> = {
  success: 'bg-emerald-50 text-emerald-700 ring-emerald-200/80',
  warning: 'bg-amber-50 text-amber-800 ring-amber-200/80',
  danger: 'bg-rose-50 text-[#da2527] ring-rose-200/80',
  info: 'bg-sky-50 text-sky-700 ring-sky-200/80',
  neutral: 'bg-slate-100 text-slate-700 ring-slate-200/80',
};

const DOT_CLASSES: Record<StatusTone, string> = {
  success: 'bg-emerald-500',
  warning: 'bg-amber-500',
  danger: 'bg-[#da2527]',
  info: 'bg-sky-500',
  neutral: 'bg-slate-400',
};

export interface StatusBadgeProps {
  label: ReactNode;
  tone?: StatusTone;
  dot?: boolean;
  className?: string;
}

export function StatusBadge({
  label,
  tone = 'neutral',
  dot = false,
  className = '',
}: StatusBadgeProps) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-bold ring-1 ring-inset ${TONE_CLASSES[tone]} ${className}`.trim()}
    >
      {dot && <span className={`h-1.5 w-1.5 rounded-full ${DOT_CLASSES[tone]}`} aria-hidden="true" />}
      <span>{label}</span>
    </span>
  );
}
