'use client';

import {
  ArrowDown,
  ArrowUp,
  Archive,
  BookOpen,
  CheckCircle2,
  Database,
  Edit3,
  Eye,
  FileAudio,
  FolderOpen,
  Headphones,
  History,
  Layers,
  Mic2,
  PenTool,
  Plus,
  Rocket,
  Save,
  Trash2,
} from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useMemo, useState } from 'react';
import type {
  LearningLessonLevelCode,
  LearningLessonStatus,
  LearningLessonType,
} from '@shd/contracts';
import { hasPermission } from '../lib/permissions';
import type { AnyAdminRole } from '../lib/roles';
import type { AdminAuditRecord } from '../lib/server/audit';
import type { LearningLessonRecord } from '../lib/server/lessons-service';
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

type LessonTabKey = 'skill' | 'schreiben' | 'sprechen' | 'diktat' | 'roadmap';

interface VerifiedAudioAsset {
  id: string;
  storagePath: string;
  previewUrl: string;
  originalFilename: string | null;
}

const LESSON_STATUS_BADGE: Record<LearningLessonStatus, { label: string; tone: StatusTone }> = {
  draft: { label: 'Nháp (Không lên Web)', tone: 'neutral' },
  published: { label: 'Published (Hiển thị Web)', tone: 'success' },
  archived: { label: 'Archived (Đã ẩn)', tone: 'warning' },
};

const LESSON_TYPE_LABEL: Record<LearningLessonType, string> = {
  hoeren: 'Hören',
  lesen: 'Lesen',
  schreiben: 'Schreiben',
  sprechen: 'Sprechen',
  diktat: 'Diktat',
  shadowing: 'Shadowing',
};

function slugifyTitle(value: string): string {
  return value
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/gu, '')
    .replace(/[đĐ]/gu, 'd')
    .toLowerCase()
    .replace(/[^a-z0-9]+/gu, '-')
    .replace(/^-+|-+$/gu, '')
    .slice(0, 100);
}

function buildDefaultPayload(lessonType: LearningLessonType): Record<string, unknown> {
  if (lessonType === 'hoeren' || lessonType === 'lesen') {
    return {
      provider: 'ÖSD',
      teil: 'Teil 1',
      topic: 'Alltag',
      durationMinutes: 15,
      description: 'Bài luyện kỹ năng độc lập trên SHD.',
      content:
        lessonType === 'lesen'
          ? 'Beispieltext für Leseverstehen. Schreiben Sie hier den deutschen Lesetext.'
          : '',
      audioUrl: lessonType === 'hoeren' ? '/audio/osd-b1/test-01-teil-1.mp3' : '',
      transcript:
        lessonType === 'hoeren'
          ? [{ id: 'turn-1', speaker: 'A', textDe: 'Guten Tag!', textVi: 'Xin chào!' }]
          : [],
      questions: [
        {
          id: 'q-1',
          prompt: 'Was ist richtig?',
          options: [
            { id: 'A', text: 'Option A' },
            { id: 'B', text: 'Option B' },
          ],
          correctOption: 'A',
          explanation: 'Giải thích đáp án chuẩn tiếng Việt.',
          keywords: ['Alltag'],
        },
      ],
      vocabulary: [],
    };
  }
  if (lessonType === 'schreiben') {
    return {
      examProvider: 'goethe_b1',
      part: 1,
      partLabel: 'Aufgabe 1',
      taskType: 'INFORMAL_EMAIL',
      topic: 'Giao tiếp & đời sống',
      durationSeconds: 1200,
      durationScope: 'TASK',
      instructionDe: 'Schreiben Sie eine E-Mail an Ihre Freundin.',
      instructionVi: 'Hãy viết email thân mật theo gợi ý.',
      bulletPoints: ['Punkt 1 · Lý do viết thư'],
      requirements: [{ textDe: 'Schreiben Sie etwas zum Thema.', textVi: 'Viết về chủ đề', functionLabel: 'Punkt 1' }],
      writingTarget: { approximateWords: 80, register: 'informal', textTypeLabel: 'E-Mail thân mật' },
      outline: [{ section: 'Einleitung', suggestionDe: 'Liebe ..., wie geht es dir?', tipVi: 'Mở bài ngắn gọn' }],
      modelAnswer: { textDe: 'Liebe Anna,\n\nwie geht es dir?\n\nLiebe Grüße\nMinh', textVi: 'Anna thân mến...' },
      redemittel: [{ phraseDe: 'Wie geht es dir?', phraseVi: 'Bạn khỏe không?', category: 'Mở bài' }],
    };
  }
  if (lessonType === 'sprechen') {
    return {
      examProvider: 'goethe_b1',
      part: 1,
      taskType: 'PLAN_DIALOG',
      topic: 'Lập kế hoạch cùng bạn thi',
      durationSeconds: 180,
      instructionDe: 'Planen Sie gemeinsam einen Ausflug.',
      instructionVi: 'Bài mẫu tự học Speaking (không AI chấm nói).',
      bulletPoints: ['Wann?', 'Wo?', 'Was mitbringen?'],
      dialogueTurns: [
        { speaker: 'A', textDe: 'Hallo! Wann hast du Zeit?', textVi: 'Chào! Khi nào bạn rảnh?', functionLabel: 'MỞ ĐẦU' },
        { speaker: 'B', textDe: 'Am Samstagvormittag.', textVi: 'Sáng thứ Bảy.', functionLabel: 'ĐỀ XUẤT' },
      ],
      redemittel: [{ phraseDe: 'Wie wäre es mit ...?', phraseVi: 'Còn ... thì sao?', category: 'Đề xuất' }],
      audioUrl: '',
      isSelfStudySample: true,
    };
  }
  return {
    subtitle: 'Luyện nghe chép chính tả & Shadowing từng câu',
    mode: lessonType === 'shadowing' ? 'shadowing' : 'diktat',
    items: [
      {
        id: 'item-1',
        textDe: 'Guten Morgen, wie geht es Ihnen heute?',
        textVi: 'Chào buổi sáng, hôm nay bạn thế nào?',
        voice: 'male',
        audioUrl: '/audio/diktat/nam-001.mp3',
        startSec: lessonType === 'shadowing' ? 0 : null,
        endSec: lessonType === 'shadowing' ? 3.5 : null,
        vocabulary: [],
      },
    ],
  };
}

