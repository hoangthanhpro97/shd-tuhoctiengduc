'use client';

import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  ClipboardCheck,
  Clock3,
  Database,
  FileEdit,
  FileJson,
  History,
  Loader2,
  Plus,
  Rocket,
  Search,
  ShieldCheck,
  Sparkles,
  Trash2,
  XCircle,
} from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import type { AiCheckReport, ExamWorkflowStatus } from '../lib/exam-workflow';
import { hasPermission } from '../lib/permissions';
import { type AnyAdminRole } from '../lib/roles';
import type { AdminExamDraftRecord } from '../lib/server/exam-drafts-service';
import type { AdminExamCatalogSummary } from '../lib/server/exams-catalog-service';
import { ImportJsonModal } from './editor/ImportJsonModal';
import { MetricStrip, StatusBadge, type StatusTone } from './ui';
import { ConfirmModal } from './ui/ConfirmModal';

const WORKFLOW_BADGE: Record<
  ExamWorkflowStatus,
  { label: string; tone: StatusTone; step: number }
> = {
  draft: {
    label: '1. Nháp',
    tone: 'neutral',
    step: 1,
  },
  ai_checked: {
    label: '2. AI-Checked',
    tone: 'info',
    step: 2,
  },
  teacher_approved: {
    label: '3. Giảng viên duyệt',
    tone: 'warning',
    step: 3,
  },
  published: {
    label: '4. Đã xuất bản',
    tone: 'success',
    step: 4,
  },
};

