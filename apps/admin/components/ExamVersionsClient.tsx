'use client';

import {
  ArrowLeft,
  Archive,
  CheckCircle2,
  GitCompareArrows,
  History,
  RotateCcw,
  ShieldAlert,
} from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMemo, useState } from 'react';
import { hasPermission } from '../lib/permissions';
import type { AnyAdminRole } from '../lib/roles';
import type {
  ExamVersionHistoryPayload,
  ExamVersionItem,
} from '../lib/server/exam-versions-service';
import {
  AuditHistoryDrawer,
  type AuditHistoryItem,
  ConfirmModal,
  DataTable,
  type DataTableColumn,
  ErrorBanner,
  StatusBadge,
  type StatusTone,
} from './ui';

const VERSION_STATUS_META: Record<
  ExamVersionItem['status'],
  { label: string; tone: StatusTone }
> = {
  published: { label: 'Published (Đang chạy)', tone: 'success' },
  archived: { label: 'Archived (Đã lưu trữ)', tone: 'neutral' },
  teacher_approved: { label: 'Teacher Approved', tone: 'warning' },
  ai_checked: { label: 'AI Checked', tone: 'info' },
  draft: { label: 'Draft', tone: 'neutral' },
};

export function ExamVersionsClient({
  initialData,
  userRole,
}: {
  initialData: ExamVersionHistoryPayload;
  userRole: AnyAdminRole;
}) {
  const router = useRouter();
  const [data, setData] = useState<ExamVersionHistoryPayload>(initialData);
  const [busyVersionId, setBusyVersionId] = useState<string | null>(null);
  const [rollbackTarget, setRollbackTarget] = useState<ExamVersionItem | null>(null);
  const [unpublishOpen, setUnpublishOpen] = useState(false);
  const [unpublishing, setUnpublishing] = useState(false);
  const [auditOpen, setAuditOpen] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [leftVersionId, setLeftVersionId] = useState<string>(
    () => initialData.versions[0]?.id ?? '',
  );
  const [rightVersionId, setRightVersionId] = useState<string>(
    () => initialData.versions[1]?.id ?? initialData.versions[0]?.id ?? '',
  );

  const canPublish = hasPermission(userRole, 'exams:publish');
  const activeVersion = data.versions.find((v) => v.status === 'published') ?? null;

  const leftVersion = data.versions.find((v) => v.id === leftVersionId) ?? null;
  const rightVersion = data.versions.find((v) => v.id === rightVersionId) ?? null;

  const diffRows = useMemo(() => {
    if (!leftVersion || !rightVersion) return [];
    const maxSec = Math.max(leftVersion.sections.length, rightVersion.sections.length);
    const items: Array<{
      order: number;
      leftTitle: string;
      rightTitle: string;
      leftDetail: string;
      rightDetail: string;
      changed: boolean;
    }> = [];
    for (let idx = 0; idx < maxSec; idx += 1) {
      const a = leftVersion.sections[idx];
      const b = rightVersion.sections[idx];
      const leftDetail = a
        ? `${a.skillCode} · ${a.questionCount} câu · ${a.totalPoints}đ`
        : '— Không có —';
      const rightDetail = b
        ? `${b.skillCode} · ${b.questionCount} câu · ${b.totalPoints}đ`
        : '— Không có —';
      items.push({
        order: idx + 1,
        leftTitle: a?.title ?? '—',
        rightTitle: b?.title ?? '—',
        leftDetail,
        rightDetail,
        changed:
          !a ||
          !b ||
          a.title !== b.title ||
          a.questionCount !== b.questionCount ||
          a.totalPoints !== b.totalPoints,
      });
    }
    return items;
  }, [leftVersion, rightVersion]);

  const auditItems: AuditHistoryItem[] = useMemo(
    () =>
      data.auditLogs.map((log) => ({
        id: log.id,
        action: log.action,
        actorEmail: log.actorEmail,
        actorRole: log.actorRole,
        createdAt: log.createdAt,
        targetType: log.targetType,
        targetId: log.targetId,
        summary:
          typeof log.metadata?.reason === 'string'
            ? log.metadata.reason
            : log.metadata?.newVersionNumber
              ? `Phiên bản mới v${String(log.metadata.newVersionNumber)}`
              : null,
      })),
    [data.auditLogs],
  );

  async function refreshHistory() {
    const res = await fetch(`/api/v1/exams/${data.exam.id}/versions`, { cache: 'no-store' });
    if (res.ok) {
      const fresh = (await res.json()) as ExamVersionHistoryPayload;
      setData(fresh);
      if (fresh.versions[0]) setLeftVersionId(fresh.versions[0].id);
      if (fresh.versions[1]) setRightVersionId(fresh.versions[1].id);
    }
    router.refresh();
  }

  async function handleConfirmRollback(reason?: string) {
    if (!rollbackTarget || !canPublish) return;
    setBusyVersionId(rollbackTarget.id);
    setNotice(null);
    setErrorMsg(null);
    try {
      const res = await fetch(
        `/api/v1/exams/${data.exam.id}/versions/${rollbackTarget.id}/rollback`,
        {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            ...(reason?.trim() ? { reason: reason.trim() } : {}),
          }),
        },
      );
      const body = (await res.json()) as {
        rollback?: { sourceVersionNumber: number; newVersionNumber: number; clonedQuestionCount: number };
        detail?: string;
      };
      if (!res.ok || !body.rollback) {
        setErrorMsg(body.detail ?? 'Không thể rollback phiên bản đề thi.');
        return;
      }
      setNotice(
        `Đã khôi phục nội dung v${body.rollback.sourceVersionNumber} thành phiên bản v${body.rollback.newVersionNumber} đang xuất bản (${body.rollback.clonedQuestionCount} câu hỏi). Dữ liệu thi cũ vẫn được bảo toàn.`,
      );
      setRollbackTarget(null);
      await refreshHistory();
    } catch {
      setErrorMsg('Lỗi kết nối khi rollback phiên bản đề thi.');
    } finally {
      setBusyVersionId(null);
    }
  }

  async function handleConfirmUnpublish(reason?: string) {
    if (!canPublish) return;
    const cleanReason = reason?.trim() ?? '';
    if (!cleanReason) return;
    setUnpublishing(true);
    setNotice(null);
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/v1/exams/${data.exam.id}/unpublish`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ reason: cleanReason }),
      });
      const body = (await res.json()) as {
        unpublish?: { archivedVersionNumbers: number[] };
        detail?: string;
      };
      if (!res.ok || !body.unpublish) {
        setErrorMsg(body.detail ?? 'Không thể gỡ xuất bản đề thi.');
        return;
      }
      setNotice(
        `Đã gỡ xuất bản an toàn phiên bản v${body.unpublish.archivedVersionNumbers.join(', v')} (trạng thái chuyển sang archived).`,
      );
      setUnpublishOpen(false);
      await refreshHistory();
    } catch {
      setErrorMsg('Lỗi kết nối khi gỡ xuất bản đề thi.');
    } finally {
      setUnpublishing(false);
    }
  }

  const columns: DataTableColumn<ExamVersionItem>[] = [
    {
      key: 'version',
      header: 'Phiên bản',
      render: (row) => (
        <div className="space-y-1">
          <span className="font-mono text-sm font-black text-slate-900">
            v{row.versionNumber}
          </span>
          {row.contentHash && (
            <p className="font-mono text-[11px] text-slate-400">
              sha256: {row.contentHash.slice(0, 12)}
            </p>
          )}
        </div>
      ),
    },
    {
      key: 'status',
      header: 'Trạng thái',
      render: (row) => {
        const meta = VERSION_STATUS_META[row.status];
        return <StatusBadge label={meta.label} tone={meta.tone} dot />;
      },
    },
    {
      key: 'structure',
      header: 'Cấu trúc đề',
      render: (row) => (
        <div className="text-xs text-slate-700">
          <p className="font-bold">
            {row.totalQuestions} câu · {row.totalPoints} điểm
          </p>
          <p className="text-slate-500">
            {row.sectionCount} phần (L: {row.lesenCount} · H: {row.hoerenCount})
          </p>
        </div>
      ),
    },
    {
      key: 'attempts',
      header: 'Lượt làm bài (E2E-07)',
      render: (row) => (
        <div className="text-xs">
          <p className="font-bold text-slate-800">{row.totalAttempts} lượt đã gắn</p>
          {row.inProgressAttempts > 0 ? (
            <p className="font-semibold text-amber-700">
              {row.inProgressAttempts} học viên đang thi dở
            </p>
          ) : (
            <p className="text-slate-400">0 phiên đang thi</p>
          )}
        </div>
      ),
    },
    {
      key: 'review',
      header: 'Kiểm duyệt & Phát hành',
      render: (row) => (
        <div className="max-w-xs space-y-1 text-xs text-slate-600">
          <p>
            {row.publishedAt
              ? `Publish: ${new Date(row.publishedAt).toLocaleString('vi-VN')}`
              : `Tạo: ${new Date(row.createdAt).toLocaleString('vi-VN')}`}
          </p>
          {row.latestReview && (
            <p className="truncate text-[11px] text-slate-500">
              {row.latestReview.reviewerEmail ?? row.latestReview.reviewerType}:{' '}
              {row.latestReview.feedbackNotes ?? row.latestReview.reviewStatus}
            </p>
          )}
        </div>
      ),
    },
    {
      key: 'actions',
      header: 'Hành động',
      align: 'right',
      render: (row) => {
        if (row.status === 'published') {
          return (
            <span className="text-xs font-bold text-emerald-700">
              Đang phục vụ trên Web
            </span>
          );
        }
        if (!canPublish) {
          return <span className="text-xs text-slate-400">Admin rollback</span>;
        }
        return (
          <button
            type="button"
            disabled={busyVersionId === row.id}
            onClick={() => setRollbackTarget(row)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-800 hover:border-[#da2527] hover:text-[#da2527] disabled:opacity-40"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>Rollback về bản này</span>
          </button>
        );
      },
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <Link
            href="/exams"
            className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-500 hover:text-[#da2527]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Quay lại Ngân hàng Đề</span>
          </Link>
          <p className="mt-2 text-xs font-bold uppercase tracking-wider text-[#da2527]">
            M03.04 · Quản lý Phiên bản &amp; Rollback An toàn
          </p>
          <h1 className="mt-1 text-2xl font-extrabold tracking-tight text-slate-900">
            {data.exam.title}
          </h1>
          <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-slate-600">
            <span className="rounded-full bg-slate-100 px-2.5 py-0.5 font-bold text-slate-700">
              {data.exam.providerFormat} · {data.exam.cefrLevel}
            </span>
            <span className="font-mono text-slate-500">{data.exam.slug}</span>
            <span>· {data.exam.durationMinutes} phút</span>
            {activeVersion ? (
              <StatusBadge label={`Active: v${activeVersion.versionNumber}`} tone="success" dot />
            ) : (
              <StatusBadge label="Chưa có phiên bản Publish" tone="warning" dot />
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setAuditOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
          >
            <History className="h-4 w-4 text-[#da2527]" />
            <span>Audit Log ({auditItems.length})</span>
          </button>

          {data.exam.linkedDraftId && (
            <Link
              href={`/exams/${data.exam.linkedDraftId}/edit`}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
            >
              <span>Sửa trong CMS Editor</span>
            </Link>
          )}

          {canPublish && activeVersion && (
            <button
              type="button"
              onClick={() => setUnpublishOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-bold text-rose-700 hover:bg-rose-100"
            >
              <Archive className="h-4 w-4" />
              <span>Gỡ xuất bản (Unpublish)</span>
            </button>
          )}
        </div>
      </div>

      <div className="flex items-start gap-2.5 rounded-2xl border border-sky-200 bg-sky-50/80 px-4 py-3 text-xs text-sky-900">
        <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-sky-700" />
        <p>
          <strong>Bảo toàn phiên làm bài E2E-07:</strong> Các phiên bản đã xuất bản trước đây
          chỉ chuyển sang <code>archived</code>, không bị sửa hay xóa dữ liệu câu hỏi/đáp án.
          Thao tác Rollback sẽ <strong>nhân bản nội dung từ phiên bản cũ thành phiên bản mới v(N+1)</strong>.
        </p>
      </div>

      {notice && (
        <div className="flex items-start gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-800">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}
      {errorMsg && <ErrorBanner message={errorMsg} />}

      <DataTable
        columns={columns}
        rows={data.versions}
        rowKey={(row) => row.id}
        emptyTitle="Chưa có phiên bản nào trong DB"
        emptyDescription="Xuất bản một bản nháp từ CMS để tạo phiên bản đầu tiên."
      />

      {data.versions.length >= 2 && (
        <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <GitCompareArrows className="h-4 w-4 text-[#da2527]" />
              <h2 className="text-sm font-extrabold text-slate-900">
                So sánh Metadata giữa 2 phiên bản
              </h2>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <select
                aria-label="Phiên bản A"
                value={leftVersionId}
                onChange={(e) => setLeftVersionId(e.target.value)}
                className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 font-bold text-slate-800"
              >
                {data.versions.map((v) => (
                  <option key={v.id} value={v.id}>
                    Phiên bản A: v{v.versionNumber} ({v.status})
                  </option>
                ))}
              </select>
              <span className="font-bold text-slate-400">vs</span>
              <select
                aria-label="Phiên bản B"
                value={rightVersionId}
                onChange={(e) => setRightVersionId(e.target.value)}
                className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 font-bold text-slate-800"
              >
                {data.versions.map((v) => (
                  <option key={v.id} value={v.id}>
                    Phiên bản B: v{v.versionNumber} ({v.status})
                  </option>
                ))}
              </select>
            </div>
          </div>

          {leftVersion && rightVersion && (
            <div className="space-y-3">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 text-xs">
                  <p className="font-bold text-slate-500">Tổng số câu hỏi</p>
                  <p className="mt-1 font-mono text-sm font-extrabold text-slate-900">
                    v{leftVersion.versionNumber}: {leftVersion.totalQuestions} vs v
                    {rightVersion.versionNumber}: {rightVersion.totalQuestions}
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 text-xs">
                  <p className="font-bold text-slate-500">Tổng điểm</p>
                  <p className="mt-1 font-mono text-sm font-extrabold text-slate-900">
                    v{leftVersion.versionNumber}: {leftVersion.totalPoints}đ vs v
                    {rightVersion.versionNumber}: {rightVersion.totalPoints}đ
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 text-xs">
                  <p className="font-bold text-slate-500">Content Hash</p>
                  <p className="mt-1 font-mono text-xs text-slate-700">
                    {leftVersion.contentHash === rightVersion.contentHash
                      ? 'Trùng khớp 100% nội dung'
                      : 'Khác nội dung JSON'}
                  </p>
                </div>
              </div>

              <div className="overflow-x-auto rounded-xl border border-slate-200">
                <table className="min-w-full divide-y divide-slate-200 text-xs">
                  <thead className="bg-slate-50 text-[11px] font-bold uppercase text-slate-500">
                    <tr>
                      <th className="px-3 py-2 text-left">Phần</th>
                      <th className="px-3 py-2 text-left">v{leftVersion.versionNumber}</th>
                      <th className="px-3 py-2 text-left">v{rightVersion.versionNumber}</th>
                      <th className="px-3 py-2 text-right">Khác biệt</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {diffRows.map((item) => (
                      <tr key={item.order} className={item.changed ? 'bg-amber-50/60' : ''}>
                        <td className="px-3 py-2 font-mono font-bold text-slate-500">#{item.order}</td>
                        <td className="px-3 py-2">
                          <p className="font-bold text-slate-900">{item.leftTitle}</p>
                          <p className="text-slate-500">{item.leftDetail}</p>
                        </td>
                        <td className="px-3 py-2">
                          <p className="font-bold text-slate-900">{item.rightTitle}</p>
                          <p className="text-slate-500">{item.rightDetail}</p>
                        </td>
                        <td className="px-3 py-2 text-right">
                          {item.changed ? (
                            <StatusBadge label="Thay đổi" tone="warning" />
                          ) : (
                            <StatusBadge label="Giữ nguyên" tone="neutral" />
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </section>
      )}

      <ConfirmModal
        open={Boolean(rollbackTarget)}
        title={`Rollback nội dung về phiên bản v${rollbackTarget?.versionNumber ?? ''}`}
        description={`Hệ thống sẽ archive bản v${activeVersion?.versionNumber ?? '—'} hiện tại và sao chép toàn bộ section, câu hỏi, đáp án của v${rollbackTarget?.versionNumber ?? ''} thành phiên bản mới nhất trên Neon DB.`}
        confirmLabel="Xác nhận Clone Rollback"
        tone="primary"
        busy={Boolean(rollbackTarget && busyVersionId === rollbackTarget.id)}
        requireReason={false}
        onCancel={() => setRollbackTarget(null)}
        onConfirm={(reason) => void handleConfirmRollback(reason)}
      />

      <ConfirmModal
        open={unpublishOpen}
        title="Gỡ xuất bản đề thi khỏi Website"
        description={`Phiên bản đang chạy v${activeVersion?.versionNumber ?? ''} sẽ chuyển sang trạng thái archived. Học viên đang làm dở bài thi vẫn tiếp tục nộp bài bình thường.`}
        confirmLabel="Gỡ xuất bản"
        tone="danger"
        busy={unpublishing}
        requireReason={true}
        reasonLabel="Lý do gỡ xuất bản (bắt buộc)"
        reasonPlaceholder="Ví dụ: Phát hiện lỗi audio Teil 3 hoặc cập nhật đáp án mới..."
        onCancel={() => setUnpublishOpen(false)}
        onConfirm={(reason) => void handleConfirmUnpublish(reason)}
      />

      <AuditHistoryDrawer
        open={auditOpen}
        title={`Lịch sử Audit · ${data.exam.slug}`}
        subtitle="Ghi nhận bất biến các lần publish, rollback và gỡ xuất bản."
        items={auditItems}
        onClose={() => setAuditOpen(false)}
      />
    </div>
  );
}
