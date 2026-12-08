'use client';

import {
  CheckCircle2,
  Eye,
  FileEdit,
  History,
  Rocket,
  ShieldCheck,
  Sparkles,
  XCircle,
} from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMemo, useState } from 'react';
import type { AiCheckReport, ExamWorkflowStatus } from '../lib/exam-workflow';
import { hasPermission } from '../lib/permissions';
import type { AdminAuditRecord } from '../lib/server/audit';
import type { AnyAdminRole } from '../lib/roles';
import type { AdminExamDraftRecord } from '../lib/server/exam-drafts-service';
import {
  AuditHistoryDrawer,
  type AuditHistoryItem,
  ConfirmModal,
  DataTable,
  type DataTableColumn,
  ErrorBanner,
  FilterBar,
  StatusBadge,
  type StatusTone,
} from './ui';

const WORKFLOW_STATUS_META: Record<
  ExamWorkflowStatus,
  { label: string; tone: StatusTone }
> = {
  draft: { label: '1. Nháp / Cần sửa', tone: 'neutral' },
  ai_checked: { label: '2. AI-Checked', tone: 'info' },
  teacher_approved: { label: '3. Giảng viên duyệt', tone: 'warning' },
  published: { label: '4. Đã xuất bản', tone: 'success' },
};

function summarizePayloadSections(payload: Record<string, unknown>) {
  const sections = Array.isArray(payload.sections)
    ? (payload.sections as Array<Record<string, unknown>>)
    : [];
  let totalQuestions = 0;
  const labels: string[] = [];
  for (const sec of sections) {
    const parts = Array.isArray(sec.parts) ? (sec.parts as Array<Record<string, unknown>>) : null;
    const count = parts
      ? parts.reduce(
          (acc, p) => acc + (Array.isArray(p.questions) ? p.questions.length : 0),
          0,
        )
      : Array.isArray(sec.questions)
        ? sec.questions.length
        : 0;
    totalQuestions += count;
    labels.push(`${String(sec.skill ?? '')}: ${String(sec.title ?? sec.sectionId ?? '')} (${count} câu)`);
  }
  return { sectionCount: sections.length, totalQuestions, labels };
}

