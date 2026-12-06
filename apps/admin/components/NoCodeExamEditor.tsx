'use client';

import {
  AlertTriangle,
  ArrowLeft,
  BookOpen,
  Braces,
  CheckCircle2,
  Download,
  FileJson,
  Headphones,
  LayoutGrid,
  Loader2,
  Plus,
  Save,
  Sparkles,
  Trash2,
  Wand2,
} from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import {
  createDefaultEditorState,
  draftPayloadToEditorState,
  editorStateToPayload,
  mergeFormIntoCanonicalPayload,
  resolveDefaultAudioFolder,
  SCORING_PRESETS,
  type ExamEditorState,
} from '../lib/exam-editor-mapper';
import {
  extractDraftMetadataFromPayload,
  slugifyExamCode,
  type AiCheckReport,
  type DraftCefrLevel,
  type DraftProviderFormat,
  type EditableQuestion,
  type EditableSection,
  type JsonValidationIssue,
  type RawJsonValidationResult,
} from '../lib/exam-workflow';
import type { AdminExamDraftRecord } from '../lib/server/exam-drafts-service';
import { ImportJsonModal } from './editor/ImportJsonModal';
import { QuestionEditorCard } from './editor/QuestionEditorCard';
import { R2AudioDropzone } from './editor/R2AudioDropzone';

