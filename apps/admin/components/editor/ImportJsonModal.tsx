'use client';

import {
  AlertTriangle,
  CheckCircle2,
  FileJson,
  Loader2,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useRef, useState, type DragEvent } from 'react';
import {
  slugifyExamCode,
  type DraftCefrLevel,
  type DraftProviderFormat,
  type RawJsonValidationResult,
} from '../../lib/exam-workflow';
import type { AdminExamDraftRecord } from '../../lib/server/exam-drafts-service';

interface ImportJsonModalProps {
  isOpen: boolean;
  onClose: () => void;
  onImported?: (draft: AdminExamDraftRecord) => void;
}

export function ImportJsonModal({ isOpen, onClose, onImported }: ImportJsonModalProps) {
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [fileName, setFileName] = useState<string | null>(null);
  const [rawJson, setRawJson] = useState('');
  const [dragActive, setDragActive] = useState(false);
  const [validating, setValidating] = useState(false);
  const [creating, setCreating] = useState(false);
  const [validation, setValidation] = useState<RawJsonValidationResult | null>(null);
  const [syntaxError, setSyntaxError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const [examCode, setExamCode] = useState('');
  const [slug, setSlug] = useState('');
  const [title, setTitle] = useState('');
  const [cefrLevel, setCefrLevel] = useState<DraftCefrLevel>('B2');
  const [providerFormat, setProviderFormat] = useState<DraftProviderFormat>('ÖSD');

  if (!isOpen) return null;

  function handleJsonTextChange(nextText: string) {
    setRawJson(nextText);
    setSubmitError(null);
    setValidation(null);
    if (!nextText.trim()) {
      setSyntaxError(null);
      return;
    }
    try {
      JSON.parse(nextText);
      setSyntaxError(null);
    } catch (err) {
      setSyntaxError(err instanceof Error ? err.message : 'Cú pháp JSON không hợp lệ.');
    }
  }

  async function runValidation(textToCheck: string) {
    const trimmed = textToCheck.trim();
    if (!trimmed) {
      setSyntaxError('Vui lòng chọn tệp .json hoặc dán nội dung JSON đề thi.');
      setValidation(null);
      return;
    }

    try {
      JSON.parse(trimmed);
      setSyntaxError(null);
    } catch (err) {
      setSyntaxError(err instanceof Error ? err.message : 'Cú pháp JSON không hợp lệ.');
      setValidation(null);
      return;
    }

    setValidating(true);
    setSubmitError(null);
    try {
      const res = await fetch('/api/v1/exams/drafts/validate-json', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ rawJson: trimmed }),
      });
      const data = (await res.json()) as RawJsonValidationResult & { error?: string };
      setValidation(data);
      if (data.metadata) {
        setExamCode(data.metadata.examCode);
        setSlug(data.metadata.slug);
        setTitle(data.metadata.title);
        setCefrLevel(data.metadata.cefrLevel);
        setProviderFormat(data.metadata.providerFormat);
      }
    } catch {
      setSubmitError('Không thể kết nối API kiểm tra JSON.');
    } finally {
      setValidating(false);
    }
  }

  async function readFileAndValidate(file: File) {
    setFileName(file.name);
    const content = await file.text();
    setRawJson(content);
    setSubmitError(null);
    await runValidation(content);
  }

  function handleDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setDragActive(false);
    const file = event.dataTransfer.files?.[0];
    if (file) {
      void readFileAndValidate(file);
    }
  }

  async function handleCreateDraft() {
    if (!rawJson.trim() || syntaxError) return;

    let parsedPayload: Record<string, unknown>;
    try {
      const candidate = JSON.parse(rawJson) as unknown;
      if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate)) {
        setSubmitError('Payload JSON phải là một object hợp lệ.');
        return;
      }
      parsedPayload = candidate as Record<string, unknown>;
    } catch {
      setSubmitError('JSON không hợp lệ.');
      return;
    }

    const cleanSlug = slugifyExamCode(slug || examCode || title) || 'de-thi-import';
    const cleanCode =
      examCode.trim().replace(/[^a-zA-Z0-9_-]+/gu, '-') || cleanSlug;
    const cleanTitle = title.trim() || 'Đề thi nhập từ JSON';

    // Đồng bộ metadata header nếu người nhập đã tùy chỉnh slug/title để tránh trùng đề
    const rawMeta =
      parsedPayload.examMetadata &&
      typeof parsedPayload.examMetadata === 'object' &&
      !Array.isArray(parsedPayload.examMetadata)
        ? (parsedPayload.examMetadata as Record<string, unknown>)
        : {};
    const nextPayload: Record<string, unknown> = {
      ...parsedPayload,
      examMetadata: {
        ...rawMeta,
        examId: cleanCode,
        slug: cleanSlug,
        title: cleanTitle,
        cefrLevel,
      },
    };

    setCreating(true);
    setSubmitError(null);
    try {
      const res = await fetch('/api/v1/exams/drafts', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          examCode: cleanCode,
          slug: cleanSlug,
          title: cleanTitle,
          cefrLevel,
          providerFormat,
          seoPublicQuestionOrders: [1, 2],
          payload: nextPayload,
        }),
      });
      const data = (await res.json()) as { draft?: AdminExamDraftRecord; detail?: string };
      if (!res.ok || !data.draft) {
        setSubmitError(data.detail ?? 'Không thể lưu bản nháp từ tệp JSON.');
        return;
      }

      if (onImported) {
        onImported(data.draft);
      }
      onClose();
      router.push(`/exams/${data.draft.id}/edit`);
      router.refresh();
    } catch {
      setSubmitError('Lỗi mạng khi tạo bản nháp từ JSON.');
    } finally {
      setCreating(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="import-json-title"
    >
      <div className="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div className="flex items-center gap-2.5">
            <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-rose-50 text-[#da2527]">
              <FileJson className="h-5 w-5" />
            </span>
            <div>
              <h2 id="import-json-title" className="text-lg font-extrabold text-slate-900">
                Nhập đề thi chuẩn từ tệp JSON (B1 &amp; ÖSD B2)
              </h2>
              <p className="text-xs text-slate-500">
                Bảo toàn 100% parts[], dialogueTranscript, tableMatrix, annotations &amp; serverGradingKeys.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="rounded-xl p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            aria-label="Đóng hộp thoại"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-4 overflow-y-auto px-6 py-5">
          {/* Drag & drop zone */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragActive(true);
            }}
            onDragLeave={() => setDragActive(false)}
            onDrop={handleDrop}
            onClick={() => fileInputRef.current?.click()}
            className={`cursor-pointer rounded-2xl border-2 border-dashed p-5 text-center transition-colors ${
              dragActive
                ? 'border-[#da2527] bg-rose-50'
                : 'border-slate-300 bg-slate-50/70 hover:border-[#da2527] hover:bg-rose-50/40'
            }`}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept=".json,application/json"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void readFileAndValidate(file);
              }}
            />
            <Upload className="mx-auto h-6 w-6 text-[#da2527]" />
            <p className="mt-2 text-sm font-bold text-slate-800">
              {fileName
                ? `Đã chọn tệp: ${fileName}`
                : 'Kéo & thả tệp .json vào đây hoặc nhấn để chọn tệp'}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Hoặc dán trực tiếp chuỗi JSON chuẩn @shd/contracts vào khung bên dưới.
            </p>
          </div>

          {/* Raw JSON textarea */}
          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <label className="text-xs font-bold text-slate-700">
                Nội dung JSON đề thi ({rawJson ? rawJson.split('\n').length : 0} dòng)
              </label>
              <button
                type="button"
                disabled={!rawJson.trim() || validating}
                onClick={() => void runValidation(rawJson)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-sky-200 bg-sky-50 px-3 py-1.5 text-xs font-bold text-sky-800 hover:bg-sky-100 disabled:opacity-50"
              >
                {validating ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Sparkles className="h-3.5 w-3.5" />
                )}
                <span>Kiểm tra schema Zod ngay</span>
              </button>
            </div>
            <textarea
              rows={9}
              value={rawJson}
              onChange={(e) => handleJsonTextChange(e.target.value)}
              spellCheck={false}
              placeholder='{\n  "examMetadata": { "examId": "osd-b2-...", "slug": "...", ... },\n  "sections": [...],\n  "serverGradingKeys": [...]\n}'
              className="w-full rounded-2xl border border-slate-300 bg-slate-950 p-3.5 font-mono text-xs leading-relaxed text-emerald-100 focus:border-[#da2527] focus:outline-none"
            />
          </div>

          {syntaxError && (
            <div className="flex items-start gap-2 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-800">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <div>
                <p className="font-extrabold">Lỗi cú pháp JSON:</p>
                <p className="mt-0.5 font-mono">{syntaxError}</p>
              </div>
            </div>
          )}

          {validation && !validation.valid && (
            <div className="rounded-2xl border border-rose-200 bg-rose-50 p-4">
              <div className="flex items-center gap-2 text-xs font-extrabold text-rose-800">
                <AlertTriangle className="h-4 w-4" />
                <span>
                  Phát hiện {validation.errors.length} lỗi schema @shd/contracts (cần sửa trước khi tạo nháp):
                </span>
              </div>
              <ul className="mt-2 max-h-40 space-y-1.5 overflow-y-auto text-xs text-rose-900">
                {validation.errors.map((issue, idx) => (
                  <li key={`${issue.path}-${idx}`} className="flex flex-wrap items-baseline gap-2">
                    <code className="rounded bg-rose-100 px-1.5 py-0.5 font-mono text-[11px] font-bold text-rose-900">
                      {issue.path}
                    </code>
                    <span>{issue.message}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {validation && validation.valid && (
            <div className="space-y-3 rounded-2xl border border-emerald-200 bg-emerald-50 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-extrabold text-emerald-900">
                <span className="inline-flex items-center gap-1.5">
                  <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                  JSON đạt chuẩn 100% validateExamFixture()
                </span>
                <span className="font-mono text-[11px]">
                  {validation.report.summary.totalSections} sections ·{' '}
                  {validation.report.summary.totalQuestions} câu · L:{' '}
                  {validation.report.summary.lesenPoints}đ / H:{' '}
                  {validation.report.summary.hoerenPoints}đ
                </span>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-[11px] font-bold text-emerald-900">
                    Tiêu đề lưu trên CMS
                  </label>
                  <input
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    className="w-full rounded-xl border border-emerald-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-900"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="mb-1 block text-[11px] font-bold text-emerald-900">
                      Slug URL
                    </label>
                    <input
                      value={slug}
                      onChange={(e) => setSlug(slugifyExamCode(e.target.value))}
                      className="w-full rounded-xl border border-emerald-200 bg-white px-3 py-1.5 font-mono text-xs text-slate-900"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-bold text-emerald-900">
                      Mã đề (examCode)
                    </label>
                    <input
                      value={examCode}
                      onChange={(e) => setExamCode(e.target.value)}
                      className="w-full rounded-xl border border-emerald-200 bg-white px-3 py-1.5 font-mono text-xs text-slate-900"
                    />
                  </div>
                </div>
              </div>
            </div>
          )}

          {submitError && (
            <div className="flex items-start gap-2 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-bold text-rose-800">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{submitError}</span>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-200 bg-slate-50 px-6 py-4">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
          >
            Hủy
          </button>
          <button
            type="button"
            disabled={!validation?.valid || Boolean(syntaxError) || creating}
            onClick={() => void handleCreateDraft()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#da2527] px-5 py-2 text-xs font-extrabold text-white shadow-xs hover:bg-[#b91c1c] disabled:cursor-not-allowed disabled:opacity-45"
          >
            {creating ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileJson className="h-4 w-4" />}
            <span>Tạo bản nháp từ tệp JSON</span>
          </button>
        </div>
      </div>
    </div>
  );
}
