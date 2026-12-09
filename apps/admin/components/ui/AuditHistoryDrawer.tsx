'use client';

import { History, X } from 'lucide-react';
import { useEffect } from 'react';
import { EmptyState } from './EmptyState';
import { ErrorBanner } from './ErrorBanner';
import { LoadingSkeleton } from './LoadingSkeleton';
import { StatusBadge } from './StatusBadge';

export interface AuditHistoryItem {
  id: string;
  action: string;
  actorEmail: string;
  actorRole: string;
  createdAt: string;
  targetType?: string | null;
  targetId?: string | null;
  summary?: string | null;
}

export interface AuditHistoryDrawerProps {
  open: boolean;
  title?: string;
  subtitle?: string;
  items: readonly AuditHistoryItem[];
  loading?: boolean;
  error?: string | null;
  onRetry?: () => void;
  onClose: () => void;
}

function formatAuditTime(isoValue: string): string {
  const parsed = new Date(isoValue);
  if (Number.isNaN(parsed.getTime())) {
    return isoValue;
  }
  return parsed.toLocaleString('vi-VN', {
    dateStyle: 'short',
    timeStyle: 'short',
  });
}

export function AuditHistoryDrawer({
  open,
  title = 'Nhật ký Kiểm toán (Audit Log)',
  subtitle = 'Bản ghi bất biến các thao tác quản trị và truy cập PII.',
  items,
  loading = false,
  error = null,
  onRetry,
  onClose,
}: AuditHistoryDrawerProps) {
  useEffect(() => {
    if (!open) return;
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        onClose();
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  if (!open) {
    return null;
  }

  return (
    <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true" aria-labelledby="audit-drawer-title">
      <div className="fixed inset-0 bg-slate-900/30" onClick={onClose} />
      <aside className="relative z-10 flex h-full w-full max-w-lg flex-col border-l border-[#E5E7EB] bg-white shadow-sm">
        <div className="flex items-start justify-between gap-3 border-b border-[#E5E7EB] px-5 py-4">
          <div className="flex items-start gap-2.5">
            <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#E5E7EB] bg-[#FAFAFA] text-[#374151]">
              <History className="h-4 w-4" aria-hidden="true" />
            </div>
            <div>
              <h2 id="audit-drawer-title" className="text-sm font-semibold text-[#111827]">
                {title}
              </h2>
              <p className="mt-0.5 text-xs text-[#6B7280]">{subtitle}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng nhật ký"
            className="rounded-lg p-1.5 text-[#6B7280] hover:bg-slate-100 hover:text-[#111827]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4">
          {loading ? (
            <LoadingSkeleton lines={5} />
          ) : error ? (
            <ErrorBanner message={error} onRetry={onRetry} />
          ) : items.length === 0 ? (
            <EmptyState
              title="Chưa có bản ghi kiểm toán"
              description="Các thao tác tạo, duyệt, xuất bản hoặc mở khóa dữ liệu sẽ tự động ghi nhận tại đây."
              icon={<History className="h-4 w-4" aria-hidden="true" />}
            />
          ) : (
            <ol className="space-y-2.5">
              {items.map((item) => (
                <li
                  key={item.id}
                  className="rounded-lg border border-[#E5E7EB] bg-[#FAFAFA] p-3.5 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <StatusBadge label={item.action} tone="info" />
                    <time className="text-[11px] font-medium text-[#6B7280] tabular-nums" dateTime={item.createdAt}>
                      {formatAuditTime(item.createdAt)}
                    </time>
                  </div>
                  <p className="mt-2 font-semibold text-[#111827]">
                    {item.actorEmail}{' '}
                    <span className="font-medium text-[#6B7280]">({item.actorRole})</span>
                  </p>
                  {item.targetId && (
                    <p className="mt-0.5 text-[11px] text-[#6B7280]">
                      Đối tượng: <code>{item.targetType ? `${item.targetType}:` : ''}{item.targetId}</code>
                    </p>
                  )}
                  {item.summary && (
                    <p className="mt-1.5 rounded-md border border-[#E5E7EB] bg-white px-2.5 py-1.5 text-[#374151]">
                      {item.summary}
                    </p>
                  )}
                </li>
              ))}
            </ol>
          )}
        </div>
      </aside>
    </div>
  );
}