export function LessonsClient({
  initialLessons,
  initialAuditLogs,
  userRole,
  defaultTab = 'skill',
}: {
  initialLessons: LearningLessonRecord[];
  initialAuditLogs: AdminAuditRecord[];
  userRole: AnyAdminRole;
  defaultTab?: LessonTabKey;
}) {
  const router = useRouter();
  const [lessons, setLessons] = useState<LearningLessonRecord[]>(initialLessons);
  const [activeTab, setActiveTab] = useState<LessonTabKey>(defaultTab);
  const [query, setQuery] = useState('');
  const [levelFilter, setLevelFilter] = useState<'all' | LearningLessonLevelCode>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | LearningLessonStatus>('all');
  const [page, setPage] = useState(1);

  const [busyId, setBusyId] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);
  const [reordering, setReordering] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [previewLessonId, setPreviewLessonId] = useState<string | null>(null);
  const [auditOpen, setAuditOpen] = useState(false);
  const [archiveTarget, setArchiveTarget] = useState<LearningLessonRecord | null>(null);

  // Create / Edit Modal state
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingLesson, setEditingLesson] = useState<LearningLessonRecord | null>(null);
  const [formType, setFormType] = useState<LearningLessonType>('lesen');
  const [formTitle, setFormTitle] = useState('');
  const [formSlug, setFormSlug] = useState('');
  const [formLevel, setFormLevel] = useState<LearningLessonLevelCode>('B1');
  const [formStandard, setFormStandard] = useState('oesd');
  const [formSummary, setFormSummary] = useState('');
  const [formOrder, setFormOrder] = useState(10);
  const [formPayload, setFormPayload] = useState<Record<string, unknown>>(() =>
    buildDefaultPayload('lesen'),
  );
  const [payloadJsonText, setPayloadJsonText] = useState(() =>
    JSON.stringify(buildDefaultPayload('lesen'), null, 2),
  );
  const [editorMode, setEditorMode] = useState<'structured' | 'json'>('structured');
  const [savingForm, setSavingForm] = useState(false);

  // R2 Audio Picker
  const [vaultAudio, setVaultAudio] = useState<VerifiedAudioAsset[]>([]);
  const [vaultOpen, setVaultOpen] = useState(false);

  const canManage = hasPermission(userRole, 'lessons:manage');
  const pageSize = 15;

  const stats = useMemo(
    () => ({
      total: lessons.length,
      published: lessons.filter((l) => l.status === 'published').length,
      draft: lessons.filter((l) => l.status === 'draft').length,
      archived: lessons.filter((l) => l.status === 'archived').length,
    }),
    [lessons],
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return lessons
      .filter((l) => {
        if (activeTab === 'skill' && l.lessonType !== 'hoeren' && l.lessonType !== 'lesen') return false;
        if (activeTab === 'schreiben' && l.lessonType !== 'schreiben') return false;
        if (activeTab === 'sprechen' && l.lessonType !== 'sprechen') return false;
        if (activeTab === 'diktat' && l.lessonType !== 'diktat' && l.lessonType !== 'shadowing') return false;
        if (levelFilter !== 'all' && l.levelCode !== levelFilter) return false;
        if (statusFilter !== 'all' && l.status !== statusFilter) return false;
        if (q) {
          return (
            l.title.toLowerCase().includes(q) ||
            l.slug.toLowerCase().includes(q) ||
            l.summary.toLowerCase().includes(q)
          );
        }
        return true;
      })
      .sort((a, b) => a.displayOrder - b.displayOrder || b.updatedAt.localeCompare(a.updatedAt));
  }, [lessons, activeTab, levelFilter, statusFilter, query]);

  const pagedRows = useMemo(
    () => filtered.slice((page - 1) * pageSize, page * pageSize),
    [filtered, page],
  );

  const previewLesson = lessons.find((l) => l.id === previewLessonId) ?? null;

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
          typeof log.metadata?.slug === 'string'
            ? log.metadata.slug
            : typeof log.metadata?.importedCount === 'number'
              ? `Imported ${log.metadata.importedCount} static lessons`
              : null,
      })),
    [initialAuditLogs],
  );

  async function refreshLessons() {
    const res = await fetch('/api/v1/lessons', { cache: 'no-store' });
    if (res.ok) {
      const data = (await res.json()) as { items?: LearningLessonRecord[] };
      if (Array.isArray(data.items)) {
        setLessons(data.items);
      }
    }
    router.refresh();
  }

  async function loadVerifiedAudio() {
    setVaultOpen((prev) => !prev);
    if (vaultAudio.length > 0) return;
    try {
      const res = await fetch('/api/v1/media?type=audio_mp3&status=verified', { cache: 'no-store' });
      const data = (await res.json()) as { items?: VerifiedAudioAsset[] };
      setVaultAudio(Array.isArray(data.items) ? data.items : []);
    } catch {
      setVaultAudio([]);
    }
  }

  function openCreateModal() {
    const defaultType: LearningLessonType =
      activeTab === 'schreiben'
        ? 'schreiben'
        : activeTab === 'sprechen'
          ? 'sprechen'
          : activeTab === 'diktat'
            ? 'diktat'
            : 'lesen';
    const initial = buildDefaultPayload(defaultType);
    setEditingLesson(null);
    setFormType(defaultType);
    setFormTitle('');
    setFormSlug('');
    setFormLevel('B1');
    setFormStandard('oesd');
    setFormSummary('');
    setFormOrder(lessons.length * 5 + 10);
    setFormPayload(initial);
    setPayloadJsonText(JSON.stringify(initial, null, 2));
    setEditorMode('structured');
    setErrorMsg(null);
    setEditorOpen(true);
  }

  function openEditModal(lesson: LearningLessonRecord) {
    setEditingLesson(lesson);
    setFormType(lesson.lessonType);
    setFormTitle(lesson.title);
    setFormSlug(lesson.slug);
    setFormLevel(lesson.levelCode);
    setFormStandard(lesson.examStandardCode ?? '');
    setFormSummary(lesson.summary);
    setFormOrder(lesson.displayOrder);
    setFormPayload(lesson.payload);
    setPayloadJsonText(JSON.stringify(lesson.payload, null, 2));
    setEditorMode('structured');
    setErrorMsg(null);
    setEditorOpen(true);
  }

  function syncFormPayload(next: Record<string, unknown>) {
    setFormPayload(next);
    setPayloadJsonText(JSON.stringify(next, null, 2));
  }

  async function handleSaveLesson() {
    if (!canManage) return;
    setErrorMsg(null);
    setNotice(null);

    let effectivePayload = formPayload;
    if (editorMode === 'json') {
      try {
        const parsed = JSON.parse(payloadJsonText) as unknown;
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
          setErrorMsg('JSON payload phải là một Object hợp lệ.');
          return;
        }
        effectivePayload = parsed as Record<string, unknown>;
      } catch {
        setErrorMsg('JSON payload không đúng cú pháp.');
        return;
      }
    }

    const cleanTitle = formTitle.trim();
    const cleanSlug = (formSlug.trim() || slugifyTitle(cleanTitle)).toLowerCase();
    if (cleanTitle.length < 3) {
      setErrorMsg('Tiêu đề bài học tối thiểu 3 ký tự.');
      return;
    }

    setSavingForm(true);
    try {
      const targetUrl = editingLesson ? `/api/v1/lessons/${editingLesson.id}` : '/api/v1/lessons';
      const method = editingLesson ? 'PATCH' : 'POST';
      const bodyPayload = editingLesson
        ? {
            slug: cleanSlug,
            levelCode: formLevel,
            examStandardCode: formStandard.trim() || null,
            title: cleanTitle,
            summary: formSummary,
            displayOrder: Number(formOrder),
            payload: effectivePayload,
          }
        : {
            slug: cleanSlug,
            lessonType: formType,
            levelCode: formLevel,
            examStandardCode: formStandard.trim() || null,
            title: cleanTitle,
            summary: formSummary,
            displayOrder: Number(formOrder),
            payload: effectivePayload,
          };

      const res = await fetch(targetUrl, {
        method,
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(bodyPayload),
      });
      const data = (await res.json()) as { lesson?: LearningLessonRecord; detail?: string };
      if (!res.ok || !data.lesson) {
        setErrorMsg(data.detail ?? 'Không thể lưu bài học.');
        return;
      }

      setNotice(
        editingLesson
          ? `Đã cập nhật bài học "${data.lesson.title}".`
          : `Đã tạo bản nháp bài học "${data.lesson.title}" (chưa công khai ra Web).`,
      );
      setEditorOpen(false);
      await refreshLessons();
    } catch {
      setErrorMsg('Lỗi mạng khi lưu bài học.');
    } finally {
      setSavingForm(false);
    }
  }

  async function handlePublish(lesson: LearningLessonRecord) {
    if (!canManage) return;
    setBusyId(lesson.id);
    setErrorMsg(null);
    setNotice(null);
    try {
      const res = await fetch(`/api/v1/lessons/${lesson.id}/publish`, { method: 'POST' });
      const data = (await res.json()) as { lesson?: LearningLessonRecord; detail?: string };
      if (!res.ok || !data.lesson) {
        setErrorMsg(data.detail ?? 'Không thể xuất bản bài học.');
        return;
      }
      setNotice(`Đã xuất bản "${data.lesson.title}" lên hệ thống học tập công khai.`);
      await refreshLessons();
    } catch {
      setErrorMsg('Lỗi mạng khi xuất bản bài học.');
    } finally {
      setBusyId(null);
    }
  }

  async function handleConfirmArchive() {
    if (!archiveTarget || !canManage) return;
    setBusyId(archiveTarget.id);
    setErrorMsg(null);
    setNotice(null);
    try {
      const res = await fetch(`/api/v1/lessons/${archiveTarget.id}/archive`, { method: 'POST' });
      const data = (await res.json()) as { lesson?: LearningLessonRecord; detail?: string };
      if (!res.ok || !data.lesson) {
        setErrorMsg(data.detail ?? 'Không thể lưu trữ bài học.');
        return;
      }
      setNotice(`Đã ẩn "${data.lesson.title}" khỏi Web học viên.`);
      setArchiveTarget(null);
      await refreshLessons();
    } catch {
      setErrorMsg('Lỗi mạng khi lưu trữ bài học.');
    } finally {
      setBusyId(null);
    }
  }

  async function handleDelete(lesson: LearningLessonRecord) {
    if (!canManage) return;
    setBusyId(lesson.id);
    setErrorMsg(null);
    setNotice(null);
    try {
      const res = await fetch(`/api/v1/lessons/${lesson.id}`, { method: 'DELETE' });
      const data = (await res.json()) as { detail?: string };
      if (!res.ok) {
        setErrorMsg(data.detail ?? 'Không thể xóa bài học.');
        return;
      }
      setNotice(`Đã xóa bài học "${lesson.title}".`);
      await refreshLessons();
    } catch {
      setErrorMsg('Lỗi mạng khi xóa bài học.');
    } finally {
      setBusyId(null);
    }
  }

  async function handleMoveOrder(lesson: LearningLessonRecord, direction: 'up' | 'down') {
    if (!canManage) return;
    const idx = filtered.findIndex((item) => item.id === lesson.id);
    const swapIdx = direction === 'up' ? idx - 1 : idx + 1;
    if (idx < 0 || swapIdx < 0 || swapIdx >= filtered.length) return;

    const target = filtered[swapIdx]!;
    const nextOrderA = target.displayOrder === lesson.displayOrder ? (direction === 'up' ? lesson.displayOrder - 1 : lesson.displayOrder + 1) : target.displayOrder;
    const nextOrderB = lesson.displayOrder;

    setReordering(true);
    setErrorMsg(null);
    try {
      const res = await fetch('/api/v1/lessons/reorder', {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          items: [
            { id: lesson.id, displayOrder: nextOrderA },
            { id: target.id, displayOrder: nextOrderB },
          ],
        }),
      });
      const data = (await res.json()) as { detail?: string };
      if (!res.ok) {
        setErrorMsg(data.detail ?? 'Không thể sắp xếp thứ tự bài học.');
        return;
      }
      setNotice(`Đã cập nhật thứ tự lộ trình CEFR cho "${lesson.title}".`);
      await refreshLessons();
    } catch {
      setErrorMsg('Lỗi mạng khi sắp xếp thứ tự.');
    } finally {
      setReordering(false);
    }
  }

  async function handleImportStatic() {
    if (!canManage) return;
    setImporting(true);
    setErrorMsg(null);
    setNotice(null);
    try {
      const res = await fetch('/api/v1/lessons/import-static', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ initialStatus: 'published' }),
      });
      const data = (await res.json()) as {
        importedCount?: number;
        skippedCount?: number;
        totalSeeds?: number;
        error?: string;
        detail?: string;
      };
      if (!res.ok) {
        const prefix = data.error ? `[${data.error}] ` : '';
        setErrorMsg(`${prefix}${data.detail ?? 'Không thể nạp học liệu tĩnh.'}`);
        return;
      }
      setNotice(
        `Đã nạp ${data.importedCount ?? 0} bài học vào hệ thống (bỏ qua ${data.skippedCount ?? 0} bài đã tồn tại).`,
      );
      await refreshLessons();
    } catch {
      setErrorMsg('Lỗi kết nối khi import học liệu tĩnh.');
    } finally {
      setImporting(false);
    }
  }

  const columns: DataTableColumn<LearningLessonRecord>[] = [
    {
      key: 'order',
      header: 'Thứ tự',
      render: (row) => (
        <span className="font-mono text-xs font-extrabold text-slate-600">#{row.displayOrder}</span>
      ),
    },
    {
      key: 'lesson',
      header: 'Bài học & Kỹ năng',
      render: (row) => (
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-extrabold text-slate-700">
              {LESSON_TYPE_LABEL[row.lessonType]}
            </span>
            <span className="rounded-md bg-rose-50 px-2 py-0.5 text-[11px] font-extrabold text-[#da2527]">
              {row.levelCode}
            </span>
            {row.examStandardCode && (
              <span className="font-mono text-[11px] text-slate-500">{row.examStandardCode}</span>
            )}
          </div>
          <p className="font-bold text-slate-900">{row.title}</p>
          <p className="font-mono text-xs text-slate-500">{row.slug}</p>
        </div>
      ),
    },
    {
      key: 'status',
      header: 'Trạng thái',
      render: (row) => {
        const meta = LESSON_STATUS_BADGE[row.status];
        return <StatusBadge label={meta.label} tone={meta.tone} dot />;
      },
    },
    {
      key: 'media',
      header: 'Audio R2 / Nội dung',
      render: (row) => {
        const itemsCount = Array.isArray(row.payload?.items) ? row.payload.items.length : null;
        const audio =
          row.audioStoragePath ??
          (typeof row.payload?.audioUrl === 'string' ? row.payload.audioUrl : null);
        return (
          <div className="text-xs text-slate-600">
            {itemsCount !== null && <p className="font-semibold">{itemsCount} câu</p>}
            {audio ? (
              <p className="max-w-[200px] truncate font-mono text-[11px] text-emerald-700">{audio}</p>
            ) : (
              <p className="text-slate-400">Không có audio chính</p>
            )}
          </div>
        );
      },
    },
    {
      key: 'actions',
      header: 'Thao tác',
      align: 'right',
      render: (row) => {
        const isBusy = busyId === row.id || reordering;
        return (
          <div className="flex flex-wrap items-center justify-end gap-1.5">
            {activeTab === 'roadmap' && canManage && (
              <>
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => void handleMoveOrder(row, 'up')}
                  title="Tăng thứ tự ưu tiên"
                  className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-600 hover:bg-slate-50 disabled:opacity-40"
                >
                  <ArrowUp className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => void handleMoveOrder(row, 'down')}
                  title="Giảm thứ tự ưu tiên"
                  className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-600 hover:bg-slate-50 disabled:opacity-40"
                >
                  <ArrowDown className="h-3.5 w-3.5" />
                </button>
              </>
            )}

            <button
              type="button"
              onClick={() => setPreviewLessonId(previewLessonId === row.id ? null : row.id)}
              className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
            >
              <Eye className="h-3.5 w-3.5" />
              <span>Xem</span>
            </button>

            {canManage && (
              <>
                <button
                  type="button"
                  onClick={() => openEditModal(row)}
                  className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
                >
                  <Edit3 className="h-3.5 w-3.5" />
                  <span>Sửa</span>
                </button>

                {row.status !== 'published' && (
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => void handlePublish(row)}
                    className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 px-2.5 py-1.5 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-40"
                  >
                    <Rocket className="h-3.5 w-3.5" />
                    <span>Publish</span>
                  </button>
                )}

                {row.status === 'published' ? (
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => setArchiveTarget(row)}
                    className="inline-flex items-center gap-1 rounded-xl border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-xs font-bold text-amber-800 hover:bg-amber-100 disabled:opacity-40"
                  >
                    <Archive className="h-3.5 w-3.5" />
                    <span>Ẩn</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => void handleDelete(row)}
                    className="inline-flex items-center rounded-xl border border-slate-200 p-1.5 text-slate-400 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600 disabled:opacity-40"
                    title="Xóa bản nháp/lưu trữ"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </>
            )}
          </div>
        );
      },
    },
  ];

  const tabs: Array<{ key: LessonTabKey; label: string; icon: typeof Headphones }> = [
    { key: 'skill', label: 'M05.01 · Hören & Lesen', icon: Headphones },
    { key: 'schreiben', label: 'M05.02 · Schreiben', icon: PenTool },
    { key: 'sprechen', label: 'M05.03 · Sprechen', icon: Mic2 },
    { key: 'diktat', label: 'M05.04 · Diktat & Shadowing', icon: FileAudio },
    { key: 'roadmap', label: 'M05.05 · Lộ trình CEFR', icon: Layers },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-[#da2527]">
            M05 · Quản lý Bài học 4 kỹ năng, Diktat/Shadowing &amp; Lộ trình CEFR
          </p>
          <h1 className="mt-1 text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">
            Kho Bài học &amp; Lộ trình Tự học
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Chỉ bài học trạng thái <strong>Published</strong> mới hiển thị trên Website học viên; mọi bản <strong>Nháp</strong> và <strong>Archived</strong> bị lọc hoàn toàn khỏi Web công khai.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setAuditOpen(true)}
            className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-bold text-slate-800 hover:bg-slate-50"
          >
            <History className="h-4 w-4 text-[#da2527]" />
            <span>Audit Log ({auditItems.length})</span>
          </button>

          {canManage && (
            <>
              <button
                type="button"
                disabled={importing}
                onClick={() => void handleImportStatic()}
                className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-bold text-slate-800 hover:border-[#da2527] hover:text-[#da2527] disabled:opacity-45"
              >
                <Database className="h-4 w-4 text-[#da2527]" />
                <span>{importing ? 'Đang nạp...' : 'Nạp học liệu mẫu từ Web'}</span>
              </button>

              <button
                type="button"
                onClick={openCreateModal}
                className="inline-flex items-center gap-2 rounded-xl bg-[#da2527] px-4 py-2 text-xs font-bold text-white hover:bg-[#b91c1c]"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                <span>Thêm bài học mới</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Stats */}
      <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          <p className="text-xs font-bold text-slate-500">Tổng bài học hệ thống</p>
          <p className="mt-1 text-2xl font-black text-slate-900">{stats.total}</p>
        </div>
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50/40 p-4 shadow-xs">
          <p className="text-xs font-bold text-emerald-700">Đang Published (Web)</p>
          <p className="mt-1 text-2xl font-black text-emerald-800">{stats.published}</p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          <p className="text-xs font-bold text-slate-500">Bản Nháp (Ẩn khỏi Web)</p>
          <p className="mt-1 text-2xl font-black text-slate-700">{stats.draft}</p>
        </div>
        <div className="rounded-2xl border border-amber-200 bg-amber-50/40 p-4 shadow-xs">
          <p className="text-xs font-bold text-amber-800">Đã lưu trữ (Archived)</p>
          <p className="mt-1 text-2xl font-black text-amber-900">{stats.archived}</p>
        </div>
      </section>

      {/* 5 Tabs M05.01-M05.05 */}
      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => {
                setActiveTab(tab.key);
                setPage(1);
              }}
              className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-extrabold transition-all ${
                active
                  ? 'bg-[#da2527] text-white shadow-xs'
                  : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              <Icon className="h-4 w-4" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      <FilterBar
        searchValue={query}
        onSearchChange={(val) => {
          setQuery(val);
          setPage(1);
        }}
        searchPlaceholder="Tìm tiêu đề, slug, mô tả..."
        filters={[
          {
            key: 'level',
            label: 'Lọc CEFR',
            value: levelFilter,
            onChange: (val) => {
              setLevelFilter(val as typeof levelFilter);
              setPage(1);
            },
            options: [
              { value: 'all', label: 'Mọi trình độ CEFR' },
              { value: 'A1', label: 'A1' },
              { value: 'A2', label: 'A2' },
              { value: 'B1', label: 'B1' },
              { value: 'B2', label: 'B2' },
            ],
          },
          {
            key: 'status',
            label: 'Lọc trạng thái',
            value: statusFilter,
            onChange: (val) => {
              setStatusFilter(val as typeof statusFilter);
              setPage(1);
            },
            options: [
              { value: 'all', label: 'Mọi trạng thái' },
              { value: 'published', label: 'Published (Công khai)' },
              { value: 'draft', label: 'Draft (Nháp nội bộ)' },
              { value: 'archived', label: 'Archived (Đã ẩn)' },
            ],
          },
        ]}
        onReset={() => {
          setQuery('');
          setLevelFilter('all');
          setStatusFilter('all');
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
        emptyTitle="Chưa có bài học nào trong nhóm này"
        emptyDescription="Nhấn 'Nạp học liệu mẫu từ Web' để đồng bộ 11 gói Diktat, 8 Schreiben, 9 Sprechen hoặc tạo mới."
        pagination={{
          page,
          pageSize,
          total: filtered.length,
          onPageChange: setPage,
        }}
      />

      {/* Preview Drawer / Panel */}
      {previewLesson && (
        <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
            <div className="flex items-center gap-2">
              <BookOpen className="h-4 w-4 text-[#da2527]" />
              <h2 className="text-base font-extrabold text-slate-900">
                Xem trước: {previewLesson.title}
              </h2>
              <StatusBadge
                label={LESSON_STATUS_BADGE[previewLesson.status].label}
                tone={LESSON_STATUS_BADGE[previewLesson.status].tone}
              />
            </div>
            <button
              type="button"
              onClick={() => setPreviewLessonId(null)}
              className="rounded-lg border border-slate-200 px-3 py-1 text-xs font-bold text-slate-600"
            >
              Đóng
            </button>
          </div>

          {typeof previewLesson.payload?.audioUrl === 'string' &&
            previewLesson.payload.audioUrl.trim() && (
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                <p className="mb-1 text-xs font-bold text-slate-600">
                  Nghe thử Audio R2 ({previewLesson.payload.audioUrl})
                </p>
                <audio controls src={previewLesson.payload.audioUrl} className="w-full" />
              </div>
            )}

          {previewLesson.lessonType === 'sprechen' && (
            <p className="rounded-xl bg-sky-50 px-3 py-2 text-xs font-semibold text-sky-900">
              Lưu ý học thuật: Bài mẫu Sprechen chỉ phục vụ tự học với audio mẫu &amp; Redemittel, không tự động chấm giọng nói bằng AI.
            </p>
          )}

          <pre className="max-h-72 overflow-auto rounded-xl border border-slate-200 bg-slate-950 p-3 text-xs text-emerald-300">
            {JSON.stringify(previewLesson.payload, null, 2)}
          </pre>
        </section>
      )}

      {/* Create / Edit Modal */}
      {editorOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
        >
          <div className="flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
              <div>
                <h2 className="text-base font-extrabold text-slate-900">
                  {editingLesson ? `Chỉnh sửa bài học: ${editingLesson.title}` : 'Tạo bài học mới'}
                </h2>
                <p className="text-xs text-slate-500">
                  Kiểm tra Zod schema @shd/contracts và đồng bộ Audio R2.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    setEditorMode((prev) => (prev === 'structured' ? 'json' : 'structured'))
                  }
                  className="rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
                >
                  {editorMode === 'structured' ? 'Chuyển sửa JSON' : 'Chuyển Form nhanh'}
                </button>
                <button
                  type="button"
                  onClick={() => setEditorOpen(false)}
                  className="rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-bold text-slate-600"
                >
                  Đóng
                </button>
              </div>
            </div>

            <div className="flex-1 space-y-4 overflow-y-auto px-6 py-5 text-xs">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <label className="space-y-1 font-bold text-slate-700">
                  <span>Loại bài học</span>
                  <select
                    disabled={Boolean(editingLesson)}
                    value={formType}
                    onChange={(e) => {
                      const next = e.target.value as LearningLessonType;
                      setFormType(next);
                      syncFormPayload(buildDefaultPayload(next));
                    }}
                    className="h-9 w-full rounded-xl border border-slate-200 bg-white px-2.5 font-semibold disabled:bg-slate-100"
                  >
                    <option value="hoeren">Hören (Nghe)</option>
                    <option value="lesen">Lesen (Đọc)</option>
                    <option value="schreiben">Schreiben (Viết)</option>
                    <option value="sprechen">Sprechen (Nói tự học)</option>
                    <option value="diktat">Diktat (Chính tả)</option>
                    <option value="shadowing">Shadowing (Nhại giọng)</option>
                  </select>
                </label>

                <label className="space-y-1 font-bold text-slate-700">
                  <span>Trình độ CEFR</span>
                  <select
                    value={formLevel}
                    onChange={(e) => setFormLevel(e.target.value as LearningLessonLevelCode)}
                    className="h-9 w-full rounded-xl border border-slate-200 bg-white px-2.5 font-semibold"
                  >
                    <option value="A1">A1</option>
                    <option value="A2">A2</option>
                    <option value="B1">B1</option>
                    <option value="B2">B2</option>
                  </select>
                </label>

                <label className="space-y-1 font-bold text-slate-700">
                  <span>Thứ tự lộ trình CEFR</span>
                  <input
                    type="number"
                    min={0}
                    max={99999}
                    value={formOrder}
                    onChange={(e) => setFormOrder(Number(e.target.value))}
                    className="h-9 w-full rounded-xl border border-slate-200 px-2.5 font-mono"
                  />
                </label>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="space-y-1 font-bold text-slate-700">
                  <span>Tiêu đề bài học</span>
                  <input
                    value={formTitle}
                    onChange={(e) => {
                      setFormTitle(e.target.value);
                      if (!editingLesson && !formSlug) {
                        setFormSlug(slugifyTitle(e.target.value));
                      }
                    }}
                    placeholder="Ví dụ: Luyện nghe thông báo sân bay"
                    className="h-9 w-full rounded-xl border border-slate-200 px-3"
                  />
                </label>
                <label className="space-y-1 font-bold text-slate-700">
                  <span>Slug (URL định danh)</span>
                  <input
                    value={formSlug}
                    onChange={(e) => setFormSlug(e.target.value)}
                    placeholder="hoeren-b1-flughafen"
                    className="h-9 w-full rounded-xl border border-slate-200 px-3 font-mono"
                  />
                </label>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="space-y-1 font-bold text-slate-700">
                  <span>Chuẩn khảo thí</span>
                  <input
                    value={formStandard}
                    onChange={(e) => setFormStandard(e.target.value)}
                    placeholder="oesd / goethe / telc / shd"
                    className="h-9 w-full rounded-xl border border-slate-200 px-3"
                  />
                </label>
                <label className="space-y-1 font-bold text-slate-700">
                  <span>Mô tả tóm tắt</span>
                  <input
                    value={formSummary}
                    onChange={(e) => setFormSummary(e.target.value)}
                    placeholder="Mô tả ngắn hiển thị trên thẻ bài học..."
                    className="h-9 w-full rounded-xl border border-slate-200 px-3"
                  />
                </label>
              </div>

              {editorMode === 'structured' ? (
                <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/70 p-4">
                  {(formType === 'hoeren' || formType === 'sprechen' || formType === 'diktat' || formType === 'shadowing') && (
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-slate-700">Audio R2 đính kèm (.mp3)</span>
                        <button
                          type="button"
                          onClick={() => void loadVerifiedAudio()}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-bold text-slate-700 hover:border-[#da2527] hover:text-[#da2527]"
                        >
                          <FolderOpen className="h-3.5 w-3.5" />
                          <span>Chọn từ Kho R2 (/media)</span>
                        </button>
                      </div>
                      <input
                        value={String(formPayload.audioUrl ?? '')}
                        onChange={(e) => syncFormPayload({ ...formPayload, audioUrl: e.target.value })}
                        placeholder="/audio/osd-b1/test-01-teil-1.mp3"
                        className="h-9 w-full rounded-xl border border-slate-200 bg-white px-3 font-mono"
                      />
                      {vaultOpen && (
                        <div className="max-h-36 overflow-y-auto rounded-xl border border-slate-200 bg-white p-2">
                          {vaultAudio.length === 0 ? (
                            <p className="text-center text-slate-400">Chưa có tệp audio verified trong Kho R2.</p>
                          ) : (
                            vaultAudio.map((a) => (
                              <button
                                key={a.id}
                                type="button"
                                onClick={() => {
                                  syncFormPayload({ ...formPayload, audioUrl: a.storagePath });
                                  setVaultOpen(false);
                                }}
                                className="flex w-full items-center justify-between rounded-lg px-2 py-1 text-left font-mono hover:bg-slate-50"
                              >
                                <span className="truncate">{a.storagePath}</span>
                                <span className="font-sans font-bold text-[#da2527]">Chọn</span>
                              </button>
                            ))
                          )}
                        </div>
                      )}
                    </div>
                  )}

                  {formType === 'lesen' && (
                    <label className="block space-y-1 font-bold text-slate-700">
                      <span>Văn bản ngữ liệu bài đọc (Tiếng Đức)</span>
                      <textarea
                        rows={5}
                        value={String(formPayload.content ?? '')}
                        onChange={(e) => syncFormPayload({ ...formPayload, content: e.target.value })}
                        className="w-full rounded-xl border border-slate-200 bg-white p-3 font-normal"
                      />
                    </label>
                  )}

                  {(formType === 'schreiben' || formType === 'sprechen') && (
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <label className="space-y-1 font-bold text-slate-700">
                        <span>Đề bài tiếng Đức (instructionDe)</span>
                        <textarea
                          rows={3}
                          value={String(formPayload.instructionDe ?? '')}
                          onChange={(e) =>
                            syncFormPayload({ ...formPayload, instructionDe: e.target.value })
                          }
                          className="w-full rounded-xl border border-slate-200 bg-white p-2.5 font-normal"
                        />
                      </label>
                      <label className="space-y-1 font-bold text-slate-700">
                        <span>Hướng dẫn tiếng Việt (instructionVi)</span>
                        <textarea
                          rows={3}
                          value={String(formPayload.instructionVi ?? '')}
                          onChange={(e) =>
                            syncFormPayload({ ...formPayload, instructionVi: e.target.value })
                          }
                          className="w-full rounded-xl border border-slate-200 bg-white p-2.5 font-normal"
                        />
                      </label>
                    </div>
                  )}

                  {formType === 'schreiben' && (
                    <label className="block space-y-1 font-bold text-slate-700">
                      <span>Bài mẫu tiếng Đức (Musterantwort)</span>
                      <textarea
                        rows={4}
                        value={String(
                          (formPayload.modelAnswer as { textDe?: string } | undefined)?.textDe ?? '',
                        )}
                        onChange={(e) =>
                          syncFormPayload({
                            ...formPayload,
                            modelAnswer: {
                              ...((formPayload.modelAnswer as Record<string, unknown>) ?? {}),
                              textDe: e.target.value,
                            },
                          })
                        }
                        className="w-full rounded-xl border border-slate-200 bg-white p-2.5 font-normal"
                      />
                    </label>
                  )}

                  {(formType === 'diktat' || formType === 'shadowing') && (
                    <div className="space-y-2">
                      <p className="font-bold text-slate-800">
                        Câu luyện đầu tiên (hỗ trợ mốc startSec / endSec cho Shadowing):
                      </p>
                      {Array.isArray(formPayload.items) &&
                        formPayload.items[0] &&
                        typeof formPayload.items[0] === 'object' && (
                          <div className="grid grid-cols-1 gap-2 sm:grid-cols-4">
                            <input
                              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 sm:col-span-2"
                              placeholder="Câu tiếng Đức..."
                              value={String((formPayload.items[0] as Record<string, unknown>).textDe ?? '')}
                              onChange={(e) => {
                                const items = [...(formPayload.items as Array<Record<string, unknown>>)];
                                items[0] = { ...items[0], textDe: e.target.value };
                                syncFormPayload({ ...formPayload, items });
                              }}
                            />
                            <input
                              type="number"
                              step="0.1"
                              placeholder="startSec (vd 0)"
                              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono"
                              value={
                                (formPayload.items[0] as Record<string, unknown>).startSec === null ||
                                (formPayload.items[0] as Record<string, unknown>).startSec === undefined
                                  ? ''
                                  : String((formPayload.items[0] as Record<string, unknown>).startSec)
                              }
                              onChange={(e) => {
                                const items = [...(formPayload.items as Array<Record<string, unknown>>)];
                                items[0] = {
                                  ...items[0],
                                  startSec: e.target.value === '' ? null : Number(e.target.value),
                                };
                                syncFormPayload({ ...formPayload, items });
                              }}
                            />
                            <input
                              type="number"
                              step="0.1"
                              placeholder="endSec (> startSec)"
                              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono"
                              value={
                                (formPayload.items[0] as Record<string, unknown>).endSec === null ||
                                (formPayload.items[0] as Record<string, unknown>).endSec === undefined
                                  ? ''
                                  : String((formPayload.items[0] as Record<string, unknown>).endSec)
                              }
                              onChange={(e) => {
                                const items = [...(formPayload.items as Array<Record<string, unknown>>)];
                                items[0] = {
                                  ...items[0],
                                  endSec: e.target.value === '' ? null : Number(e.target.value),
                                };
                                syncFormPayload({ ...formPayload, items });
                              }}
                            />
                          </div>
                        )}
                    </div>
                  )}
                </div>
              ) : (
                <label className="block space-y-1 font-bold text-slate-700">
                  <span>Payload JSON chi tiết (đồng bộ Zod @shd/contracts)</span>
                  <textarea
                    rows={12}
                    value={payloadJsonText}
                    onChange={(e) => setPayloadJsonText(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-slate-950 p-3 font-mono text-xs text-emerald-300"
                  />
                </label>
              )}
            </div>

            <div className="flex items-center justify-end gap-2 border-t border-slate-200 bg-slate-50 px-6 py-3">
              <button
                type="button"
                onClick={() => setEditorOpen(false)}
                className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-bold text-slate-700"
              >
                Hủy
              </button>
              <button
                type="button"
                disabled={savingForm}
                onClick={() => void handleSaveLesson()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#da2527] px-4 py-2 text-xs font-bold text-white hover:bg-[#b91c1c] disabled:opacity-45"
              >
                <Save className="h-3.5 w-3.5" />
                <span>{savingForm ? 'Đang lưu...' : 'Lưu bài học'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      <ConfirmModal
        open={Boolean(archiveTarget)}
        title="Ẩn bài học khỏi Website (Archive)"
        description={`Bài học "${archiveTarget?.title ?? ''}" sẽ chuyển về trạng thái archived và ngừng hiển thị ngay trên Website học viên.`}
        confirmLabel="Xác nhận ẩn bài"
        tone="danger"
        busy={Boolean(archiveTarget && busyId === archiveTarget.id)}
        requireReason={false}
        onCancel={() => setArchiveTarget(null)}
        onConfirm={() => void handleConfirmArchive()}
      />

      <AuditHistoryDrawer
        open={auditOpen}
        title="Audit Log · CMS Bài học (M05)"
        subtitle="Ghi nhận tạo, cập nhật, xuất bản, lưu trữ và đổi thứ tự lộ trình CEFR."
        items={auditItems}
        onClose={() => setAuditOpen(false)}
      />
    </div>
  );
}
