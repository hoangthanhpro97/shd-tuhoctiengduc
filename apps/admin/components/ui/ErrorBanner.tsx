'use client';

import { AlertTriangle, RefreshCw, X } from 'lucide-react';

export interface ErrorBannerProps {
  title?: string;
  message: string;
  variant?: 'error' | 'warning';
  correlationId?: string;
  onRetry?: () => void;
  onDismiss?: () => void;
  className?: string;
}

export function ErrorBanner({
  title = 'Đã xảy ra lỗi khi tải dữ liệu',
  message,
  variant = 'error',
  correlationId,
  onRetry,
  onDismiss,
  className = '',
}: ErrorBannerProps) {
  const palette =
    variant === 'warning'
      ? 'border-amber-200 bg-amber-50/55 text-[#111827]'
      : 'border-rose-200 bg-rose-50/55 text-[#111827]';

  const iconPalette = variant === 'warning' ? 'text-amber-600' : 'text-[#DA2527]';

  return (
    <div
      role="alert"
      className={`flex flex-wrap items-start justify-between gap-3 rounded-lg border px-4 py-3 text-sm ${palette} ${className}`.trim()}
    >
      <div className="flex min-w-0 flex-1 items-start gap-3">
        <AlertTriangle className={`mt-0.5 h-4 w-4 shrink-0 ${iconPalette}`} aria-hidden="true" />
        <div className="min-w-0 space-y-1">
          <p className="text-xs font-semibold text-[#111827]">{title}</p>
          <p className="text-xs leading-relaxed text-[#374151]">{message}</p>
          {correlationId && (
            <p className="text-[11px] font-medium text-[#6B7280] tabular-nums">
              Mã tra cứu: <code className="rounded border border-[#E5E7EB] bg-white px-1.5 py-0.5">{correlationId}</code>
            </p>
          )}
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-2">
        {onRetry && (
          <button
            type="button"
            onClick={onRetry}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#E5E7EB] bg-white px-3 py-1.5 text-xs font-medium text-[#374151] transition-colors hover:bg-slate-50 hover:text-[#111827]"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Thử lại</span>
          </button>
        )}
        {onDismiss && (
          <button
            type="button"
            onClick={onDismiss}
            aria-label="Đóng thông báo"
            className="rounded-lg p-1 text-[#6B7280] transition-colors hover:bg-white/80 hover:text-[#111827]"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>
    </div>
  );
}
