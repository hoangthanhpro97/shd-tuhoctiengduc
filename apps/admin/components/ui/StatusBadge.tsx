import type { ReactNode } from 'react';

export type StatusTone = 'success' | 'warning' | 'danger' | 'info' | 'neutral';

const TONE_CLASSES: Record<StatusTone, string> = {
  success: 'bg-emerald-50/55 text-[#374151]',
  warning: 'bg-amber-50/65 text-[#374151]',
  danger: 'bg-rose-50/75 text-[#DA2527]',
  info: 'bg-slate-100/80 text-[#374151]',
  neutral: 'bg-slate-100/70 text-[#6B7280]',
};

const DOT_CLASSES: Record<StatusTone, string> = {
  success: 'bg-emerald-500',
  warning: 'bg-amber-500',
  danger: 'bg-[#DA2527]',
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
  dot = true,
  className = '',
}: StatusBadgeProps) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-md px-2 py-0.5 text-xs font-medium tabular-nums ${TONE_CLASSES[tone]} ${className}`.trim()}
    >
      {dot && (
        <span
          className={`h-1.5 w-1.5 shrink-0 rounded-full ${DOT_CLASSES[tone]}`}
          aria-hidden="true"
        />
      )}
      <span>{label}</span>
    </span>
  );
}
