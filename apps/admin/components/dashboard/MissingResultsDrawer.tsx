'use client';

import { FileWarning, X } from 'lucide-react';
import { useEffect } from 'react';
import type { MissingResultAttemptItem } from '../../lib/server/kpi-service';
import { EmptyState, StatusBadge } from '../ui';

export interface MissingResultsDrawerProps {
  open: boolean;
  items: readonly MissingResultAttemptItem[];
  totalCount: number;
  onClose: () => void;
}

function formatVnDateTime(isoValue: string | null): string {
  if (!isoValue) return 'N/A';
  const parsed = new Date(isoValue);
  if (Number.isNaN(parsed.getTime())) return isoValue;
  return parsed.toLocaleString('vi-VN', {
    timeZone: 'Asia/Ho_Chi_Minh',
    dateStyle: 'short',
    timeStyle: 'medium',
  });
}

function formatElapsedLabel(elapsedMs: number | null): string {
  if (elapsedMs === null) return 'Không rõ';
  if (elapsedMs < 1000) return `${elapsedMs} ms`;
  if (elapsedMs < 60_000) return `${(elapsedMs / 1000).toFixed(1)} giây`;
  return `${Math.round(elapsedMs / 60_000)} phút`;
}

/**
 * Read-only operational reconciliation drawer for submitted attempts lacking result records.
 * Displays strictly non-PII diagnostic metadata; performs zero DB mutations.
 */
export function MissingResultsDrawer({
  open,
  items,
  totalCount,
  onClose,
}: MissingResultsDrawerProps) {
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
    <div
      className="fixed inset-0 z-50 flex justify-end"
      role="dialog"
      aria-modal="true"
      aria-labelledby="missing-results-drawer-title"
    >
      <div className="fixed inset-0 bg-slate-900/30" onClick={onClose} />
      <aside className="relative z-10 flex h-full w-full max-w-xl flex-col border-l border-[#E5E7EB] bg-white">
        <div className="flex items-start justify-between gap-3 border-b border-[#E5E7EB] px-5 py-4">
          <div className="flex items-start gap-2.5">
            <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#E5E7EB] bg-[#FAFAFA] text-[#DA2527]">
              <FileWarning className="h-4 w-4" aria-hidden="true" />
            </div>
            <div>
              <h2
                id="missing-results-drawer-title"
                className="text-sm font-semibold text-[#111827]"
              >
                Đối soát lượt thi đã nộp nhưng thiếu kết quả ({totalCount})
              </h2>
              <p className="mt-0.5 text-xs text-[#6B7280]">
                Chế độ chỉ đọc — không chứa thông tin cá nhân học viên và không tự động ghi đè dữ liệu lịch sử.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng ngăn kéo đối soát"
            className="rounded-lg p-1.5 text-[#6B7280] transition-colors hover:bg-slate-100 hover:text-[#111827]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-3 overflow-y-auto px-5 py-4">
          <div className="rounded-lg border border-amber-200 bg-amber-50/60 px-3.5 py-2.5 text-xs leading-relaxed text-[#374151]">
            Các lượt thi dưới đây đang ở trạng thái đã nộp nhưng chưa có bản ghi điểm tương ứng. Nếu số câu đã lưu là{' '}
            <strong className="font-semibold text-[#111827]">0</strong> và thời gian làm chỉ vài chục mili-giây, đây thường là phiên thử nghiệm nộp rỗng trước đó.
          </div>

          {items.length === 0 ? (
            <EmptyState
              title="Không còn lượt nộp thiếu kết quả"
              description="Tất cả các lượt nộp bài trong phạm vi lọc hiện đã có bản ghi kết quả đầy đủ."
            />
          ) : (
            <ol className="space-y-2.5">
              {items.map((item) => {
                const isInstantEmpty =
                  item.savedAnswersCount === 0 && item.elapsedMs !== null && item.elapsedMs < 2000;
                return (
                  <li
                    key={item.attemptId}
                    className="rounded-lg border border-[#E5E7EB] bg-[#FAFAFA] p-3.5 text-xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold text-[#111827] tabular-nums">
                        {item.examCode}{' '}
                        <span className="font-normal text-[#6B7280]">
                          ({item.standardCode.toUpperCase()} · {item.levelCode})
                        </span>
                      </span>
                      <StatusBadge
                        dot
                        tone={isInstantEmpty ? 'warning' : 'danger'}
                        label={
                          isInstantEmpty ? 'Nộp tức thì (0 câu trả lời)' : 'Chờ kiểm tra chấm điểm'
                        }
                      />
                    </div>

                    <p className="mt-1 font-medium text-[#374151]">{item.examTitle}</p>

                    <dl className="mt-2.5 grid grid-cols-2 gap-x-4 gap-y-1.5 border-t border-[#E5E7EB]/80 pt-2 text-[11px] sm:grid-cols-3">
                      <div>
                        <dt className="text-[#6B7280]">Mã lượt thi</dt>
                        <dd className="font-mono font-medium text-[#111827]">
                          {item.attemptId.slice(0, 8)}…
                        </dd>
                      </div>
                      <div>
                        <dt className="text-[#6B7280]">Phạm vi phần thi</dt>
                        <dd className="font-medium text-[#111827]">
                          {item.sectionFilter === 'all' ? 'Full Test' : item.sectionFilter}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-[#6B7280]">Câu đã lưu</dt>
                        <dd className="font-semibold text-[#111827] tabular-nums">
                          {item.savedAnswersCount} câu
                        </dd>
                      </div>
                      <div>
                        <dt className="text-[#6B7280]">Bắt đầu (GMT+7)</dt>
                        <dd className="font-medium text-[#374151] tabular-nums">
                          {formatVnDateTime(item.startedAt)}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-[#6B7280]">Nộp bài (GMT+7)</dt>
                        <dd className="font-medium text-[#374151] tabular-nums">
                          {formatVnDateTime(item.submittedAt)}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-[#6B7280]">Thời lượng phiên</dt>
                        <dd className="font-medium text-[#111827] tabular-nums">
                          {formatElapsedLabel(item.elapsedMs)}
                        </dd>
                      </div>
                    </dl>
                  </li>
                );
              })}
            </ol>
          )}
        </div>
      </aside>
    </div>
  );
}