export function ExamsCatalogClient({
  catalog,
  initialDrafts,
  userRole,
}: {
  catalog: AdminExamCatalogSummary;
  initialDrafts: AdminExamDraftRecord[];
  userRole: AnyAdminRole;
}) {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<'drafts' | 'catalog'>('drafts');
  const [drafts, setDrafts] = useState<AdminExamDraftRecord[]>(initialDrafts);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [expandedReportId, setExpandedReportId] = useState<string | null>(
    initialDrafts[0]?.id ?? null,
  );
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [query, setQuery] = useState('');
  const [providerFilter, setProviderFilter] = useState<'all' | 'ÖSD' | 'Goethe' | 'TELC'>('all');
  const [levelFilter, setLevelFilter] = useState<'all' | 'A1' | 'A2' | 'B1' | 'B2'>('all');
  const [storageFilter, setStorageFilter] = useState<'all' | 'Seeded DB' | 'JSON Fallback'>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'published' | 'archived_only' | 'json_fallback'>('all');
  const [catalogPage, setCatalogPage] = useState(1);
  const [rejectTarget, setRejectTarget] = useState<AdminExamDraftRecord | null>(null);

  const canApprove = hasPermission(userRole, 'exams:approve');
  const canPublish = hasPermission(userRole, 'exams:publish');
  const catalogPageSize = 15;

  const filteredCatalog = catalog.items.filter((exam) => {
    if (storageFilter !== 'all' && exam.storageStatus !== storageFilter) return false;
    if (statusFilter !== 'all' && exam.workflowStatus !== statusFilter) return false;
    if (levelFilter !== 'all' && exam.cefrLevel !== levelFilter) return false;
    if (providerFilter !== 'all') {
      const normalized = exam.providerFormat.toLowerCase();
      if (providerFilter === 'ÖSD' && !normalized.includes('ösd') && !normalized.includes('osd')) {
        return false;
      }
      if (providerFilter === 'Goethe' && !normalized.includes('goethe')) return false;
      if (providerFilter === 'TELC' && !normalized.includes('telc')) return false;
    }
    if (query.trim()) {
      const needle = query.trim().toLowerCase();
      return (
        exam.slug.toLowerCase().includes(needle) ||
        exam.examCode.toLowerCase().includes(needle) ||
        exam.title.toLowerCase().includes(needle) ||
        exam.providerFormat.toLowerCase().includes(needle)
      );
    }
    return true;
  });

  const totalCatalogPages = Math.max(1, Math.ceil(filteredCatalog.length / catalogPageSize));
  const safeCatalogPage = Math.min(catalogPage, totalCatalogPages);
  const pagedCatalog = filteredCatalog.slice(
    (safeCatalogPage - 1) * catalogPageSize,
    safeCatalogPage * catalogPageSize,
  );

  function updateDraftInState(updated: AdminExamDraftRecord) {
    setDrafts((prev) => prev.map((d) => (d.id === updated.id ? updated : d)));
  }

  async function handleAiCheck(draft: AdminExamDraftRecord) {
    setBusyId(draft.id);
    setNotice(null);
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/v1/exams/drafts/${draft.id}/ai-check`, {
        method: 'POST',
      });
      const data = (await res.json()) as {
        draft?: AdminExamDraftRecord;
        report?: AiCheckReport;
        detail?: string;
      };
      if (!res.ok || !data.draft) {
        setErrorMsg(data.detail ?? 'Không thể chạy kiểm định AI-Check.');
        return;
      }
      updateDraftInState(data.draft);
      setExpandedReportId(draft.id);
      if (data.report?.passed) {
        setNotice(
          `AI-Check đạt chuẩn (${data.report.warnings.length} cảnh báo). Bản nháp [${draft.title}] đã chuyển sang trạng thái AI-Checked.`,
        );
      } else {
        setErrorMsg(
          `AI-Check phát hiện ${data.report?.errors.length ?? 0} lỗi nghiêm trọng. Xem chi tiết bên dưới để chỉnh sửa.`,
        );
      }
    } catch {
      setErrorMsg('Lỗi kết nối khi chạy AI-Check.');
    } finally {
      setBusyId(null);
    }
  }

  async function handleApprove(draft: AdminExamDraftRecord) {
    const notes = window.prompt(
      `Nhập ghi chú duyệt học thuật cho đề "${draft.title}" (có thể bỏ trống):`,
      draft.reviewNotes ?? 'Đã rà soát đáp án, citation và giải thích SEO câu 1-2.',
    );
    if (notes === null) return;

    setBusyId(draft.id);
    setNotice(null);
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/v1/exams/drafts/${draft.id}/approve`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ reviewNotes: notes }),
      });
      const data = (await res.json()) as { draft?: AdminExamDraftRecord; detail?: string };
      if (!res.ok || !data.draft) {
        setErrorMsg(data.detail ?? 'Không thể phê duyệt bản nháp.');
        return;
      }
      updateDraftInState(data.draft);
      setNotice(`Giảng viên đã duyệt đề [${draft.title}]. Sẵn sàng để Quản trị viên xuất bản lên Web.`);
    } catch {
      setErrorMsg('Lỗi kết nối khi phê duyệt.');
    } finally {
      setBusyId(null);
    }
  }

  async function handlePublish(draft: AdminExamDraftRecord) {
    if (!canPublish) return;
    if (
      !window.confirm(
        `Xuất bản chính thức đề "${draft.title}" (${draft.slug}) lên hệ thống để học viên làm bài?`,
      )
    ) {
      return;
    }

    setBusyId(draft.id);
    setNotice(null);
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/v1/exams/drafts/${draft.id}/publish`, {
        method: 'POST',
      });
      const data = (await res.json()) as { draft?: AdminExamDraftRecord; detail?: string };
      if (!res.ok || !data.draft) {
        setErrorMsg(data.detail ?? 'Không thể xuất bản đề thi lên hệ thống.');
        return;
      }
      updateDraftInState(data.draft);
      setNotice(
        `Xuất bản thành công! Đề [${draft.title}] đã được ghi vào hệ thống thi thật (Mã đề: ${data.draft.publishedExamId}).`,
      );
      router.refresh();
    } catch {
      setErrorMsg('Lỗi mạng khi xuất bản đề thi.');
    } finally {
      setBusyId(null);
    }
  }

  async function handleDeleteDraft(draft: AdminExamDraftRecord) {
    if (!window.confirm(`Xóa bản nháp "${draft.title}" khỏi CMS?`)) return;

    setBusyId(draft.id);
    setNotice(null);
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/v1/exams/drafts/${draft.id}`, { method: 'DELETE' });
      const data = (await res.json()) as { detail?: string };
      if (!res.ok) {
        setErrorMsg(data.detail ?? 'Không thể xóa bản nháp.');
        return;
      }
      setDrafts((prev) => prev.filter((d) => d.id !== draft.id));
      setNotice(`Đã xóa bản nháp [${draft.title}].`);
    } catch {
      setErrorMsg('Lỗi kết nối khi xóa bản nháp.');
    } finally {
      setBusyId(null);
    }
  }

  async function handleRejectDraft(reason?: string) {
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
      updateDraftInState(data.draft);
      setNotice(`Đã từ chối bản nháp [${rejectTarget.title}] và trả về Nháp để biên soạn lại.`);
      setRejectTarget(null);
    } catch {
      setErrorMsg('Lỗi kết nối khi từ chối bản nháp.');
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#E5E7EB] pb-5">
        <div>
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-2xl font-semibold tracking-tight text-[#111827]">
              Quản lý đề thi &amp; Soạn đề No-Code B1/B2
            </h1>
            <span className="rounded-md border border-[#E5E7EB] bg-[#FAFAFA] px-2.5 py-0.5 text-xs font-medium text-[#6B7280] tabular-nums">
              {catalog.totalExams} đề vận hành
            </span>
          </div>
          <p className="mt-1 text-sm text-[#6B7280]">
            Luồng chuẩn: Nháp → AI-Checked → Giảng viên duyệt → Xuất bản lên Web.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/exams/reviews"
            className="inline-flex h-9 items-center gap-2 rounded-lg border border-[#E5E7EB] bg-white px-3.5 text-sm font-medium text-[#374151] transition-colors hover:bg-[#FAFAFA] hover:text-[#111827] whitespace-nowrap"
          >
            <ClipboardCheck className="h-4 w-4 text-[#6B7280]" aria-hidden="true" />
            <span>Hàng đợi kiểm duyệt</span>
          </Link>

          <button
            type="button"
            onClick={() => setImportModalOpen(true)}
            className="inline-flex h-9 items-center gap-2 rounded-lg border border-[#E5E7EB] bg-white px-3.5 text-sm font-medium text-[#374151] transition-colors hover:bg-[#FAFAFA] hover:text-[#111827] whitespace-nowrap"
          >
            <FileJson className="h-4 w-4 text-[#6B7280]" aria-hidden="true" />
            <span>Nhập từ tệp JSON</span>
          </button>

          <Link
            href="/exams/new"
            className="inline-flex h-9 items-center gap-2 rounded-lg bg-[#da2527] px-4 text-sm font-semibold text-white transition-colors hover:bg-[#b91c1c] whitespace-nowrap"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>Tạo đề thi mới</span>
          </Link>
        </div>
      </div>

      <MetricStrip
        colsClass="grid-cols-2 sm:grid-cols-4"
        items={[
          { label: 'Bản nháp biên soạn', value: drafts.length },
          { label: 'Đề đang vận hành', value: catalog.totalExams },
          {
            label: 'Lưu trên cơ sở dữ liệu',
            value: catalog.seededCount,
            tone: 'success',
          },
          {
            label: 'Chạy dữ liệu dự phòng',
            value: catalog.jsonFallbackCount,
            tone: 'warning',
          },
        ]}
      />

      {/* Underline Tabs */}
      <div className="flex flex-wrap gap-6 border-b border-[#E5E7EB]">
        <button
          type="button"
          onClick={() => setActiveTab('drafts')}
          className={`inline-flex items-center gap-2 border-b-2 pb-3 text-sm transition-colors ${
            activeTab === 'drafts'
              ? 'border-[#da2527] font-semibold text-[#111827]'
              : 'border-transparent font-medium text-[#6B7280] hover:text-[#111827]'
          }`}
        >
          <Sparkles className="h-4 w-4" aria-hidden="true" />
          <span className="tabular-nums">Bản soạn thảo &amp; Kiểm duyệt ({drafts.length})</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('catalog')}
          className={`inline-flex items-center gap-2 border-b-2 pb-3 text-sm transition-colors ${
            activeTab === 'catalog'
              ? 'border-[#da2527] font-semibold text-[#111827]'
              : 'border-transparent font-medium text-[#6B7280] hover:text-[#111827]'
          }`}
        >
          <Database className="h-4 w-4" aria-hidden="true" />
          <span className="tabular-nums">Danh mục {catalog.totalExams} đề đang vận hành</span>
        </button>
      </div>

      {notice && (
        <div className="flex items-start gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-800">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}
      {errorMsg && (
        <div className="flex items-start gap-2 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-semibold text-rose-800">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {activeTab === 'drafts' ? (
        <section className="space-y-4">
          {drafts.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center">
              <p className="text-base font-bold text-slate-800">Chưa có bản nháp đề thi nào</p>
              <p className="mt-1 text-sm text-slate-500">
                Nhấn &ldquo;Tạo đề thi mới&rdquo; để bắt đầu soạn đề B1 hoặc ÖSD B2 bằng trình soạn thảo trực quan.
              </p>
            </div>
          ) : (
            drafts.map((draft) => {
              const badge = WORKFLOW_BADGE[draft.workflowStatus];
              const isBusy = busyId === draft.id;
              const report = draft.aiCheckReport as AiCheckReport | undefined;
              const hasReport = Array.isArray(report?.checks) && report.checks.length > 0;
              const showReport = expandedReportId === draft.id && hasReport;

              return (
                <div
                  key={draft.id}
                  className="overflow-hidden rounded-lg border border-[#E5E7EB] bg-white"
                >
                  <div className="flex flex-wrap items-start justify-between gap-4 p-5">
                    <div className="space-y-2">
                      <div className="flex flex-wrap items-center gap-2.5">
                        <StatusBadge label={badge.label} tone={badge.tone} />
                        <span className="text-xs font-medium text-[#374151]">
                          {draft.providerFormat} · {draft.cefrLevel}
                        </span>
                        <span className="font-mono text-xs text-[#6B7280]">{draft.slug}</span>
                      </div>
                      <h2 className="text-base font-semibold text-[#111827]">{draft.title}</h2>
                      <div className="flex flex-wrap items-center gap-4 text-xs text-[#6B7280] tabular-nums">
                        <span>Tạo bởi: {draft.createdBy}</span>
                        <span>Cập nhật: {new Date(draft.updatedAt).toLocaleString('vi-VN')}</span>
                        {draft.approvedBy && (
                          <span className="font-medium text-[#374151]">
                            Duyệt bởi: {draft.approvedBy}
                          </span>
                        )}
                        {draft.publishedAt && (
                          <span className="font-medium text-emerald-700">
                            Xuất bản: {new Date(draft.publishedAt).toLocaleString('vi-VN')}
                          </span>
                        )}
                      </div>
                      {draft.reviewNotes && (
                        <p className="rounded-lg border border-amber-200 bg-amber-50/50 px-3 py-1.5 text-xs font-medium text-amber-900">
                          Ghi chú duyệt: {draft.reviewNotes}
                        </p>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <Link
                        href={`/exams/${draft.id}/edit`}
                        className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#E5E7EB] bg-white px-3 text-xs font-medium text-[#374151] hover:bg-[#FAFAFA] hover:text-[#111827] whitespace-nowrap"
                      >
                        <FileEdit className="h-3.5 w-3.5 text-[#6B7280]" aria-hidden="true" />
                        <span>
                          {draft.workflowStatus === 'published' ? 'Sửa / Cập nhật v+' : 'Chỉnh sửa'}
                        </span>
                      </Link>

                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleAiCheck(draft)}
                        className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#E5E7EB] bg-white px-3 text-xs font-medium text-[#374151] hover:bg-[#FAFAFA] hover:text-[#111827] disabled:opacity-45 whitespace-nowrap"
                      >
                        {isBusy ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin text-[#6B7280]" aria-hidden="true" />
                        ) : (
                          <Sparkles className="h-3.5 w-3.5 text-[#6B7280]" aria-hidden="true" />
                        )}
                        <span>AI-Check</span>
                      </button>

                      {canApprove && (
                        <button
                          type="button"
                          disabled={isBusy || draft.workflowStatus !== 'ai_checked'}
                          onClick={() => void handleApprove(draft)}
                          className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#E5E7EB] bg-white px-3 text-xs font-medium text-[#374151] hover:bg-[#FAFAFA] hover:text-[#111827] disabled:cursor-not-allowed disabled:opacity-40 whitespace-nowrap"
                        >
                          <ShieldCheck className="h-3.5 w-3.5 text-[#6B7280]" aria-hidden="true" />
                          <span>Duyệt học thuật</span>
                        </button>
                      )}

                      {canApprove && draft.workflowStatus !== 'published' && (
                        <button
                          type="button"
                          disabled={isBusy || (draft.workflowStatus !== 'ai_checked' && draft.workflowStatus !== 'teacher_approved')}
                          onClick={() => setRejectTarget(draft)}
                          className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#E5E7EB] bg-white px-3 text-xs font-medium text-rose-700 hover:border-rose-200 hover:bg-rose-50/50 disabled:cursor-not-allowed disabled:opacity-40 whitespace-nowrap"
                        >
                          <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Từ chối</span>
                        </button>
                      )}

                      {draft.publishedExamId && (
                        <Link
                          href={`/exams/${draft.publishedExamId}/versions`}
                          className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#E5E7EB] bg-white px-3 text-xs font-medium text-[#374151] hover:bg-[#FAFAFA] hover:text-[#111827] whitespace-nowrap"
                        >
                          <History className="h-3.5 w-3.5 text-[#6B7280]" aria-hidden="true" />
                          <span>Phiên bản</span>
                        </Link>
                      )}

                      {canPublish ? (
                        <button
                          type="button"
                          disabled={isBusy || draft.workflowStatus !== 'teacher_approved'}
                          onClick={() => void handlePublish(draft)}
                          className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#111827] px-3 text-xs font-semibold text-white hover:bg-[#1f2937] disabled:cursor-not-allowed disabled:opacity-40 whitespace-nowrap"
                        >
                          <Rocket className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Xuất bản lên Web</span>
                        </button>
                      ) : (
                        <span className="rounded-lg border border-[#E5E7EB] bg-[#FAFAFA] px-2.5 py-1.5 text-[11px] font-medium text-[#6B7280] whitespace-nowrap">
                          Chờ Quản trị viên xuất bản
                        </span>
                      )}

                      {(draft.workflowStatus !== 'published' || canPublish) && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleDeleteDraft(draft)}
                          className="inline-flex h-8 items-center rounded-lg border border-[#E5E7EB] bg-white px-2 text-[#6B7280] hover:border-rose-200 hover:bg-rose-50/50 hover:text-rose-700 disabled:opacity-40"
                          title="Xóa bản nháp"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>

                  {hasReport && (
                    <div className="border-t border-[#E5E7EB] bg-[#FAFAFA] px-5 py-3">
                      <button
                        type="button"
                        onClick={() => setExpandedReportId(showReport ? null : draft.id)}
                        className="text-xs font-medium text-[#374151] hover:text-[#111827]"
                      >
                        {showReport ? 'Ẩn báo cáo AI-Check ▲' : 'Xem chi tiết báo cáo AI-Check ▼'}
                        {report?.summary && (
                          <span className="ml-2 text-[11px] text-[#6B7280] tabular-nums">
                            ({report.summary.totalQuestions} câu · L: {report.summary.lesenPoints}đ / H:{' '}
                            {report.summary.hoerenPoints}đ · Điền từ: {report.summary.fillInBlankCount} ·
                            Nhiều lựa chọn: {report.summary.multipleSelectCount})
                          </span>
                        )}
                      </button>

                      {showReport && (
                        <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
                          {report!.checks.map((item) => (
                            <div
                              key={item.id}
                              className={`rounded-lg border px-3 py-2 text-xs ${
                                item.status === 'pass'
                                  ? 'border-emerald-200 bg-white text-emerald-900'
                                  : item.status === 'warning'
                                    ? 'border-amber-200 bg-white text-amber-900'
                                    : 'border-rose-200 bg-white text-rose-900'
                              }`}
                            >
                              <p className="font-semibold">{item.label}</p>
                              <p className="mt-0.5 text-[#374151]">{item.detail}</p>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </section>
      ) : (
        <>
          {/* Filters */}
          <section className="grid grid-cols-1 gap-3 rounded-lg border border-[#E5E7EB] bg-white p-4 sm:grid-cols-12">
            <div className="relative sm:col-span-4">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6B7280]" />
              <input
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setCatalogPage(1);
                }}
                placeholder="Tìm theo mã định danh, mã đề, tiêu đề..."
                className="h-9 w-full rounded-lg border border-[#E5E7EB] bg-white pl-9 pr-3 text-sm text-[#111827] outline-none focus:border-[#da2527]"
              />
            </div>
            <div className="sm:col-span-2">
              <select
                aria-label="Lọc chuẩn thi"
                value={providerFilter}
                onChange={(e) => {
                  setProviderFilter(e.target.value as 'all' | 'ÖSD' | 'Goethe' | 'TELC');
                  setCatalogPage(1);
                }}
                className="h-9 w-full rounded-lg border border-[#E5E7EB] bg-white px-3 text-sm font-medium text-[#374151] outline-none focus:border-[#da2527]"
              >
                <option value="all">Mọi chuẩn thi</option>
                <option value="ÖSD">ÖSD</option>
                <option value="Goethe">Goethe</option>
                <option value="TELC">TELC</option>
              </select>
            </div>
            <div className="sm:col-span-2">
              <select
                aria-label="Lọc cấp độ"
                value={levelFilter}
                onChange={(e) => {
                  setLevelFilter(e.target.value as 'all' | 'A1' | 'A2' | 'B1' | 'B2');
                  setCatalogPage(1);
                }}
                className="h-9 w-full rounded-lg border border-[#E5E7EB] bg-white px-3 text-sm font-medium text-[#374151] outline-none focus:border-[#da2527]"
              >
                <option value="all">Mọi cấp độ</option>
                <option value="A1">A1</option>
                <option value="A2">A2</option>
                <option value="B1">B1</option>
                <option value="B2">B2</option>
              </select>
            </div>
            <div className="sm:col-span-2">
              <select
                aria-label="Lọc trạng thái lưu trữ"
                value={storageFilter}
                onChange={(e) => {
                  setStorageFilter(e.target.value as 'all' | 'Seeded DB' | 'JSON Fallback');
                  setCatalogPage(1);
                }}
                className="h-9 w-full rounded-lg border border-[#E5E7EB] bg-white px-3 text-sm font-medium text-[#374151] outline-none focus:border-[#da2527]"
              >
                <option value="all">Mọi nguồn đề</option>
                <option value="Seeded DB">Cơ sở dữ liệu ({catalog.seededCount})</option>
                <option value="JSON Fallback">Dự phòng tĩnh ({catalog.jsonFallbackCount})</option>
              </select>
            </div>
            <div className="sm:col-span-2">
              <select
                aria-label="Lọc trạng thái xuất bản"
                value={statusFilter}
                onChange={(e) => {
                  setStatusFilter(e.target.value as 'all' | 'published' | 'archived_only' | 'json_fallback');
                  setCatalogPage(1);
                }}
                className="h-9 w-full rounded-lg border border-[#E5E7EB] bg-white px-3 text-sm font-medium text-[#374151] outline-none focus:border-[#da2527]"
              >
                <option value="all">Mọi trạng thái</option>
                <option value="published">Đang xuất bản</option>
                <option value="archived_only">Đã gỡ / Lưu trữ</option>
                <option value="json_fallback">Dự phòng tĩnh</option>
              </select>
            </div>
          </section>

          {/* Catalog Table */}
          <section className="overflow-hidden rounded-lg border border-[#E5E7EB] bg-white">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[860px] text-left text-sm">
                <thead>
                  <tr className="border-b border-[#E5E7EB] bg-[#FAFAFA] text-[11px] font-semibold uppercase tracking-wider text-[#6B7280]">
                    <th className="px-4 py-3">Bộ đề</th>
                    <th className="px-4 py-3">Chuẩn thi</th>
                    <th className="px-4 py-3">Cấp độ</th>
                    <th className="px-4 py-3">Số câu (Lesen / Hören)</th>
                    <th className="px-4 py-3">Thời lượng</th>
                    <th className="px-4 py-3">Nguồn &amp; Phiên bản</th>
                    <th className="px-4 py-3 text-right">Thao tác</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5E7EB]">
                  {pagedCatalog.map((exam) => (
                    <tr key={exam.slug} className="hover:bg-[#FAFAFA]">
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2.5">
                          <BookOpen className="h-4 w-4 shrink-0 text-[#6B7280]" aria-hidden="true" />
                          <div>
                            <p className="font-semibold text-[#111827]">{exam.title}</p>
                            <p className="font-mono text-xs text-[#6B7280]">{exam.slug}</p>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3 font-medium text-[#374151]">{exam.providerFormat}</td>
                      <td className="px-4 py-3">
                        <span className="rounded-md border border-[#E5E7EB] bg-[#FAFAFA] px-2 py-0.5 text-xs font-semibold text-[#111827]">
                          {exam.cefrLevel}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-xs text-[#374151] tabular-nums">
                        <strong className="font-semibold text-[#111827]">{exam.totalQuestions} câu</strong> (L: {exam.lesenCount} · H:{' '}
                        {exam.hoerenCount})
                      </td>
                      <td className="px-4 py-3 text-xs text-[#6B7280] tabular-nums">
                        <span className="inline-flex items-center gap-1 whitespace-nowrap">
                          <Clock3 className="h-3.5 w-3.5 text-[#6B7280]" aria-hidden="true" />
                          <span>{exam.durationMinutes} phút</span>
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {exam.storageStatus === 'Seeded DB' ? (
                            <StatusBadge
                              label={`CSDL${exam.publishedVersionNumber ? ` · v${exam.publishedVersionNumber}` : ''}`}
                              tone="success"
                            />
                          ) : (
                            <StatusBadge label="Dự phòng tĩnh" tone="warning" />
                          )}
                          {exam.workflowStatus === 'archived_only' && (
                            <StatusBadge label="Đã gỡ" tone="neutral" />
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right">
                        {exam.id ? (
                          <Link
                            href={`/exams/${exam.id}/versions`}
                            className="inline-flex h-8 items-center gap-1 rounded-lg border border-[#E5E7EB] bg-white px-2.5 text-xs font-medium text-[#374151] hover:bg-[#FAFAFA] hover:text-[#111827] whitespace-nowrap"
                          >
                            <History className="h-3.5 w-3.5 text-[#6B7280]" aria-hidden="true" />
                            <span className="tabular-nums">Phiên bản ({exam.versionCount})</span>
                          </Link>
                        ) : (
                          <span className="text-xs text-[#6B7280]">Chưa lưu CSDL</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E5E7EB] bg-[#FAFAFA] px-4 py-3 text-xs text-[#6B7280] tabular-nums">
              <span>
                Hiển thị <strong className="font-semibold text-[#111827]">{pagedCatalog.length}</strong> /{' '}
                <strong className="font-semibold text-[#111827]">{filteredCatalog.length}</strong> đề lọc (Trang{' '}
                <strong className="font-semibold text-[#111827]">{safeCatalogPage}</strong> /{' '}
                <strong className="font-semibold text-[#111827]">{totalCatalogPages}</strong>)
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={safeCatalogPage <= 1}
                  onClick={() => setCatalogPage((p) => Math.max(1, p - 1))}
                  className="rounded-lg border border-[#E5E7EB] bg-white px-3 py-1 font-medium text-[#374151] hover:bg-[#FAFAFA] disabled:opacity-40"
                >
                  Trang trước
                </button>
                <button
                  type="button"
                  disabled={safeCatalogPage >= totalCatalogPages}
                  onClick={() => setCatalogPage((p) => Math.min(totalCatalogPages, p + 1))}
                  className="rounded-lg border border-[#E5E7EB] bg-white px-3 py-1 font-medium text-[#374151] hover:bg-[#FAFAFA] disabled:opacity-40"
                >
                  Trang sau
                </button>
              </div>
            </div>
          </section>
        </>
      )}
      {canPublish && activeTab === 'catalog' && <div className="hidden" />}

      <ConfirmModal
        open={Boolean(rejectTarget)}
        title="Từ chối duyệt bản nháp đề thi"
        description={`Bản nháp "${rejectTarget?.title ?? ''}" sẽ chuyển về trạng thái 1. Nháp và xóa dấu duyệt giảng viên để biên soạn lại.`}
        confirmLabel="Xác nhận từ chối"
        tone="danger"
        busy={Boolean(rejectTarget && busyId === rejectTarget.id)}
        requireReason={true}
        reasonLabel="Lý do từ chối (bắt buộc)"
        reasonPlaceholder="Ví dụ: Câu 14 thiếu citation đáp án hoặc audio Hören Teil 2 bị rè..."
        onCancel={() => setRejectTarget(null)}
        onConfirm={(reason) => void handleRejectDraft(reason)}
      />

      <ImportJsonModal
        isOpen={importModalOpen}
        onClose={() => setImportModalOpen(false)}
        onImported={(created) => {
          setDrafts((prev) => [created, ...prev]);
        }}
      />
    </div>
  );
}