export function NoCodeExamEditor({
  mode,
  initialDraft,
}: {
  mode: 'create' | 'edit';
  initialDraft?: AdminExamDraftRecord;
}) {
  const router = useRouter();
  const [editorMode, setEditorMode] = useState<'form' | 'json'>('form');
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [state, setState] = useState<ExamEditorState>(() =>
    initialDraft ? draftPayloadToEditorState(initialDraft) : createDefaultEditorState(),
  );
  const [basePayload, setBasePayload] = useState<Record<string, unknown> | null>(() =>
    initialDraft?.payload && Object.keys(initialDraft.payload).length > 0
      ? initialDraft.payload
      : null,
  );
  const [jsonText, setJsonText] = useState<string>(() =>
    JSON.stringify(
      initialDraft?.payload && Object.keys(initialDraft.payload).length > 0
        ? initialDraft.payload
        : editorStateToPayload(createDefaultEditorState()),
      null,
      2,
    ),
  );
  const [jsonSyntaxError, setJsonSyntaxError] = useState<string | null>(null);
  const [jsonValidationIssues, setJsonValidationIssues] = useState<JsonValidationIssue[]>([]);
  const [validatingJson, setValidatingJson] = useState(false);
  const [importModalOpen, setImportModalOpen] = useState(false);

  const [slugTouched, setSlugTouched] = useState(mode === 'edit');
  const [activeSectionIdx, setActiveSectionIdx] = useState(0);
  const [saving, setSaving] = useState(false);
  const [checking, setChecking] = useState(false);
  const [draftUpdatedAt, setDraftUpdatedAt] = useState<string | null>(
    () => initialDraft?.updatedAt ?? null,
  );
  const [lockConflict, setLockConflict] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [aiReport, setAiReport] = useState<AiCheckReport | null>(() => {
    const rep = initialDraft?.aiCheckReport as AiCheckReport | undefined;
    return Array.isArray(rep?.checks) ? rep : null;
  });

  const safeSectionIdx = Math.min(activeSectionIdx, Math.max(0, state.sections.length - 1));
  const currentSection = state.sections[safeSectionIdx];

  const lesenPoints = state.sections
    .filter((s) => s.skill === 'Lesen')
    .flatMap((s) => s.questions)
    .reduce((acc, q) => acc + (Number(q.points) || 0), 0);
  const hoerenPoints = state.sections
    .filter((s) => s.skill === 'Hoeren')
    .flatMap((s) => s.questions)
    .reduce((acc, q) => acc + (Number(q.points) || 0), 0);
  const totalQuestions = state.sections.reduce((acc, s) => acc + s.questions.length, 0);

  function applyPreset(presetKey: 'b1' | 'osd_b2') {
    if (presetKey === 'b1') {
      const p = SCORING_PRESETS.b1;
      setState((prev) => ({
        ...prev,
        cefrLevel: p.cefrLevel,
        totalDurationMinutes: p.totalDurationMinutes,
        passPercentage: p.passPercentage,
        lesenMaxPoints: p.lesenMaxPoints,
        hoerenMaxPoints: p.hoerenMaxPoints,
        minPassingScorePerSkill: p.minPassingScorePerSkill,
      }));
      setNotice('Đã áp dụng Preset chuẩn B1 (30/30đ · đạt 60% = 18đ · 105 phút).');
      return;
    }
    const p = SCORING_PRESETS.osd_b2;
    setState((prev) => ({
      ...prev,
      cefrLevel: p.cefrLevel,
      providerFormat: p.providerFormat,
      totalDurationMinutes: p.totalDurationMinutes,
      passPercentage: p.passPercentage,
      lesenMaxPoints: p.lesenMaxPoints,
      hoerenMaxPoints: p.hoerenMaxPoints,
      minPassingScorePerSkill: p.minPassingScorePerSkill,
    }));
    setNotice('Đã áp dụng Preset chuẩn ÖSD B2 (20/20đ · đạt 60% = 12đ · 120 phút).');
  }

  function addSection(skill: 'Lesen' | 'Hoeren') {
    const nextIdx = state.sections.length + 1;
    const prefix = skill === 'Lesen' ? 'L' : 'H';
    const newSec: EditableSection = {
      sectionId: `${skill.toLowerCase()}-section-${nextIdx}`,
      skill,
      title: skill === 'Lesen' ? `Lesen – Phần ${nextIdx}` : `Hören – Phần ${nextIdx}`,
      durationMinutes: skill === 'Lesen' ? 45 : 30,
      stimulusType: skill === 'Hoeren' ? 'audio' : 'text',
      stimulusTitle: skill === 'Lesen' ? 'Bài đọc mới' : 'File nghe mới',
      stimulusContent: skill === 'Lesen' ? 'Nhập đoạn văn tiếng Đức...' : '',
      audioUrl: '',
      audioIncludesRepetition: skill === 'Hoeren',
      questions: [
        {
          id: `Q_${prefix}_${nextIdx}_1`,
          order: 1,
          part: 1,
          questionType: skill === 'Hoeren' ? 'multiple_select' : 'multiple_choice',
          prompt:
            skill === 'Hoeren'
              ? 'Welche zwei Aussagen sind richtig?'
              : 'Welche Aussage entspricht dem Text?',
          options:
            skill === 'Hoeren'
              ? [
                  { id: 'A', text: 'Aussage A' },
                  { id: 'B', text: 'Aussage B' },
                  { id: 'C', text: 'Aussage C' },
                  { id: 'D', text: 'Aussage D' },
                ]
              : [
                  { id: 'A', text: 'Option A' },
                  { id: 'B', text: 'Option B' },
                  { id: 'C', text: 'Option C' },
                ],
          correctOption: skill === 'Hoeren' ? 'A,C' : 'A',
          acceptedAnswers: [],
          normalizeRule: { trimWhitespace: true, caseInsensitive: true },
          points: 1,
          citation: 'Trích dẫn...',
          trapExplanationVi: 'Giải thích đáp án...',
          tags: [skill],
          publicExplanation: '',
        },
      ],
    };
    setState((prev) => ({ ...prev, sections: [...prev.sections, newSec] }));
    setActiveSectionIdx(state.sections.length);
  }

  function updateSection(idx: number, patch: Partial<EditableSection>) {
    setState((prev) => ({
      ...prev,
      sections: prev.sections.map((s, i) => (i === idx ? { ...s, ...patch } : s)),
    }));
  }

  function removeSection(idx: number) {
    if (state.sections.length <= 1) {
      setErrorMsg('Đề thi phải có tối thiểu 1 phần thi.');
      return;
    }
    setState((prev) => ({
      ...prev,
      sections: prev.sections.filter((_, i) => i !== idx),
    }));
    setActiveSectionIdx(0);
  }

  function addQuestion(secIdx: number) {
    const sec = state.sections[secIdx];
    if (!sec) return;
    const nextOrder = sec.questions.length + 1;
    const prefix = sec.skill === 'Lesen' ? 'L' : 'H';
    const newQ: EditableQuestion = {
      id: `${state.examCode.toUpperCase().replace(/[^A-Z0-9]/gu, '_')}_${prefix}_S${secIdx + 1}_Q${nextOrder}`,
      order: nextOrder,
      part: 1,
      questionType: 'multiple_choice',
      prompt: `Câu hỏi ${nextOrder}`,
      options: [
        { id: 'A', text: 'Option A' },
        { id: 'B', text: 'Option B' },
        { id: 'C', text: 'Option C' },
      ],
      correctOption: 'A',
      acceptedAnswers: [],
      normalizeRule: { trimWhitespace: true, caseInsensitive: true },
      points: 1,
      citation: 'Ngữ liệu phần thi',
      trapExplanationVi: 'Giải thích đáp án đúng.',
      tags: [sec.skill],
      publicExplanation: '',
    };
    updateSection(secIdx, { questions: [...sec.questions, newQ] });
  }

  function updateQuestion(secIdx: number, qIdx: number, nextQ: EditableQuestion) {
    const sec = state.sections[secIdx];
    if (!sec) return;
    updateSection(secIdx, {
      questions: sec.questions.map((q, i) => (i === qIdx ? nextQ : q)),
    });
  }

  function deleteQuestion(secIdx: number, qIdx: number) {
    const sec = state.sections[secIdx];
    if (!sec) return;
    const remaining = sec.questions
      .filter((_, i) => i !== qIdx)
      .map((q, idx) => ({ ...q, order: idx + 1 }));
    updateSection(secIdx, { questions: remaining });
  }

  function handleJsonTextChange(nextText: string) {
    setJsonText(nextText);
    setJsonValidationIssues([]);
    if (!nextText.trim()) {
      setJsonSyntaxError('Nội dung JSON không được để trống.');
      return;
    }
    try {
      const parsed = JSON.parse(nextText) as unknown;
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        setJsonSyntaxError('Root JSON bắt buộc phải là một Object { ... }.');
        return;
      }
      setJsonSyntaxError(null);
    } catch (err) {
      setJsonSyntaxError(err instanceof Error ? err.message : 'Cú pháp JSON không hợp lệ.');
    }
  }

  function switchEditorMode(nextMode: 'form' | 'json') {
    if (nextMode === editorMode) return;
    setErrorMsg(null);
    setNotice(null);

    if (nextMode === 'json') {
      const merged = mergeFormIntoCanonicalPayload(basePayload, state);
      setBasePayload(merged);
      setJsonText(JSON.stringify(merged, null, 2));
      setJsonSyntaxError(null);
      setJsonValidationIssues([]);
      setEditorMode('json');
      return;
    }

    if (jsonSyntaxError) {
      setErrorMsg('Không thể chuyển về Form khi JSON đang bị lỗi cú pháp.');
      return;
    }

    try {
      const parsed = JSON.parse(jsonText) as unknown;
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        setJsonSyntaxError('Root JSON bắt buộc phải là một Object { ... }.');
        return;
      }
      const parsedRecord = parsed as Record<string, unknown>;
      const meta = extractDraftMetadataFromPayload(parsedRecord);
      setBasePayload(parsedRecord);
      setState(
        draftPayloadToEditorState({
          examCode: meta?.examCode ?? state.examCode,
          slug: meta?.slug ?? state.slug,
          title: meta?.title ?? state.title,
          cefrLevel: meta?.cefrLevel ?? state.cefrLevel,
          providerFormat: meta?.providerFormat ?? state.providerFormat,
          payload: parsedRecord,
        }),
      );
      setSlugTouched(true);
      setEditorMode('form');
    } catch (err) {
      setJsonSyntaxError(err instanceof Error ? err.message : 'Cú pháp JSON không hợp lệ.');
    }
  }

  function handleFormatJson() {
    if (jsonSyntaxError) return;
    try {
      const parsed = JSON.parse(jsonText) as unknown;
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        setJsonSyntaxError('Root JSON bắt buộc phải là một Object { ... }.');
        return;
      }
      const formatted = JSON.stringify(parsed, null, 2);
      setJsonText(formatted);
      setBasePayload(parsed as Record<string, unknown>);
      setNotice('Đã định dạng lại JSON (2 khoảng trắng).');
    } catch (err) {
      setJsonSyntaxError(err instanceof Error ? err.message : 'Cú pháp JSON không hợp lệ.');
    }
  }

  async function handleValidateJson() {
    if (jsonSyntaxError) return;
    setValidatingJson(true);
    setErrorMsg(null);
    setNotice(null);
    try {
      const res = await fetch('/api/v1/exams/drafts/validate-json', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ rawJson: jsonText }),
      });
      const data = (await res.json()) as RawJsonValidationResult;
      setJsonValidationIssues(Array.isArray(data.errors) ? data.errors : []);
      if (data.report) setAiReport(data.report);
      if (data.valid) {
        setNotice('Kiểm định JSON đạt 100% schema @shd/contracts.');
      } else {
        setErrorMsg(
          `Phát hiện ${data.errors?.length ?? 0} lỗi schema Zod — xem chi tiết đường dẫn trường bên dưới.`,
        );
      }
    } catch {
      setErrorMsg('Không thể gọi API kiểm tra schema JSON.');
    } finally {
      setValidatingJson(false);
    }
  }

  function handleDownloadJson() {
    const content =
      editorMode === 'json'
        ? jsonText
        : JSON.stringify(mergeFormIntoCanonicalPayload(basePayload, state), null, 2);
    const blob = new Blob([content], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${state.slug.trim() || 'exam-draft'}.json`;
    link.click();
    URL.revokeObjectURL(url);
  }

  async function saveDraft(runAiCheckAfterSave: boolean) {
    if (editorMode === 'json' && jsonSyntaxError) {
      setErrorMsg('JSON đang bị lỗi cú pháp — vui lòng sửa lỗi trước khi lưu.');
      return;
    }

    setErrorMsg(null);
    setNotice(null);
    setSaving(true);
    if (runAiCheckAfterSave) setChecking(true);

    try {
      let payloadToSave: Record<string, unknown>;
      let bodyMeta = {
        examCode: state.examCode.trim(),
        slug: state.slug.trim(),
        title: state.title.trim(),
        cefrLevel: state.cefrLevel,
        providerFormat: state.providerFormat,
      };

      if (editorMode === 'json') {
        const parsed = JSON.parse(jsonText) as unknown;
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
          setJsonSyntaxError('Root JSON bắt buộc phải là một Object { ... }.');
          setErrorMsg('Root JSON bắt buộc phải là một Object { ... }.');
          return;
        }
        payloadToSave = parsed as Record<string, unknown>;
        const extracted = extractDraftMetadataFromPayload(payloadToSave);
        if (extracted) {
          bodyMeta = extracted;
        }
        setBasePayload(payloadToSave);
        setState(
          draftPayloadToEditorState({
            ...bodyMeta,
            payload: payloadToSave,
          }),
        );
      } else {
        payloadToSave = mergeFormIntoCanonicalPayload(basePayload, state);
        setBasePayload(payloadToSave);
        setJsonText(JSON.stringify(payloadToSave, null, 2));
      }

      const body = {
        ...bodyMeta,
        seoPublicQuestionOrders: [1, 2],
        payload: payloadToSave,
        ...(mode === 'edit' && draftUpdatedAt ? { expectedUpdatedAt: draftUpdatedAt } : {}),
      };

      const targetUrl =
        mode === 'create'
          ? '/api/v1/exams/drafts'
          : `/api/v1/exams/drafts/${initialDraft!.id}`;
      const method = mode === 'create' ? 'POST' : 'PATCH';

      setLockConflict(false);
      const res = await fetch(targetUrl, {
        method,
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = (await res.json()) as {
        draft?: AdminExamDraftRecord;
        error?: string;
        detail?: string;
      };
      if (!res.ok || !data.draft) {
        if (res.status === 409 && data.error === 'OPTIMISTIC_LOCK_CONFLICT') {
          setLockConflict(true);
        }
        setErrorMsg(data.detail ?? 'Không thể lưu bản nháp đề thi.');
        return;
      }

      setBasePayload(data.draft.payload);
      setJsonText(JSON.stringify(data.draft.payload, null, 2));
      setDraftUpdatedAt(data.draft.updatedAt);

      if (runAiCheckAfterSave) {
        const aiRes = await fetch(`/api/v1/exams/drafts/${data.draft.id}/ai-check`, {
          method: 'POST',
        });
        const aiData = (await aiRes.json()) as {
          draft?: AdminExamDraftRecord;
          report?: AiCheckReport;
          detail?: string;
        };
        if (aiData.draft) {
          setDraftUpdatedAt(aiData.draft.updatedAt);
        }
        if (aiRes.ok && aiData.report) {
          setAiReport(aiData.report);
          if (aiData.report.passed) {
            setNotice(
              `Đã lưu và kiểm định AI-Check đạt (${aiData.report.warnings.length} cảnh báo). Sẵn sàng để Giảng viên duyệt.`,
            );
          } else {
            setErrorMsg(
              `Đã lưu nháp nhưng AI-Check phát hiện ${aiData.report.errors.length} lỗi nghiêm trọng.`,
            );
          }
        } else {
          setErrorMsg(aiData.detail ?? 'Đã lưu nháp nhưng không chạy được AI-Check.');
        }
      } else {
        setNotice(`Đã lưu bản nháp [${data.draft.title}] lên Neon PostgreSQL.`);
      }

      if (mode === 'create') {
        router.replace(`/exams/${data.draft.id}/edit`);
      } else {
        router.refresh();
      }
    } catch {
      setErrorMsg('Lỗi mạng khi lưu bản nháp.');
    } finally {
      setSaving(false);
      setChecking(false);
    }
  }

  return (
    <div className="space-y-6 pb-20">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <Link
            href="/exams"
            className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-500 hover:text-[#da2527]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Quay lại Ngân hàng Đề</span>
          </Link>
          <h1 className="mt-1.5 text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">
            {mode === 'create'
              ? 'Trình soạn đề Hybrid No-Code & JSON'
              : `Chỉnh sửa đề: ${initialDraft?.title ?? state.title}`}
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {mode === 'create' && (
            <button
              type="button"
              onClick={() => setImportModalOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-extrabold text-slate-800 shadow-xs hover:border-[#da2527] hover:text-[#da2527]"
            >
              <FileJson className="h-4 w-4 text-[#da2527]" />
              <span>Nhập từ tệp JSON</span>
            </button>
          )}
          {initialDraft?.publishedExamId && (
            <Link
              href={`/exams/${initialDraft.publishedExamId}/versions`}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-extrabold text-slate-800 shadow-xs hover:border-[#da2527] hover:text-[#da2527]"
            >
              <span>Lịch sử phiên bản</span>
            </Link>
          )}
          <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-600">
            <span>L: {Math.round(lesenPoints * 100) / 100} / {state.lesenMaxPoints}đ</span>
            <span>·</span>
            <span>H: {Math.round(hoerenPoints * 100) / 100} / {state.hoerenMaxPoints}đ</span>
            <span>·</span>
            <span>{totalQuestions} câu</span>
          </div>
        </div>
      </div>

      {initialDraft?.workflowStatus === 'published' && (
        <div className="flex items-start gap-2 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs font-semibold text-amber-900">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
          <span>
            Đề thi này đã được xuất bản. Khi bạn nhấn <strong>Lưu Nháp</strong>, bản nháp sẽ chuyển
            về trạng thái <strong>1. Nháp</strong> để chạy lại AI-Check → Giảng viên duyệt →
            Publish phiên bản mới (tự động lưu trữ bản cũ).
          </span>
        </div>
      )}

      {/* Dual Editor Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-2 shadow-xs">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={editorMode === 'json' && Boolean(jsonSyntaxError)}
            onClick={() => switchEditorMode('form')}
            className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-extrabold transition-all disabled:cursor-not-allowed disabled:opacity-45 ${
              editorMode === 'form'
                ? 'bg-[#da2527] text-white shadow-xs'
                : 'text-slate-700 hover:bg-slate-100'
            }`}
          >
            <LayoutGrid className="h-4 w-4" />
            <span>Giao diện trực quan (Form)</span>
          </button>

          <button
            type="button"
            onClick={() => switchEditorMode('json')}
            className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-extrabold transition-all ${
              editorMode === 'json'
                ? 'bg-[#da2527] text-white shadow-xs'
                : 'text-slate-700 hover:bg-slate-100'
            }`}
          >
            <Braces className="h-4 w-4" />
            <span>Sửa JSON trực tiếp</span>
          </button>
        </div>

        <span className="px-2 text-[11px] font-semibold text-slate-500">
          Bảo toàn lossless <code>parts[]</code>, <code>dialogueTranscript</code>,{' '}
          <code>tableMatrix</code> &amp; <code>annotations</code>
        </span>
      </div>

      {/* 3-Step Indicator (Form mode only) */}
      {editorMode === 'form' && (
        <nav className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          {[
            { num: 1 as const, title: 'Bước 1 · Thông tin & Preset điểm' },
            { num: 2 as const, title: 'Bước 2 · Phần thi & Audio R2' },
            { num: 3 as const, title: 'Bước 3 · Câu hỏi B1/B2 & SEO' },
          ].map((item) => (
            <button
              key={item.num}
              type="button"
              onClick={() => setStep(item.num)}
              className={`rounded-2xl border px-4 py-3 text-left text-xs font-extrabold transition-all ${
                step === item.num
                  ? 'border-[#da2527] bg-rose-50 text-[#da2527] shadow-xs'
                  : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
              }`}
            >
              {item.title}
            </button>
          ))}
        </nav>
      )}

      {notice && (
        <div className="flex items-start gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-800">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}
      {errorMsg && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-semibold text-rose-800">
          <div className="flex items-start gap-2">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
          {lockConflict && (
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="rounded-xl bg-[#da2527] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#b91c1c]"
            >
              Tải lại bản nháp mới nhất
            </button>
          )}
        </div>
      )}

      {editorMode === 'json' && (
        <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
            <div className="flex flex-wrap items-center gap-2.5">
              <span
                className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-extrabold ${
                  jsonSyntaxError
                    ? 'bg-rose-50 text-rose-700 ring-1 ring-rose-200'
                    : 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200'
                }`}
              >
                {jsonSyntaxError ? 'Lỗi cú pháp JSON' : 'JSON hợp lệ'}
              </span>
              <span className="font-mono text-xs text-slate-500">
                {jsonText.split('\n').length} dòng · {jsonText.length.toLocaleString('vi-VN')} ký tự
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={Boolean(jsonSyntaxError)}
                onClick={handleFormatJson}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-45"
              >
                <Wand2 className="h-3.5 w-3.5" />
                <span>Format JSON</span>
              </button>
              <button
                type="button"
                disabled={Boolean(jsonSyntaxError) || validatingJson}
                onClick={() => void handleValidateJson()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-sky-200 bg-sky-50 px-3 py-1.5 text-xs font-bold text-sky-800 hover:bg-sky-100 disabled:opacity-45"
              >
                {validatingJson ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Sparkles className="h-3.5 w-3.5" />
                )}
                <span>Validate Zod</span>
              </button>
              <button
                type="button"
                onClick={handleDownloadJson}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Download .json</span>
              </button>
            </div>
          </div>

          {jsonSyntaxError && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs text-rose-800">
              <span className="font-extrabold">Lỗi cú pháp:</span>{' '}
              <code className="font-mono">{jsonSyntaxError}</code> — hãy sửa đúng dấu phẩy / ngoặc
              để mở khóa Lưu &amp; chuyển Form.
            </div>
          )}

          {jsonValidationIssues.length > 0 && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 p-3.5">
              <p className="text-xs font-extrabold text-rose-900">
                Chi tiết lỗi cấu trúc @shd/contracts ({jsonValidationIssues.length}):
              </p>
              <ul className="mt-2 max-h-44 space-y-1 overflow-y-auto text-xs text-rose-900">
                {jsonValidationIssues.map((issue, idx) => (
                  <li key={`${issue.path}-${idx}`} className="flex flex-wrap items-baseline gap-2">
                    <code className="rounded bg-rose-100 px-1.5 py-0.5 font-mono text-[11px] font-bold">
                      {issue.path}
                    </code>
                    <span>{issue.message}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <textarea
            value={jsonText}
            onChange={(e) => handleJsonTextChange(e.target.value)}
            spellCheck={false}
            rows={24}
            className="min-h-[520px] w-full rounded-2xl border border-slate-300 bg-slate-950 p-4 font-mono text-xs leading-6 text-emerald-100 focus:border-[#da2527] focus:outline-none"
          />
        </section>
      )}

      {/* STEP 1 */}
      {editorMode === 'form' && step === 1 && (
        <section className="space-y-6 rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
            <div>
              <h2 className="text-lg font-extrabold text-slate-900">Thông tin đề thi &amp; Thang điểm</h2>
              <p className="text-xs text-slate-500">
                Chọn nhanh Preset thang điểm chuẩn B1 hoặc ÖSD B2 hoặc tự điều chỉnh thông số.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => applyPreset('b1')}
                className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-800 hover:border-[#da2527] hover:bg-rose-50"
              >
                {SCORING_PRESETS.b1.label}
              </button>
              <button
                type="button"
                onClick={() => applyPreset('osd_b2')}
                className="rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-2 text-xs font-bold text-indigo-800 hover:border-indigo-400"
              >
                {SCORING_PRESETS.osd_b2.label}
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-bold text-slate-700">Tiêu đề bộ đề</label>
              <input
                value={state.title}
                onChange={(e) => {
                  const nextTitle = e.target.value;
                  setState((prev) => {
                    const nextSlug = !slugTouched ? slugifyExamCode(nextTitle) || prev.slug : prev.slug;
                    return {
                      ...prev,
                      title: nextTitle,
                      slug: nextSlug,
                      examCode: !slugTouched ? nextSlug : prev.examCode,
                    };
                  });
                }}
                className="h-10 w-full rounded-xl border border-slate-200 px-3 text-sm font-semibold outline-none focus:border-[#da2527]"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-bold text-slate-700">Slug URL tự sinh</label>
              <input
                value={state.slug}
                onChange={(e) => {
                  setSlugTouched(true);
                  const clean = slugifyExamCode(e.target.value);
                  setState((prev) => ({
                    ...prev,
                    slug: clean,
                    examCode: mode === 'create' ? clean : prev.examCode,
                  }));
                }}
                className="h-10 w-full rounded-xl border border-slate-200 px-3 font-mono text-sm outline-none focus:border-[#da2527]"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-bold text-slate-700">Mã đề duy nhất (exam_code)</label>
              <input
                value={state.examCode}
                onChange={(e) => setState((prev) => ({ ...prev, examCode: e.target.value }))}
                className="h-10 w-full rounded-xl border border-slate-200 px-3 font-mono text-sm outline-none focus:border-[#da2527]"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">Chuẩn thi</label>
                <select
                  value={state.providerFormat}
                  onChange={(e) =>
                    setState((prev) => ({
                      ...prev,
                      providerFormat: e.target.value as DraftProviderFormat,
                    }))
                  }
                  className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm font-bold outline-none focus:border-[#da2527]"
                >
                  <option value="ÖSD">ÖSD</option>
                  <option value="Goethe">Goethe</option>
                  <option value="TELC">TELC</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">Cấp độ CEFR</label>
                <select
                  value={state.cefrLevel}
                  onChange={(e) =>
                    setState((prev) => ({
                      ...prev,
                      cefrLevel: e.target.value as DraftCefrLevel,
                    }))
                  }
                  className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm font-bold outline-none focus:border-[#da2527]"
                >
                  <option value="A1">A1</option>
                  <option value="A2">A2</option>
                  <option value="B1">B1</option>
                  <option value="B2">B2</option>
                </select>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4 md:grid-cols-5">
            <div>
              <label className="mb-1 block text-xs font-bold text-slate-700">Tổng thời lượng (phút)</label>
              <input
                type="number"
                min={1}
                value={state.totalDurationMinutes}
                onChange={(e) =>
                  setState((prev) => ({ ...prev, totalDurationMinutes: Number(e.target.value) || 60 }))
                }
                className="h-10 w-full rounded-xl border border-slate-200 px-3 text-sm font-bold outline-none focus:border-[#da2527]"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-slate-700">Mốc đạt (%)</label>
              <input
                type="number"
                min={1}
                max={100}
                value={state.passPercentage}
                onChange={(e) =>
                  setState((prev) => ({ ...prev, passPercentage: Number(e.target.value) || 60 }))
                }
                className="h-10 w-full rounded-xl border border-slate-200 px-3 text-sm font-bold outline-none focus:border-[#da2527]"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-slate-700">Lesen tối đa</label>
              <input
                type="number"
                step="0.25"
                min={0}
                value={state.lesenMaxPoints}
                onChange={(e) =>
                  setState((prev) => ({ ...prev, lesenMaxPoints: Number(e.target.value) || 0 }))
                }
                className="h-10 w-full rounded-xl border border-slate-200 px-3 text-sm font-bold outline-none focus:border-[#da2527]"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-slate-700">Hören tối đa</label>
              <input
                type="number"
                step="0.25"
                min={0}
                value={state.hoerenMaxPoints}
                onChange={(e) =>
                  setState((prev) => ({ ...prev, hoerenMaxPoints: Number(e.target.value) || 0 }))
                }
                className="h-10 w-full rounded-xl border border-slate-200 px-3 text-sm font-bold outline-none focus:border-[#da2527]"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-slate-700">Điểm liệt mỗi kỹ năng</label>
              <input
                type="number"
                step="0.25"
                min={0}
                value={state.minPassingScorePerSkill}
                onChange={(e) =>
                  setState((prev) => ({
                    ...prev,
                    minPassingScorePerSkill: Number(e.target.value) || 0,
                  }))
                }
                className="h-10 w-full rounded-xl border border-slate-200 px-3 text-sm font-bold outline-none focus:border-[#da2527]"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-bold text-slate-700">Mô tả / Disclaimer</label>
            <input
              value={state.disclaimer}
              onChange={(e) => setState((prev) => ({ ...prev, disclaimer: e.target.value }))}
              className="h-10 w-full rounded-xl border border-slate-200 px-3 text-sm outline-none focus:border-[#da2527]"
            />
          </div>

          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => setStep(2)}
              className="rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-bold text-white hover:bg-slate-800"
            >
              Tiếp theo: Phần thi &amp; Audio R2 →
            </button>
          </div>
        </section>
      )}

      {/* STEP 2 */}
      {editorMode === 'form' && step === 2 && (
        <section className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
            <p className="text-sm font-extrabold text-slate-800">
              Danh sách Phần thi ({state.sections.length} phần)
            </p>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => addSection('Lesen')}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
              >
                <BookOpen className="h-3.5 w-3.5 text-[#da2527]" />
                <span>+ Thêm phần Lesen</span>
              </button>
              <button
                type="button"
                onClick={() => addSection('Hoeren')}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
              >
                <Headphones className="h-3.5 w-3.5 text-sky-600" />
                <span>+ Thêm phần Hören</span>
              </button>
            </div>
          </div>

          {state.sections.map((section, idx) => (
            <div
              key={`${section.sectionId}-${idx}`}
              className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                <div className="flex items-center gap-2">
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-xs font-extrabold ${
                      section.skill === 'Lesen'
                        ? 'bg-rose-50 text-[#da2527]'
                        : 'bg-sky-50 text-sky-700'
                    }`}
                  >
                    {section.skill}
                  </span>
                  <span className="font-mono text-xs text-slate-500">{section.sectionId}</span>
                </div>
                <button
                  type="button"
                  onClick={() => removeSection(idx)}
                  className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-bold text-slate-400 hover:bg-rose-50 hover:text-rose-700"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>Xóa phần</span>
                </button>
              </div>

              <div className="grid grid-cols-1 gap-4 md:grid-cols-12">
                <div className="md:col-span-5">
                  <label className="mb-1 block text-xs font-bold text-slate-700">Tiêu đề phần thi</label>
                  <input
                    value={section.title}
                    onChange={(e) => updateSection(idx, { title: e.target.value })}
                    className="h-10 w-full rounded-xl border border-slate-200 px-3 text-sm font-semibold outline-none focus:border-[#da2527]"
                  />
                </div>
                <div className="md:col-span-4">
                  <label className="mb-1 block text-xs font-bold text-slate-700">Section ID</label>
                  <input
                    value={section.sectionId}
                    onChange={(e) => updateSection(idx, { sectionId: e.target.value })}
                    className="h-10 w-full rounded-xl border border-slate-200 px-3 font-mono text-xs outline-none focus:border-[#da2527]"
                  />
                </div>
                <div className="md:col-span-3">
                  <label className="mb-1 block text-xs font-bold text-slate-700">Thời lượng (phút)</label>
                  <input
                    type="number"
                    min={1}
                    value={section.durationMinutes}
                    onChange={(e) =>
                      updateSection(idx, { durationMinutes: Number(e.target.value) || 30 })
                    }
                    className="h-10 w-full rounded-xl border border-slate-200 px-3 text-sm font-bold outline-none focus:border-[#da2527]"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">Tiêu đề ngữ liệu</label>
                <input
                  value={section.stimulusTitle}
                  onChange={(e) => updateSection(idx, { stimulusTitle: e.target.value })}
                  placeholder="Tiêu đề bài đọc hoặc đoạn hội thoại..."
                  className="h-10 w-full rounded-xl border border-slate-200 px-3 text-sm outline-none focus:border-[#da2527]"
                />
              </div>

              {section.skill === 'Lesen' ? (
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-700">
                    Nội dung bài đọc tiếng Đức
                  </label>
                  <textarea
                    rows={5}
                    value={section.stimulusContent}
                    onChange={(e) => updateSection(idx, { stimulusContent: e.target.value })}
                    className="w-full rounded-xl border border-slate-200 p-3 text-sm outline-none focus:border-[#da2527]"
                  />
                </div>
              ) : (
                <div className="space-y-3">
                  <R2AudioDropzone
                    audioUrl={section.audioUrl}
                    defaultFolder={resolveDefaultAudioFolder(state.providerFormat, state.cefrLevel)}
                    onChangeAudioUrl={(nextUrl) => updateSection(idx, { audioUrl: nextUrl })}
                  />
                  <label className="inline-flex items-center gap-2 text-xs font-bold text-slate-700">
                    <input
                      type="checkbox"
                      checked={section.audioIncludesRepetition}
                      onChange={(e) =>
                        updateSection(idx, { audioIncludesRepetition: e.target.checked })
                      }
                      className="h-4 w-4 accent-[#da2527]"
                    />
                    <span>
                      audioIncludesRepetition — File audio đã gộp sẵn số lần phát lặp lại (chuẩn ÖSD/Goethe)
                    </span>
                  </label>
                </div>
              )}
            </div>
          ))}

          <div className="flex justify-between">
            <button
              type="button"
              onClick={() => setStep(1)}
              className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
            >
              ← Quay lại Bước 1
            </button>
            <button
              type="button"
              onClick={() => setStep(3)}
              className="rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-bold text-white hover:bg-slate-800"
            >
              Tiếp theo: Soạn câu hỏi &amp; SEO →
            </button>
          </div>
        </section>
      )}

      {/* STEP 3 */}
      {editorMode === 'form' && step === 3 && currentSection && (
        <section className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
            <div className="flex flex-wrap gap-2">
              {state.sections.map((sec, idx) => (
                <button
                  key={`${sec.sectionId}-${idx}`}
                  type="button"
                  onClick={() => setActiveSectionIdx(idx)}
                  className={`rounded-xl px-3.5 py-2 text-xs font-bold transition-all ${
                    safeSectionIdx === idx
                      ? 'bg-[#da2527] text-white'
                      : 'border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  {sec.skill}: {sec.title} ({sec.questions.length} câu)
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => addQuestion(safeSectionIdx)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-bold text-white hover:bg-slate-800"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Thêm câu hỏi vào phần này</span>
            </button>
          </div>

          <div className="space-y-4">
            {currentSection.questions.map((question, qIdx) => (
              <QuestionEditorCard
                key={`${question.id}-${qIdx}`}
                question={question}
                index={qIdx}
                onChange={(nextQ) => updateQuestion(safeSectionIdx, qIdx, nextQ)}
                onDelete={() => deleteQuestion(safeSectionIdx, qIdx)}
              />
            ))}
          </div>

          <div className="flex justify-start">
            <button
              type="button"
              onClick={() => setStep(2)}
              className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
            >
              ← Quay lại Bước 2
            </button>
          </div>
        </section>
      )}

      {/* Instant AI-Check Report Panel */}
      {aiReport && (
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
            <h3 className="text-sm font-extrabold text-slate-900">
              Kết quả Kiểm định AI-Check ({aiReport.passed ? 'ĐẠT' : 'CÓ LỖI CẦN SỬA'})
            </h3>
            <span className="font-mono text-xs text-slate-500">
              fill_in_blank: {aiReport.summary.fillInBlankCount} · multiple_select:{' '}
              {aiReport.summary.multipleSelectCount}
            </span>
          </div>
          <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
            {aiReport.checks.map((item) => (
              <div
                key={item.id}
                className={`rounded-xl border px-3 py-2 text-xs ${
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
        </section>
      )}

      {/* Sticky Footer Action Bar */}
      <div className="sticky bottom-3 z-20 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white/95 p-4 shadow-lg backdrop-blur-sm">
        <div className="text-xs font-bold text-slate-600">
          Thang điểm: Lesen <span className="text-slate-900">{Math.round(lesenPoints * 100) / 100}/{state.lesenMaxPoints}</span> ·
          Hören <span className="text-slate-900"> {Math.round(hoerenPoints * 100) / 100}/{state.hoerenMaxPoints}</span>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={saving || (editorMode === 'json' && Boolean(jsonSyntaxError))}
            onClick={() => void saveDraft(false)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-xs font-extrabold text-slate-800 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {saving && !checking ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Save className="h-4 w-4" />
            )}
            <span>{initialDraft?.workflowStatus === 'published' ? 'Lưu bản cập nhật' : 'Lưu Nháp'}</span>
          </button>

          <button
            type="button"
            disabled={saving || (editorMode === 'json' && Boolean(jsonSyntaxError))}
            onClick={() => void saveDraft(true)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#da2527] px-4 py-2.5 text-xs font-extrabold text-white shadow-xs hover:bg-[#b91c1c] disabled:cursor-not-allowed disabled:opacity-50"
          >
            {checking ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Sparkles className="h-4 w-4" />
            )}
            <span>Lưu &amp; Kiểm tra AI-Check</span>
          </button>
        </div>
      </div>

      <ImportJsonModal
        isOpen={importModalOpen}
        onClose={() => setImportModalOpen(false)}
      />
    </div>
  );
}
