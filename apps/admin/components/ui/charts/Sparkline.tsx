'use client';

import { formatChartValue, type ChartValueFormat } from './chart-utils';

export interface SparklineProps {
  values: readonly number[];
  label: string;
  valueFormat?: ChartValueFormat;
  strokeColor?: string;
  height?: number;
  width?: number;
  className?: string;
}

/**
 * Compact minimal SVG sparkline for KPI cards (renders clean baseline if < 2 points).
 */
export function Sparkline({
  values,
  label,
  valueFormat = 'integer',
  strokeColor = '#DA2527',
  height = 24,
  width = 84,
  className = '',
}: SparklineProps) {
  if (values.length < 2) {
    return (
      <svg
        width={width}
        height={height}
        viewBox={`0 0 ${width} ${height}`}
        className={`shrink-0 ${className}`.trim()}
        role="img"
        aria-label={label}
      >
        <line
          x1={4}
          y1={height / 2}
          x2={width - 4}
          y2={height / 2}
          stroke="#E5E7EB"
          strokeWidth={1.25}
          strokeDasharray="2 2"
        />
        {values.length === 1 && (
          <circle cx={width / 2} cy={height / 2} r={2} fill={strokeColor} />
        )}
      </svg>
    );
  }

  const maxVal =
    valueFormat === 'percent' ? Math.min(100, Math.max(...values, 1)) : Math.max(...values, 1);
  const minVal = Math.min(...values, 0);
  const span = Math.max(1, maxVal - minVal);
  const latestFormatted = formatChartValue(values[values.length - 1] ?? 0, valueFormat);
  const padX = 4;
  const padY = 4;
  const innerW = width - padX * 2;
  const innerH = height - padY * 2;

  const coords = values.map((v, idx) => {
    const x = padX + (idx / (values.length - 1)) * innerW;
    const y = padY + innerH - ((v - minVal) / span) * innerH;
    return { x: Number(x.toFixed(2)), y: Number(y.toFixed(2)) };
  });

  const linePath = coords.map((pt, i) => `${i === 0 ? 'M' : 'L'} ${pt.x} ${pt.y}`).join(' ');
  const last = coords[coords.length - 1]!;

  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      className={`shrink-0 ${className}`.trim()}
      role="img"
      aria-label={label}
    >
      <path
        d={linePath}
        fill="none"
        stroke={strokeColor}
        strokeWidth={1.35}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <title>{`${label}: ${latestFormatted}`}</title>
      <circle cx={last.x} cy={last.y} r={2} fill={strokeColor} />
    </svg>
  );
}
