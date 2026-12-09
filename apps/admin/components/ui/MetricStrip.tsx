import type { ReactNode } from 'react';

export interface MetricStripItem {
  label: string;
  value: ReactNode;
  sub?: ReactNode;
  tone?: 'default' | 'muted' | 'danger' | 'success' | 'warning' | 'info';
}

const VALUE_TONE_CLASS: Record<NonNullable<MetricStripItem['tone']>, string> = {
  default: 'text-[#111827]',
  muted: 'text-[#6B7280]',
  danger: 'text-[#DA2527]',
  success: 'text-emerald-700',
  warning: 'text-amber-700',
  info: 'text-sky-700',
};

/**
 * Stripe-inspired flat hairline metric strip with vertical dividers (`divide-x`).
 */
export function MetricStrip({
  items,
  colsClass,
  className = '',
}: {
  items: readonly MetricStripItem[];
  colsClass?: string;
  className?: string;
}) {
  const defaultCols =
    items.length >= 5
      ? 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 lg:divide-y-0'
      : items.length === 4
        ? 'grid-cols-2 lg:grid-cols-4 lg:divide-y-0'
        : items.length === 3
          ? 'grid-cols-1 sm:grid-cols-3 sm:divide-y-0'
          : 'grid-cols-1 sm:grid-cols-2 sm:divide-y-0';

  return (
    <section
      className={`overflow-hidden rounded-lg border border-[#E5E7EB] bg-white ${className}`.trim()}
    >
      <div className={`grid divide-x divide-y divide-[#E5E7EB] ${colsClass ?? defaultCols}`}>
        {items.map((item) => (
          <article key={item.label} className="p-4">
            <p className="text-xs font-medium text-[#6B7280]">{item.label}</p>
            <p
              className={`mt-1.5 text-2xl font-semibold tracking-tight tabular-nums ${
                VALUE_TONE_CLASS[item.tone ?? 'default']
              }`}
            >
              {item.value}
            </p>
            {item.sub && <div className="mt-1 text-[11px] text-[#6B7280] tabular-nums">{item.sub}</div>}
          </article>
        ))}
      </div>
    </section>
  );
}