export function ExamReviewsClient({
  initialDrafts,
  initialAuditLogs,
  userRole,
}: {
  initialDrafts: AdminExamDraftRecord[];
  initialAuditLogs: AdminAuditRecord[];
  userRole: AnyAdminRole;
}) {
  const router = useRouter();
  const [drafts, setDrafts] = useState<AdminExamDraftRecord[]>(initialDrafts);
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | ExamWorkflowStatus | 'rejected_notes'>('all');
  const [levelFilter, setLevelFilter] = useState<'all' | 'A1' | 'A2' | 'B1' | 'B2'>('all');
  const [providerFilter, setProviderFilter] = useState<'all' | 'ÖSD' | 'Goethe' | 'TELC'>('all');
  const [page, setPage] = useState(1);

  const [busyId, setBusyId] = useState<string | null>(null);
  const [previewDraftId, setPreviewDraftId] = useState<string | null>(null);
  const [approveTarget, setApproveTarget] = useState<AdminExamDraftRecord | null>(null);
  const [rejectTarget, setRejectTarget] = useState<AdminExamDraftRecord | null>(null);
  const [publishTarget, setPublishTarget] = useState<AdminExamDraftRecord | null>(null);
  const [auditOpen, setAuditOpen] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const canEdit = hasPermission(userRole, 'exams:edit');
  const canApprove = hasPermission(userRole, 'exams:approve');
  const canPublish = hasPermission(userRole, 'exams:publish');
  const pageSize = 12;

  const stats = useMemo(() => {
    return {
      total: drafts.length,
      draft: drafts.filter((d) => d.workflowStatus === 'draft').length,
      aiChecked: drafts.filter((d) => d.workflowStatus === 'ai_checked').length,
      teacherApproved: drafts.filter((d) => d.workflowStatus === 'teacher_approved').length,
      published: drafts.filter((d) => d.workflowStatus === 'published').length,
    };
  }, [drafts]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return drafts.filter((d) => {
      if (statusFilter === 'rejected_notes') {
        if (d.workflowStatus !== 'draft' || !d.reviewNotes) return false;
      } else if (statusFilter !== 'all' && d.workflowStatus !== statusFilter) {
        return false;
      }
      if (levelFilter !== 'all' && d.cefrLevel !== levelFilter) return false;
      if (providerFilter !== 'all' && d.providerFormat !== providerFilter) return false;
      if (q) {
        return (
          d.title.toLowerCase().includes(q) ||
          d.slug.toLowerCase().includes(q) ||
          d.examCode.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [drafts, query, statusFilter, levelFilter, providerFilter]);

  const pagedRows = useMemo(() => {
    const start = (page - 1) * pageSize;
    return filtered.slice(start, start + pageSize);
  }, [filtered, page]);

  const previewDraft = drafts.find((d) => d.id === previewDraftId) ?? null;
  const auditItems: AuditHistoryItem[] = useMemo(
    () =>
      initialAuditLogs.map((log) => ({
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
            : typeof log.metadata?.examCode === 'string'
              ? `Mã đề: ${log.metadata.examCode}`
              : null,
      })),
    [initialAuditLogs],
  );

  function updateDraftInList(updated: AdminExamDraftRecord) {
    setDrafts((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
  }

  async function handleAiCheck(draft: AdminExamDraftRecord) {
    setBusyId(draft.id);
    setNotice(null);
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/v1/exams/drafts/${draft.id}/ai-check`, { method: 'POST' });
      const data = (await res.json()) as {
        draft?: AdminExamDraftRecord;
        report?: AiCheckReport;
        detail?: string;
      };
      if (!res.ok || !data.draft) {
        setErrorMsg(data.detail ?? 'Không thể chạy AI-Check bản nháp.');
        return;
      }
      updateDraftInList(data.draft);
      setPreviewDraftId(draft.id);
      if (data.report?.passed) {
        setNotice(`AI-Check đạt chuẩn cho "${draft.title}". Sẵn sàng Giảng viên duyệt.`);
      } else {
        setErrorMsg(
          `AI-Check phát hiện ${data.report?.errors.length ?? 0} lỗi kỹ thuật cho "${draft.title}".`,
        );
      }
    } catch {
      setErrorMsg('Lỗi mạng khi chạy kiểm định AI-Check.');
    } finally {
      setBusyId(null);
    }
  }

  async function handleApprove(notes?: string) {
    if (!approveTarget) return;
    setBusyId(approveTarget.id);
    setNotice(null);
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/v1/exams/drafts/${approveTarget.id}/approve`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          ...(notes?.trim() ? { reviewNotes: notes.trim() } : {}),
        }),
      });
      const data = (await res.json()) as { draft?: AdminExamDraftRecord; detail?: string };
      if (!res.ok || !data.draft) {
        setErrorMsg(data.detail ?? 'Không thể duyệt bản nháp.');
        return;
      }
      updateDraftInList(data.draft);
      setNotice(`Đã phê duyệt học thuật cho "${approveTarget.title}". Chờ Quản trị viên Publish.`);
      setApproveTarget(null);
      router.refresh();
    } catch {
      setErrorMsg('Lỗi mạng khi phê duyệt bản nháp.');
    } finally {
      setBusyId(null);
    }
  }

  async function handleReject(reason?: string) {
    if (!rejectTarget) return;
    const cleanReason = reason?.trim() ?? '';
    if (!cleanReason) return;
    setBusyId(rejectTarget.id);
    setNotice(null);
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/v1/exams/drafts/${rejectTarget.id}/reject`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ reason: cleanReason }),
      });
      const data = (await res.json()) as { draft?: AdminExamDraftRecord; detail?: string };
      if (!res.ok || !data.draft) {
        setErrorMsg(data.detail ?? 'Không thể từ chối bản nháp.');
        return;
      }
      updateDraftInList(data.draft);
      setNotice(`Đã từ chối "${rejectTarget.title}" và ghi lý do vào content_reviews.`);
      setRejectTarget(null);
      router.refresh();
    } catch {
      setErrorMsg('Lỗi mạng khi từ chối bản nháp.');
    } finally {
      setBusyId(null);
    }
  }

  async function handlePublish() {
    if (!publishTarget || !canPublish) return;
    setBusyId(publishTarget.id);
    setNotice(null);
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/v1/exams/drafts/${publishTarget.id}/publish`, {
        method: 'POST',
      });
      const data = (await res.json()) as { draft?: AdminExamDraftRecord; detail?: string };
      if (!res.ok || !data.draft) {
        setErrorMsg(data.detail ?? 'Không thể xuất bản bản nháp lên Web.');
        return;
      }
      updateDraftInList(data.draft);
      setNotice(`Xuất bản thành công "${publishTarget.title}" lên hệ thống Web Tự Học!`);
      setPublishTarget(null);
      router.refresh();
    } catch {
      setErrorMsg('Lỗi mạng khi xuất bản đề thi.');
    } finally {
      setBusyId(null);
    }
  }

  const columns: DataTableColumn<AdminExamDraftRecord>[] = [
    {
      key: 'title',
      header: 'Đề thi & Slug',
      render: (row) => (
        <div className="space-y-1">
          <p className="font-bold text-slate-900">{row.title}</p>
          <p className="font-mono text-xs text-slate-500">
            {row.slug} · {row.providerFormat} · {row.cefrLevel}
          </p>
          {row.reviewNotes && (
            <p className="text-xs font-medium text-amber-800">
              Ghi chú: {row.reviewNotes}
            </p>
          )}
        </div>
      ),
    },
    {
      key: 'status',
      header: 'Bước duyệt',
      render: (row) => {
        const meta = WORKFLOW_STATUS_META[row.workflowStatus];
        return (
          <div className="space-y-1">
            <StatusBadge label={meta.label} tone={meta.tone} dot />
            {row.approvedBy && (
              <p className="text-[11px] text-slate-500">Duyệt: {row.approvedBy}</p>
            )}
          </div>
        );
      },
    },
    {
      key: 'updated',
      header: 'Cập nhật cuối',
      render: (row) => (
        <div className="text-xs text-slate-600">
          <p>{new Date(row.updatedAt).toLocaleString('vi-VN')}</p>
          <p className="text-slate-400">{row.updatedBy}</p>
        </div>
      ),
    },
    {
      key: 'actions',
      header: 'Thao tác Kiểm duyệt',
      align: 'right',
      render: (row) => {
        const isBusy = busyId === row.id;
        return (
          <div className="flex flex-wrap items-center justify-end gap-1.5">
            <button
              type="button"
              onClick={() => setPreviewDraftId(previewDraftId === row.id ? null : row.id)}
              className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
            >
              <Eye className="h-3.5 w-3.5" />
              <span>Xem nhanh</span>
            </button>

            <Link
              href={`/exams/${row.id}/edit`}
              className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
            >
              <FileEdit className="h-3.5 w-3.5" />
              <span>Sửa</span>
            </Link>

            {canEdit && (
              <button
                type="button"
                disabled={isBusy}
                onClick={() => void handleAiCheck(row)}
                className="inline-flex items-center gap-1 rounded-xl border border-sky-200 bg-sky-50 px-2.5 py-1.5 text-xs font-bold text-sky-800 hover:bg-sky-100 disabled:opacity-40"
              >
                <Sparkles className="h-3.5 w-3.5" />
                <span>AI-Check</span>
              </button>
            )}

            {canApprove && (
              <>
                <button
                  type="button"
                  disabled={isBusy || row.workflowStatus !== 'ai_checked'}
                  onClick={() => setApproveTarget(row)}
                  className="inline-flex items-center gap-1 rounded-xl border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-xs font-bold text-amber-800 hover:bg-amber-100 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <ShieldCheck className="h-3.5 w-3.5" />
                  <span>Duyệt</span>
                </button>
                <button
                  type="button"
                  disabled={
                    isBusy ||
                    (row.workflowStatus !== 'ai_checked' && row.workflowStatus !== 'teacher_approved')
                  }
                  onClick={() => setRejectTarget(row)}
                  className="inline-flex items-center gap-1 rounded-xl border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-bold text-rose-700 hover:bg-rose-100 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <XCircle className="h-3.5 w-3.5" />
                  <span>Từ chối</span>
                </button>
              </>
            )}

            {canPublish && (
              <button
                type="button"
                disabled={isBusy || row.workflowStatus !== 'teacher_approved'}
                onClick={() => setPublishTarget(row)}
                className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 px-2.5 py-1.5 text-xs font-bold text-white hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <Rocket className="h-3.5 w-3.5" />
                <span>Publish</span>
              </button>
            )}
          </div>
        );
      },
    },
  ];

  const previewSummary = previewDraft ? summarizePayloadSections(previewDraft.payload) : null;
  const previewReport = previewDraft?.aiCheckReport as AiCheckReport | undefined;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-[#da2527]">
            M04 · Hàng đợi Kiểm duyệt 4 bước &amp; 4 mắt
          </p>
          <h1 className="mt-1 text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">
            Kiểm duyệt &amp; Xuất bản Đề thi
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Mọi bản nháp cần qua: <strong>AI-Check kỹ thuật → Giảng viên Duyệt / Từ chối → Admin Publish</strong>.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setAuditOpen(true)}
            className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-bold text-slate-800 hover:bg-slate-50"
          >
            <History className="h-4 w-4 text-[#da2527]" />
            <span>Audit Log ({auditItems.length})</span>
          </button>
          <Link
            href="/exams"
            className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-bold text-slate-800 hover:bg-slate-50"
          >
            <span>Về Ngân hàng Đề</span>
          </Link>
        </div>
      </div>

      {/* Queue Stats */}
      <section className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          <p className="text-xs font-bold text-slate-500">Tổng bản nháp</p>
          <p className="mt-1 text-2xl font-black text-slate-900">{stats.total}</p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          <p className="text-xs font-bold text-slate-500">1. Nháp / Cần sửa</p>
          <p className="mt-1 text-2xl font-black text-slate-700">{stats.draft}</p>
        </div>
        <div className="rounded-2xl border border-sky-200 bg-sky-50/40 p-4 shadow-xs">
          <p className="text-xs font-bold text-sky-700">2. Chờ Giảng viên duyệt</p>
          <p className="mt-1 text-2xl font-black text-sky-800">{stats.aiChecked}</p>
        </div>
        <div className="rounded-2xl border border-amber-200 bg-amber-50/40 p-4 shadow-xs">
          <p className="text-xs font-bold text-amber-800">3. Chờ Admin Publish</p>
          <p className="mt-1 text-2xl font-black text-amber-900">{stats.teacherApproved}</p>
        </div>
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50/40 p-4 shadow-xs">
          <p className="text-xs font-bold text-emerald-700">4. Đã xuất bản</p>
          <p className="mt-1 text-2xl font-black text-emerald-800">{stats.published}</p>
        </div>
      </section>

      <FilterBar
        searchValue={query}
        onSearchChange={(val) => {
          setQuery(val);
          setPage(1);
        }}
        searchPlaceholder="Tìm tiêu đề, slug, mã đề..."
        filters={[
          {
            key: 'status',
            label: 'Lọc bước duyệt',
            value: statusFilter,
            onChange: (val) => {
              setStatusFilter(val as typeof statusFilter);
              setPage(1);
            },
            options: [
              { value: 'all', label: 'Mọi bước duyệt' },
              { value: 'ai_checked', label: '2. Chờ Giảng viên (AI-Checked)' },
              { value: 'teacher_approved', label: '3. Chờ Admin Publish' },
              { value: 'draft', label: '1. Đang soạn Nháp' },
              { value: 'rejected_notes', label: 'Bị từ chối / Có ghi chú' },
              { value: 'published', label: '4. Đã xuất bản' },
            ],
          },
          {
            key: 'provider',
            label: 'Lọc chuẩn thi',
            value: providerFilter,
            onChange: (val) => {
              setProviderFilter(val as typeof providerFilter);
              setPage(1);
            },
            options: [
              { value: 'all', label: 'Mọi chuẩn thi' },
              { value: 'ÖSD', label: 'ÖSD' },
              { value: 'Goethe', label: 'Goethe' },
              { value: 'TELC', label: 'TELC' },
            ],
          },
          {
            key: 'level',
            label: 'Lọc cấp độ',
            value: levelFilter,
            onChange: (val) => {
              setLevelFilter(val as typeof levelFilter);
              setPage(1);
            },
            options: [
              { value: 'all', label: 'Mọi cấp độ' },
              { value: 'A1', label: 'A1' },
              { value: 'A2', label: 'A2' },
              { value: 'B1', label: 'B1' },
              { value: 'B2', label: 'B2' },
            ],
          },
        ]}
        onReset={() => {
          setQuery('');
          setStatusFilter('all');
          setLevelFilter('all');
          setProviderFilter('all');
          setPage(1);
        }}
      />

      {notice && (
        <div className="flex items-start gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-800">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}
      {errorMsg && <ErrorBanner message={errorMsg} />}

      <DataTable
        columns={columns}
        rows={pagedRows}
        rowKey={(row) => row.id}
        emptyTitle="Chưa có bản nháp nào khớp bộ lọc"
        emptyDescription="Tạo bản nháp mới tại Ngân hàng Đề hoặc nới lỏng bộ lọc trạng thái."
        pagination={{
          page,
          pageSize,
          total: filtered.length,
          onPageChange: setPage,
        }}
      />

      {previewDraft && previewSummary && (
        <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Xem nhanh Nội dung &amp; Kết quả Kiểm định
              </p>
              <h2 className="text-base font-extrabold text-slate-900">
                {previewDraft.title} ({previewSummary.sectionCount} phần ·{' '}
                {previewSummary.totalQuestions} câu)
              </h2>
            </div>
            <div className="flex items-center gap-2">
              {previewDraft.publishedExamId && (
                <Link
                  href={`/exams/${previewDraft.publishedExamId}/versions`}
                  className="rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
                >
                  Xem các phiên bản đã Publish
                </Link>
              )}
              <button
                type="button"
                onClick={() => setPreviewDraftId(null)}
                className="rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-bold text-slate-600 hover:bg-slate-50"
              >
                Đóng
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50/60 p-4 text-xs">
              <p className="font-extrabold text-slate-800">Danh sách Phần thi:</p>
              <ul className="list-disc space-y-1 pl-4 text-slate-700">
                {previewSummary.labels.map((label, idx) => (
                  <li key={`${previewDraft.id}-sec-${idx}`}>{label}</li>
                ))}
              </ul>
            </div>

            <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50/60 p-4 text-xs">
              <p className="font-extrabold text-slate-800">Báo cáo AI-Check gần nhất:</p>
              {Array.isArray(previewReport?.checks) && previewReport.checks.length > 0 ? (
                <div className="space-y-2">
                  {previewReport.checks.map((item) => (
                    <div
                      key={item.id}
                      className={`rounded-lg border px-3 py-2 ${
                        item.status === 'pass'
                          ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                          : item.status === 'warning'
                            ? 'border-amber-200 bg-amber-50 text-amber-900'
                            : 'border-rose-200 bg-rose-50 text-rose-900'
                      }`}
                    >
                      <p className="font-bold">{item.label}</p>
                      <p className="mt-0.5">{item.detail}</p>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-slate-500">Chưa chạy kiểm định AI-Check.</p>
              )}
            </div>
          </div>
        </section>
      )}

      <ConfirmModal
        open={Boolean(approveTarget)}
        title="Phê duyệt học thuật bản nháp"
        description={`Xác nhận đề "${approveTarget?.title ?? ''}" đạt chuẩn học thuật để Quản trị viên xuất bản lên Web.`}
        confirmLabel="Xác nhận duyệt"
        tone="primary"
        busy={Boolean(approveTarget && busyId === approveTarget.id)}
        requireReason={false}
        onCancel={() => setApproveTarget(null)}
        onConfirm={(notes) => void handleApprove(notes)}
      />

      <ConfirmModal
        open={Boolean(rejectTarget)}
        title="Từ chối duyệt bản nháp"
        description={`Trả đề "${rejectTarget?.title ?? ''}" về trạng thái 1. Nháp và ghi nhận lý do vào content_reviews.`}
        confirmLabel="Xác nhận từ chối"
        tone="danger"
        busy={Boolean(rejectTarget && busyId === rejectTarget.id)}
        requireReason={true}
        reasonLabel="Lý do từ chối (bắt buộc)"
        reasonPlaceholder="Ví dụ: Cần bổ sung giải thích câu 1–2 hoặc kiểm tra lại file audio..."
        onCancel={() => setRejectTarget(null)}
        onConfirm={(reason) => void handleReject(reason)}
      />

      <ConfirmModal
        open={Boolean(publishTarget)}
        title="Xuất bản chính thức lên Web"
        description={`Đề "${publishTarget?.title ?? ''}" sẽ tạo phiên bản published mới trên Neon DB và tự động archive bản cũ (nếu có).`}
        confirmLabel="Publish ngay"
        tone="primary"
        busy={Boolean(publishTarget && busyId === publishTarget.id)}
        requireReason={false}
        onCancel={() => setPublishTarget(null)}
        onConfirm={() => void handlePublish()}
      />

      <AuditHistoryDrawer
        open={auditOpen}
        title="Lịch sử Kiểm duyệt & Xuất bản Đề"
        subtitle="Ghi nhận thao tác AI-Check, Approve, Reject, Publish và Rollback."
        items={auditItems}
        onClose={() => setAuditOpen(false)}
      />
    </div>
  );
}
