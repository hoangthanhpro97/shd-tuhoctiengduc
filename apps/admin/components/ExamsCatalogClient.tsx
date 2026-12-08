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
import { ConfirmModal } from './ui/ConfirmModal';

const WORKFLOW_BADGE: Record<
  ExamWorkflowStatus,
  { label: string; className: string; step: number }
> = {
  draft: {
    label: '1. Nháp',
    className: 'bg-slate-100 text-slate-700 ring-slate-200',
    step: 1,
  },
  ai_checked: {
    label: '2. AI-Checked',
    className: 'bg-sky-50 text-sky-700 ring-sky-200',
    step: 2,
  },
  teacher_approved: {
    label: '3. Giảng viên duyệt',
    className: 'bg-amber-50 text-amber-800 ring-amber-200',
    step: 3,
  },
  published: {
    label: '4. Đã xuất bản',
    className: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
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
        `Xuất bản thành công! Đề [${draft.title}] đã được ghi vào hệ thống thi thật (exam_id: ${data.draft.publishedExamId}).`,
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
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-[#da2527]">
            CMS Ngân hàng Đề &amp; Kiểm duyệt 4 bước
          </p>
          <h1 className="mt-1 text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">
            Quản lý đề thi &amp; Soạn đề No-Code B1/B2
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Luồng chuẩn: <span className="font-bold">Nháp → AI-Checked → Giảng viên duyệt → Xuất bản lên Web</span>.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/exams/reviews"
            className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-bold text-slate-800 shadow-xs transition-colors hover:border-[#da2527] hover:text-[#da2527]"
          >
            <ClipboardCheck className="h-4 w-4 text-[#da2527]" />
            <span>Hàng đợi kiểm duyệt</span>
          </Link>

          <button
            type="button"
            onClick={() => setImportModalOpen(true)}
            className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-bold text-slate-800 shadow-xs transition-colors hover:border-[#da2527] hover:text-[#da2527]"
          >
            <FileJson className="h-4 w-4 text-[#da2527]" />
            <span>Nhập từ tệp JSON</span>
          </button>

          <Link
            href="/exams/new"
            className="inline-flex items-center gap-2 rounded-xl bg-[#da2527] px-4 py-2.5 text-sm font-bold text-white shadow-xs transition-colors hover:bg-[#b91c1c]"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>Tạo đề thi mới</span>
          </Link>
        </div>
      </div>

      {/* Summary Cards */}
      <section className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          <p className="text-xs font-bold text-slate-500">Bản nháp CMS</p>
          <p className="mt-1.5 text-2xl font-black text-slate-900">{drafts.length}</p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          <p className="text-xs font-bold text-slate-500">Đề đang vận hành</p>
          <p className="mt-1.5 text-2xl font-black text-slate-900">{catalog.totalExams}</p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          <p className="text-xs font-bold text-slate-500">Lưu trên cơ sở dữ liệu</p>
          <p className="mt-1.5 text-2xl font-black text-emerald-700">{catalog.seededCount}</p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          <p className="text-xs font-bold text-slate-500">Chạy JSON Fallback</p>
          <p className="mt-1.5 text-2xl font-black text-amber-700">{catalog.jsonFallbackCount}</p>
        </div>
      </section>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3">
        <button
          type="button"
          onClick={() => setActiveTab('drafts')}
          className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-bold transition-all ${
            activeTab === 'drafts'
              ? 'bg-[#da2527] text-white shadow-xs'
              : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
          }`}
        >
          <Sparkles className="h-4 w-4" />
          <span>Bản soạn thảo &amp; Kiểm duyệt CMS ({drafts.length})</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('catalog')}
          className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-bold transition-all ${
            activeTab === 'catalog'
              ? 'bg-[#da2527] text-white shadow-xs'
              : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
          }`}
        >
          <Database className="h-4 w-4" />
          <span>Danh mục {catalog.totalExams} đề đang vận hành</span>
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
                  className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs"
                >
                  <div className="flex flex-wrap items-start justify-between gap-4 p-5">
                    <div className="space-y-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-extrabold ring-1 ${badge.className}`}
                        >
                          {badge.label}
                        </span>
                        <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-bold text-slate-700">
                          {draft.providerFormat} · {draft.cefrLevel}
                        </span>
                        <span className="font-mono text-xs text-slate-500">{draft.slug}</span>
                      </div>
                      <h2 className="text-lg font-extrabold text-slate-900">{draft.title}</h2>
                      <div className="flex flex-wrap items-center gap-4 text-xs text-slate-500">
                        <span>Tạo bởi: {draft.createdBy}</span>
                        <span>Cập nhật: {new Date(draft.updatedAt).toLocaleString('vi-VN')}</span>
                        {draft.approvedBy && (
                          <span className="font-semibold text-amber-700">
                            Duyệt bởi: {draft.approvedBy}
                          </span>
                        )}
                        {draft.publishedAt && (
                          <span className="font-semibold text-emerald-700">
                            Xuất bản: {new Date(draft.publishedAt).toLocaleString('vi-VN')}
                          </span>
                        )}
                      </div>
                      {draft.reviewNotes && (
                        <p className="rounded-xl bg-amber-50/80 px-3 py-1.5 text-xs font-medium text-amber-900 ring-1 ring-amber-200/70">
                          Ghi chú duyệt: {draft.reviewNotes}
                        </p>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <Link
                        href={`/exams/${draft.id}/edit`}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
                      >
                        <FileEdit className="h-3.5 w-3.5" />
                        <span>
                          {draft.workflowStatus === 'published' ? 'Sửa / Cập nhật v+' : 'Chỉnh sửa'}
                        </span>
                      </Link>

                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleAiCheck(draft)}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-sky-200 bg-sky-50 px-3 py-2 text-xs font-bold text-sky-800 hover:bg-sky-100 disabled:opacity-50"
                      >
                        {isBusy ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Sparkles className="h-3.5 w-3.5" />
                        )}
                        <span>AI-Check</span>
                      </button>

                      {canApprove && (
                        <button
                          type="button"
                          disabled={isBusy || draft.workflowStatus !== 'ai_checked'}
                          onClick={() => void handleApprove(draft)}
                          className="inline-flex items-center gap-1.5 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-bold text-amber-800 hover:bg-amber-100 disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          <ShieldCheck className="h-3.5 w-3.5" />
                          <span>Approve</span>
                        </button>
                      )}

                      {canApprove && draft.workflowStatus !== 'published' && (
                        <button
                          type="button"
                          disabled={isBusy || (draft.workflowStatus !== 'ai_checked' && draft.workflowStatus !== 'teacher_approved')}
                          onClick={() => setRejectTarget(draft)}
                          className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-bold text-rose-700 hover:bg-rose-100 disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          <XCircle className="h-3.5 w-3.5" />
                          <span>Từ chối</span>
                        </button>
                      )}

                      {draft.publishedExamId && (
                        <Link
                          href={`/exams/${draft.publishedExamId}/versions`}
                          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
                        >
                          <History className="h-3.5 w-3.5" />
                          <span>Phiên bản</span>
                        </Link>
                      )}

                      {canPublish ? (
                        <button
                          type="button"
                          disabled={isBusy || draft.workflowStatus !== 'teacher_approved'}
                          onClick={() => void handlePublish(draft)}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-2 text-xs font-bold text-white hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          <Rocket className="h-3.5 w-3.5" />
                          <span>Publish lên Web</span>
                        </button>
                      ) : (
                        <span className="rounded-xl bg-slate-100 px-2.5 py-2 text-[11px] font-semibold text-slate-500">
                          Super Admin xuất bản
                        </span>
                      )}

                      {(draft.workflowStatus !== 'published' || canPublish) && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleDeleteDraft(draft)}
                          className="inline-flex items-center rounded-xl border border-slate-200 p-2 text-slate-400 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600 disabled:opacity-40"
                          title="Xóa bản nháp"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>

                  {hasReport && (
                    <div className="border-t border-slate-100 bg-slate-50/70 px-5 py-3">
                      <button
                        type="button"
                        onClick={() => setExpandedReportId(showReport ? null : draft.id)}
                        className="text-xs font-bold text-slate-600 hover:text-slate-900"
                      >
                        {showReport ? 'Ẩn báo cáo AI-Check ▲' : 'Xem chi tiết báo cáo AI-Check ▼'}
                        {report?.summary && (
                          <span className="ml-2 font-mono text-[11px] text-slate-500">
                            ({report.summary.totalQuestions} câu · L:{report.summary.lesenPoints}đ / H:
                            {report.summary.hoerenPoints}đ · fill_in_blank:{report.summary.fillInBlankCount} ·
                            multiple_select:{report.summary.multipleSelectCount})
                          </span>
                        )}
                      </button>

                      {showReport && (
                        <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
                          {report!.checks.map((item) => (
                            <div
                              key={item.id}
                              className={`rounded-xl border px-3 py-2 text-xs ${
                                item.status === 'pass'
                                  ? 'border-emerald-200 bg-emerald-50/70 text-emerald-900'
                                  : item.status === 'warning'
                                    ? 'border-amber-200 bg-amber-50/80 text-amber-900'
                                    : 'border-rose-200 bg-rose-50 text-rose-900'
                              }`}
                            >
                              <p className="font-bold">{item.label}</p>
                              <p className="mt-0.5 opacity-90">{item.detail}</p>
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
          <section className="grid grid-cols-1 gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:grid-cols-12">
            <div className="relative sm:col-span-4">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setCatalogPage(1);
                }}
                placeholder="Tìm theo slug, mã đề, tiêu đề..."
                className="h-10 w-full rounded-xl border border-slate-200 pl-9 pr-3 text-sm outline-none focus:border-[#da2527]"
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
                className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm font-medium outline-none focus:border-[#da2527]"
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
                className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm font-medium outline-none focus:border-[#da2527]"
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
                className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm font-medium outline-none focus:border-[#da2527]"
              >
                <option value="all">Mọi nguồn đề</option>
                <option value="Seeded DB">Seeded DB ({catalog.seededCount})</option>
                <option value="JSON Fallback">JSON Fallback ({catalog.jsonFallbackCount})</option>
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
                className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm font-medium outline-none focus:border-[#da2527]"
              >
                <option value="all">Mọi trạng thái</option>
                <option value="published">Đang Publish</option>
                <option value="archived_only">Đã Archive / Unpublish</option>
                <option value="json_fallback">Fallback tĩnh</option>
              </select>
            </div>
          </section>

          {/* Catalog Table */}
          <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[860px] text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    <th className="px-4 py-3">Bộ đề</th>
                    <th className="px-4 py-3">Chuẩn thi</th>
                    <th className="px-4 py-3">Cấp độ</th>
                    <th className="px-4 py-3">Số câu (Lesen / Hören)</th>
                    <th className="px-4 py-3">Thời lượng</th>
                    <th className="px-4 py-3">Nguồn &amp; Phiên bản</th>
                    <th className="px-4 py-3 text-right">Thao tác</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {pagedCatalog.map((exam) => (
                    <tr key={exam.slug} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2">
                          <BookOpen className="h-4 w-4 shrink-0 text-slate-400" />
                          <div>
                            <p className="font-bold text-slate-900">{exam.title}</p>
                            <p className="font-mono text-xs text-slate-500">{exam.slug}</p>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3 font-semibold text-slate-700">{exam.providerFormat}</td>
                      <td className="px-4 py-3">
                        <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-extrabold text-slate-800">
                          {exam.cefrLevel}
                        </span>
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-slate-700">
                        <strong>{exam.totalQuestions} câu</strong> (L: {exam.lesenCount} · H:{' '}
                        {exam.hoerenCount})
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-600">
                        <span className="inline-flex items-center gap-1">
                          <Clock3 className="h-3.5 w-3.5 text-slate-400" />
                          <span>{exam.durationMinutes} phút</span>
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {exam.storageStatus === 'Seeded DB' ? (
                            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-bold text-emerald-700 ring-1 ring-emerald-200">
                              <Database className="h-3 w-3" />
                              <span>
                                Seeded DB
                                {exam.publishedVersionNumber ? ` · v${exam.publishedVersionNumber}` : ''}
                              </span>
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-bold text-amber-800 ring-1 ring-amber-200">
                              <FileJson className="h-3 w-3" />
                              <span>JSON Fallback</span>
                            </span>
                          )}
                          {exam.workflowStatus === 'archived_only' && (
                            <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-bold text-slate-600">
                              Đã gỡ Publish
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right">
                        {exam.id ? (
                          <Link
                            href={`/exams/${exam.id}/versions`}
                            className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-700 hover:border-[#da2527] hover:text-[#da2527]"
                          >
                            <History className="h-3.5 w-3.5" />
                            <span>Phiên bản ({exam.versionCount})</span>
                          </Link>
                        ) : (
                          <span className="text-xs text-slate-400">Chưa seed DB</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-slate-50/70 px-4 py-3 text-xs text-slate-600">
              <span>
                Hiển thị <strong>{pagedCatalog.length}</strong> /{' '}
                <strong>{filteredCatalog.length}</strong> đề lọc (Trang{' '}
                <strong>{safeCatalogPage}</strong> / <strong>{totalCatalogPages}</strong>)
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={safeCatalogPage <= 1}
                  onClick={() => setCatalogPage((p) => Math.max(1, p - 1))}
                  className="rounded-lg border border-slate-200 bg-white px-3 py-1 font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-40"
                >
                  Trang trước
                </button>
                <button
                  type="button"
                  disabled={safeCatalogPage >= totalCatalogPages}
                  onClick={() => setCatalogPage((p) => Math.min(totalCatalogPages, p + 1))}
                  className="rounded-lg border border-slate-200 bg-white px-3 py-1 font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-40"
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
