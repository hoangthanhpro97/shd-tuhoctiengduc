'use client';

import {
  Check,
  History,
  Layers,
  Plus,
  RefreshCw,
  Tag,
  Trash2,
} from 'lucide-react';
import { useMemo, useState, type FormEvent } from 'react';
import { hasPermission } from '../lib/permissions';
import type { AdminUser } from '../lib/roles';
import type {
  CatalogExamTagSummary,
  CatalogLevelItem,
  CatalogOverviewPayload,
  CatalogQuestionTypeItem,
  CatalogSkillItem,
  CatalogStandardItem,
  CatalogTopicItem,
} from '../lib/server/catalog-admin-service';
import {
  AuditHistoryDrawer,
  ConfirmModal,
  DataTable,
  ErrorBanner,
  FilterBar,
  StatusBadge,
  type DataTableColumn,
} from './ui';

type CatalogTabKey = 'levels' | 'standards' | 'skills' | 'topics' | 'question_types';

interface DeleteTarget {
  entity: 'levels' | 'standards' | 'skills' | 'topics';
  id: string;
  label: string;
}

export function CatalogClient({
  initialData,
  currentUser,
}: {
  initialData: CatalogOverviewPayload;
  currentUser: AdminUser;
}) {
  const [data, setData] = useState<CatalogOverviewPayload>(initialData);
  const [activeTab, setActiveTab] = useState<CatalogTabKey>('levels');
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');
  const [topicExamFilter, setTopicExamFilter] = useState<string>('all');
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [auditOpen, setAuditOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<DeleteTarget | null>(null);

  // Create form states
  const [newLevel, setNewLevel] = useState({ code: 'C1', name: 'Trình độ C1', rankOrder: '5', description: '' });
  const [newStandard, setNewStandard] = useState({ code: '', name: '', trackId: initialData.tracks[0]?.id ?? '' });
  const [newSkill, setNewSkill] = useState({ code: '', name: '', displayOrder: '10', description: '' });
  const [newTopic, setNewTopic] = useState({ code: '', name: '', description: '', displayOrder: '10' });
  const [newQuestionType, setNewQuestionType] = useState({
    code: 'multiple_choice',
    name: '',
    scoringMethod: 'exact_match',
    description: '',
  });
  const [editingTopicExam, setEditingTopicExam] = useState<CatalogExamTagSummary | null>(null);
  const [selectedTopicIds, setSelectedTopicIds] = useState<string[]>([]);

  const canManage = hasPermission(currentUser.role, 'catalog:manage');

  async function refreshOverview() {
    setBusy(true);
    try {
      const res = await fetch('/api/v1/catalog', { cache: 'no-store' });
      const payload = (await res.json().catch(() => null)) as (CatalogOverviewPayload & { detail?: string }) | null;
      if (!res.ok || !payload) throw new Error(payload?.detail ?? 'Không thể tải danh mục học tập.');
      setData(payload);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Lỗi tải danh mục.');
    } finally {
      setBusy(false);
    }
  }

  async function submitCreate(url: string, body: Record<string, unknown>, successMsg: string, onReset: () => void) {
    setBusy(true);
    setErrorMsg(null);
    setNotice(null);
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      });
      const json = (await res.json().catch(() => null)) as { detail?: string } | null;
      if (!res.ok) throw new Error(json?.detail ?? 'Không thể tạo bản ghi danh mục.');
      setNotice(successMsg);
      onReset();
      await refreshOverview();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Lỗi thao tác danh mục.');
      setBusy(false);
    }
  }

  async function toggleActive(
    endpoint: string,
    id: string,
    nextActive: boolean,
    label: string,
  ) {
    setBusy(true);
    setErrorMsg(null);
    setNotice(null);
    try {
      const res = await fetch(`${endpoint}/${id}`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ isActive: nextActive }),
      });
      const json = (await res.json().catch(() => null)) as { detail?: string } | null;
      if (!res.ok) throw new Error(json?.detail ?? 'Không thể đổi trạng thái.');
      setNotice(`Đã ${nextActive ? 'kích hoạt' : 'tạm tắt'} ${label}.`);
      await refreshOverview();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Lỗi cập nhật trạng thái.');
      setBusy(false);
    }
  }

  async function handleConfirmDelete() {
    if (!deleteTarget) return;
    setBusy(true);
    setErrorMsg(null);
    setNotice(null);
    try {
      const res = await fetch(`/api/v1/catalog/${deleteTarget.entity}/${deleteTarget.id}`, {
        method: 'DELETE',
      });
      const json = (await res.json().catch(() => null)) as { detail?: string } | null;
      if (!res.ok) throw new Error(json?.detail ?? 'Không thể xóa mục danh mục.');
      setNotice(`Đã xóa "${deleteTarget.label}" an toàn.`);
      setDeleteTarget(null);
      await refreshOverview();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Xóa thất bại.');
      setDeleteTarget(null);
      setBusy(false);
    }
  }

  async function handleSaveExamTags(e: FormEvent) {
    e.preventDefault();
    if (!editingTopicExam) return;
    setBusy(true);
    setErrorMsg(null);
    setNotice(null);
    try {
      const res = await fetch('/api/v1/catalog/topics/tags', {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ examId: editingTopicExam.id, topicIds: selectedTopicIds }),
      });
      const json = (await res.json().catch(() => null)) as { detail?: string } | null;
      if (!res.ok) throw new Error(json?.detail ?? 'Không thể gắn thẻ chủ đề.');
      setNotice(`Đã cập nhật chủ đề cho đề ${editingTopicExam.slug}.`);
      setEditingTopicExam(null);
      await refreshOverview();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Lỗi gắn thẻ chủ đề.');
      setBusy(false);
    }
  }

  function applyCommonFilter<T extends { code: string; name: string; isActive: boolean }>(rows: readonly T[]): T[] {
    const q = query.trim().toLowerCase();
    return rows.filter((row) => {
      if (statusFilter === 'active' && !row.isActive) return false;
      if (statusFilter === 'inactive' && row.isActive) return false;
      if (!q) return true;
      return row.code.toLowerCase().includes(q) || row.name.toLowerCase().includes(q);
    });
  }

  const filteredLevels = useMemo(() => applyCommonFilter(data.levels), [data.levels, query, statusFilter]);
  const filteredStandards = useMemo(() => applyCommonFilter(data.standards), [data.standards, query, statusFilter]);
  const filteredSkills = useMemo(() => applyCommonFilter(data.skills), [data.skills, query, statusFilter]);
  const filteredTopics = useMemo(() => applyCommonFilter(data.topics), [data.topics, query, statusFilter]);
  const filteredQuestionTypes = useMemo(() => applyCommonFilter(data.questionTypes), [data.questionTypes, query, statusFilter]);

  const filteredExamsForTopic = useMemo(() => {
    return data.exams.filter((exam) => {
      if (topicExamFilter !== 'all' && !exam.topicIds.includes(topicExamFilter)) return false;
      const q = query.trim().toLowerCase();
      if (!q) return true;
      return exam.slug.toLowerCase().includes(q) || exam.title.toLowerCase().includes(q);
    });
  }, [data.exams, topicExamFilter, query]);

  const tabs: Array<{ key: CatalogTabKey; label: string; count: number; code: string }> = [
    { key: 'levels', label: 'Trình độ CEFR', count: data.levels.length, code: 'M02.01' },
    { key: 'standards', label: 'Chuẩn khảo thí', count: data.standards.length, code: 'M02.02' },
    { key: 'skills', label: 'Kỹ năng', count: data.skills.length, code: 'M02.03' },
    { key: 'topics', label: 'Chủ đề & Gắn thẻ', count: data.topics.length, code: 'M02.04' },
    { key: 'question_types', label: 'Dạng câu hỏi', count: data.questionTypes.length, code: 'M02.05' },
  ];

  const levelColumns: DataTableColumn<CatalogLevelItem>[] = [
    { key: 'code', header: 'Mã CEFR', render: (r) => <span className="font-mono font-extrabold text-[#da2527]">{r.code}</span> },
    { key: 'name', header: 'Tên hiển thị', render: (r) => <span className="font-bold text-slate-900">{r.name}</span> },
    { key: 'rankOrder', header: 'Thứ tự', align: 'right', render: (r) => <span>{r.rankOrder}</span> },
    { key: 'examCount', header: 'Đề tham chiếu', align: 'right', render: (r) => <StatusBadge label={`${r.examCount} đề`} tone="neutral" /> },
    {
      key: 'isActive',
      header: 'Trạng thái',
      render: (r) => <StatusBadge dot label={r.isActive ? 'Hoạt động' : 'Tạm tắt'} tone={r.isActive ? 'success' : 'warning'} />,
    },
    ...(canManage
      ? [
          {
            key: 'actions',
            header: 'Thao tác',
            align: 'right' as const,
            render: (r: CatalogLevelItem) => (
              <div className="flex justify-end gap-1.5">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void toggleActive('/api/v1/catalog/levels', r.id, !r.isActive, r.code)}
                  className="rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
                >
                  {r.isActive ? 'Tắt' : 'Bật'}
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setDeleteTarget({ entity: 'levels', id: r.id, label: `${r.code} — ${r.name}` })}
                  className="inline-flex items-center gap-1 rounded-xl border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-bold text-[#da2527] hover:bg-rose-100"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>Xóa</span>
                </button>
              </div>
            ),
          },
        ]
      : []),
  ];

  const standardColumns: DataTableColumn<CatalogStandardItem>[] = [
    { key: 'code', header: 'Mã chuẩn', render: (r) => <span className="font-mono font-extrabold text-[#da2527]">{r.code}</span> },
    { key: 'name', header: 'Tên chuẩn khảo thí', render: (r) => <span className="font-bold text-slate-900">{r.name}</span> },
    { key: 'track', header: 'Nhóm (Track)', render: (r) => <span className="text-xs text-slate-600">{r.trackName}</span> },
    { key: 'examCount', header: 'Đề tham chiếu', align: 'right', render: (r) => <StatusBadge label={`${r.examCount} đề`} tone="neutral" /> },
    {
      key: 'isActive',
      header: 'Trạng thái',
      render: (r) => <StatusBadge dot label={r.isActive ? 'Hoạt động' : 'Tạm tắt'} tone={r.isActive ? 'success' : 'warning'} />,
    },
    ...(canManage
      ? [
          {
            key: 'actions',
            header: 'Thao tác',
            align: 'right' as const,
            render: (r: CatalogStandardItem) => (
              <div className="flex justify-end gap-1.5">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void toggleActive('/api/v1/catalog/standards', r.id, !r.isActive, r.code)}
                  className="rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
                >
                  {r.isActive ? 'Tắt' : 'Bật'}
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setDeleteTarget({ entity: 'standards', id: r.id, label: `${r.code} — ${r.name}` })}
                  className="inline-flex items-center gap-1 rounded-xl border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-bold text-[#da2527] hover:bg-rose-100"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>Xóa</span>
                </button>
              </div>
            ),
          },
        ]
      : []),
  ];

  const skillColumns: DataTableColumn<CatalogSkillItem>[] = [
    { key: 'code', header: 'Mã kỹ năng', render: (r) => <span className="font-mono font-extrabold text-sky-700">{r.code}</span> },
    { key: 'name', header: 'Tên hiển thị', render: (r) => <span className="font-bold text-slate-900">{r.name}</span> },
    { key: 'displayOrder', header: 'Thứ tự', align: 'right', render: (r) => <span>{r.displayOrder}</span> },
    { key: 'sectionCount', header: 'Phần thi gắn kết', align: 'right', render: (r) => <StatusBadge label={`${r.sectionCount} phần`} tone="neutral" /> },
    {
      key: 'isActive',
      header: 'Trạng thái',
      render: (r) => <StatusBadge dot label={r.isActive ? 'Hoạt động' : 'Tạm tắt'} tone={r.isActive ? 'success' : 'warning'} />,
    },
    ...(canManage
      ? [
          {
            key: 'actions',
            header: 'Thao tác',
            align: 'right' as const,
            render: (r: CatalogSkillItem) => (
              <div className="flex justify-end gap-1.5">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void toggleActive('/api/v1/catalog/skills', r.id, !r.isActive, r.code)}
                  className="rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
                >
                  {r.isActive ? 'Tắt' : 'Bật'}
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setDeleteTarget({ entity: 'skills', id: r.id, label: `${r.code} — ${r.name}` })}
                  className="inline-flex items-center gap-1 rounded-xl border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-bold text-[#da2527] hover:bg-rose-100"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>Xóa</span>
                </button>
              </div>
            ),
          },
        ]
      : []),
  ];

  const topicColumns: DataTableColumn<CatalogTopicItem>[] = [
    {
      key: 'code',
      header: 'Chủ đề',
      render: (r) => (
        <div>
          <span className="font-bold text-slate-900">{r.name}</span>
          <p className="font-mono text-xs text-slate-500">
            {r.code} · /{r.slug}
          </p>
        </div>
      ),
    },
    { key: 'displayOrder', header: 'Thứ tự', align: 'right', render: (r) => <span>{r.displayOrder}</span> },
    { key: 'examCount', header: 'Đề gắn chủ đề', align: 'right', render: (r) => <StatusBadge label={`${r.examCount} đề`} tone="info" /> },
    {
      key: 'isActive',
      header: 'Trạng thái',
      render: (r) => <StatusBadge dot label={r.isActive ? 'Hoạt động' : 'Tạm tắt'} tone={r.isActive ? 'success' : 'warning'} />,
    },
    ...(canManage
      ? [
          {
            key: 'actions',
            header: 'Thao tác',
            align: 'right' as const,
            render: (r: CatalogTopicItem) => (
              <div className="flex justify-end gap-1.5">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void toggleActive('/api/v1/catalog/topics', r.id, !r.isActive, r.code)}
                  className="rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
                >
                  {r.isActive ? 'Tắt' : 'Bật'}
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setDeleteTarget({ entity: 'topics', id: r.id, label: `${r.code} — ${r.name}` })}
                  className="inline-flex items-center gap-1 rounded-xl border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-bold text-[#da2527] hover:bg-rose-100"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>Xóa</span>
                </button>
              </div>
            ),
          },
        ]
      : []),
  ];

  const questionTypeColumns: DataTableColumn<CatalogQuestionTypeItem>[] = [
    { key: 'code', header: 'Mã dạng câu hỏi', render: (r) => <span className="font-mono font-extrabold text-indigo-700">{r.code}</span> },
    { key: 'name', header: 'Tên hiển thị', render: (r) => <span className="font-bold text-slate-900">{r.name}</span> },
    { key: 'scoringMethod', header: 'Cách chấm điểm', render: (r) => <code className="rounded bg-slate-100 px-2 py-0.5 text-xs">{r.scoringMethod}</code> },
    {
      key: 'runtimeSupported',
      header: 'Hỗ trợ Runtime / Zod',
      render: (r) => (
        <StatusBadge
          dot
          label={r.isRuntimeSupported ? 'Đồng bộ Grader' : 'Chưa hỗ trợ'}
          tone={r.isRuntimeSupported ? 'success' : 'danger'}
        />
      ),
    },
    { key: 'questionCount', header: 'Số câu hỏi DB', align: 'right', render: (r) => <span>{r.questionCount.toLocaleString('vi-VN')}</span> },
    {
      key: 'isActive',
      header: 'Trạng thái',
      render: (r) => <StatusBadge dot label={r.isActive ? 'Hoạt động' : 'Tạm tắt'} tone={r.isActive ? 'success' : 'warning'} />,
    },
    ...(canManage
      ? [
          {
            key: 'actions',
            header: 'Thao tác',
            align: 'right' as const,
            render: (r: CatalogQuestionTypeItem) => (
              <button
                type="button"
                disabled={busy}
                onClick={() => void toggleActive('/api/v1/catalog/question-types', r.id, !r.isActive, r.code)}
                className="rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
              >
                {r.isActive ? 'Tắt' : 'Bật'}
              </button>
            ),
          },
        ]
      : []),
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-[#da2527]">
            M02 · Master Catalog Học Tập ({currentUser.role})
          </p>
          <h1 className="mt-1 text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">
            Danh mục Trình độ, Chuẩn thi, Kỹ năng, Chủ đề &amp; Dạng câu hỏi
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Quản lý chuẩn hóa dữ liệu gốc trên PostgreSQL kèm khóa bảo vệ tham chiếu (<code className="text-xs">409 Conflict</code>) và ghi vết <code className="text-xs">admin_audit_logs</code>.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!canManage && <StatusBadge label="Chế độ Chỉ đọc (Read-only)" tone="neutral" />}
          <button
            type="button"
            onClick={() => setAuditOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
          >
            <History className="h-4 w-4" />
            <span>Nhật ký Catalog ({data.auditLogs.length})</span>
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void refreshOverview()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw className={`h-4 w-4 ${busy ? 'animate-spin' : ''}`} />
            <span>Làm mới</span>
          </button>
        </div>
      </div>

      {/* 5 Tabs */}
      <div className="flex flex-wrap gap-2">
        {tabs.map((tab) => {
          const active = activeTab === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => setActiveTab(tab.key)}
              className={`inline-flex items-center gap-2 rounded-2xl border px-4 py-2.5 text-xs font-bold transition-colors ${
                active
                  ? 'border-[#da2527] bg-rose-50 text-[#da2527]'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              <Layers className="h-3.5 w-3.5" />
              <span>{tab.label}</span>
              <span className="rounded-full bg-white/90 px-2 py-0.5 text-[11px] font-extrabold text-slate-600 ring-1 ring-slate-200/80">
                {tab.count}
              </span>
            </button>
          );
        })}
      </div>

      {errorMsg && <ErrorBanner message={errorMsg} onDismiss={() => setErrorMsg(null)} />}
      {notice && (
        <div className="flex items-center justify-between rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-bold text-emerald-800">
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice(null)} className="underline">
            Đóng
          </button>
        </div>
      )}

      <FilterBar
        searchValue={query}
        onSearchChange={setQuery}
        searchPlaceholder="Tìm theo mã hoặc tên..."
        filters={[
          {
            key: 'status',
            label: 'Trạng thái',
            value: statusFilter,
            options: [
              { value: 'all', label: 'Mọi trạng thái' },
              { value: 'active', label: 'Đang hoạt động' },
              { value: 'inactive', label: 'Đang tạm tắt' },
            ],
            onChange: (v) => setStatusFilter(v as 'all' | 'active' | 'inactive'),
          },
          ...(activeTab === 'topics'
            ? [
                {
                  key: 'topicFilter',
                  label: 'Lọc đề theo chủ đề',
                  value: topicExamFilter,
                  options: [
                    { value: 'all', label: 'Mọi chủ đề đề thi' },
                    ...data.topics.map((t) => ({ value: t.id, label: `Chủ đề: ${t.name}` })),
                  ],
                  onChange: setTopicExamFilter,
                },
              ]
            : []),
        ]}
        onReset={() => {
          setQuery('');
          setStatusFilter('all');
          setTopicExamFilter('all');
        }}
      />

      {/* TAB 1: LEVELS */}
      {activeTab === 'levels' && (
        <div className="space-y-4">
          {canManage && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void submitCreate(
                  '/api/v1/catalog/levels',
                  {
                    code: newLevel.code,
                    name: newLevel.name,
                    rankOrder: Number(newLevel.rankOrder) || 5,
                    description: newLevel.description || null,
                  },
                  `Đã thêm trình độ CEFR ${newLevel.code.toUpperCase()}.`,
                  () => setNewLevel({ code: '', name: '', rankOrder: '6', description: '' }),
                );
              }}
              className="grid grid-cols-1 gap-3 rounded-2xl border border-slate-200 bg-white p-4 sm:grid-cols-5"
            >
              <input
                required
                placeholder="Mã CEFR (vd: C1)"
                value={newLevel.code}
                onChange={(e) => setNewLevel((p) => ({ ...p, code: e.target.value }))}
                className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold outline-none focus:border-[#da2527]"
              />
              <input
                required
                placeholder="Tên trình độ"
                value={newLevel.name}
                onChange={(e) => setNewLevel((p) => ({ ...p, name: e.target.value }))}
                className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold outline-none focus:border-[#da2527]"
              />
              <input
                required
                type="number"
                min={1}
                max={99}
                placeholder="Thứ tự"
                value={newLevel.rankOrder}
                onChange={(e) => setNewLevel((p) => ({ ...p, rankOrder: e.target.value }))}
                className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold outline-none focus:border-[#da2527]"
              />
              <input
                placeholder="Mô tả ngắn (tuỳ chọn)"
                value={newLevel.description}
                onChange={(e) => setNewLevel((p) => ({ ...p, description: e.target.value }))}
                className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold outline-none focus:border-[#da2527]"
              />
              <button
                type="submit"
                disabled={busy}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#da2527] px-4 py-2 text-xs font-bold text-white hover:bg-[#b81e20]"
              >
                <Plus className="h-4 w-4" />
                <span>Thêm Trình độ</span>
              </button>
            </form>
          )}
          <DataTable columns={levelColumns} rows={filteredLevels} rowKey={(r) => r.id} />
        </div>
      )}

      {/* TAB 2: STANDARDS */}
      {activeTab === 'standards' && (
        <div className="space-y-4">
          {canManage && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void submitCreate(
                  '/api/v1/catalog/standards',
                  {
                    code: newStandard.code,
                    name: newStandard.name,
                    ...(newStandard.trackId ? { trackId: newStandard.trackId } : {}),
                  },
                  `Đã thêm chuẩn khảo thí ${newStandard.code}.`,
                  () => setNewStandard((p) => ({ ...p, code: '', name: '' })),
                );
              }}
              className="grid grid-cols-1 gap-3 rounded-2xl border border-slate-200 bg-white p-4 sm:grid-cols-4"
            >
              <input
                required
                placeholder="Mã chuẩn (vd: telc-b2)"
                value={newStandard.code}
                onChange={(e) => setNewStandard((p) => ({ ...p, code: e.target.value }))}
                className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold outline-none focus:border-[#da2527]"
              />
              <input
                required
                placeholder="Tên chuẩn (vd: telc Deutsch B2)"
                value={newStandard.name}
                onChange={(e) => setNewStandard((p) => ({ ...p, name: e.target.value }))}
                className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold outline-none focus:border-[#da2527]"
              />
              <select
                value={newStandard.trackId}
                onChange={(e) => setNewStandard((p) => ({ ...p, trackId: e.target.value }))}
                className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold outline-none focus:border-[#da2527]"
              >
                {data.tracks.map((tr) => (
                  <option key={tr.id} value={tr.id}>
                    {tr.name} ({tr.code})
                  </option>
                ))}
              </select>
              <button
                type="submit"
                disabled={busy}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#da2527] px-4 py-2 text-xs font-bold text-white hover:bg-[#b81e20]"
              >
                <Plus className="h-4 w-4" />
                <span>Thêm Chuẩn thi</span>
              </button>
            </form>
          )}
          <DataTable columns={standardColumns} rows={filteredStandards} rowKey={(r) => r.id} />
        </div>
      )}

      {/* TAB 3: SKILLS */}
      {activeTab === 'skills' && (
        <div className="space-y-4">
          {canManage && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void submitCreate(
                  '/api/v1/catalog/skills',
                  {
                    code: newSkill.code,
                    name: newSkill.name,
                    displayOrder: Number(newSkill.displayOrder) || 10,
                    description: newSkill.description || null,
                  },
                  `Đã thêm kỹ năng ${newSkill.code}.`,
                  () => setNewSkill({ code: '', name: '', displayOrder: '10', description: '' }),
                );
              }}
              className="grid grid-cols-1 gap-3 rounded-2xl border border-slate-200 bg-white p-4 sm:grid-cols-5"
            >
              <input
                required
                placeholder="Mã kỹ năng (vd: wortschatz)"
                value={newSkill.code}
                onChange={(e) => setNewSkill((p) => ({ ...p, code: e.target.value }))}
                className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold outline-none focus:border-[#da2527]"
              />
              <input
                required
                placeholder="Tên kỹ năng"
                value={newSkill.name}
                onChange={(e) => setNewSkill((p) => ({ ...p, name: e.target.value }))}
                className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold outline-none focus:border-[#da2527]"
              />
              <input
                required
                type="number"
                min={1}
                max={99}
                placeholder="Thứ tự"
                value={newSkill.displayOrder}
                onChange={(e) => setNewSkill((p) => ({ ...p, displayOrder: e.target.value }))}
                className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold outline-none focus:border-[#da2527]"
              />
              <input
                placeholder="Mô tả"
                value={newSkill.description}
                onChange={(e) => setNewSkill((p) => ({ ...p, description: e.target.value }))}
                className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold outline-none focus:border-[#da2527]"
              />
              <button
                type="submit"
                disabled={busy}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#da2527] px-4 py-2 text-xs font-bold text-white hover:bg-[#b81e20]"
              >
                <Plus className="h-4 w-4" />
                <span>Thêm Kỹ năng</span>
              </button>
            </form>
          )}
          <DataTable columns={skillColumns} rows={filteredSkills} rowKey={(r) => r.id} />
        </div>
      )}

      {/* TAB 4: TOPICS & EXAM TAGGING */}
      {activeTab === 'topics' && (
        <div className="space-y-6">
          {canManage && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void submitCreate(
                  '/api/v1/catalog/topics',
                  {
                    code: newTopic.code,
                    name: newTopic.name,
                    displayOrder: Number(newTopic.displayOrder) || 10,
                    description: newTopic.description || null,
                  },
                  `Đã tạo chủ đề ${newTopic.name}.`,
                  () => setNewTopic({ code: '', name: '', description: '', displayOrder: '10' }),
                );
              }}
              className="grid grid-cols-1 gap-3 rounded-2xl border border-slate-200 bg-white p-4 sm:grid-cols-5"
            >
              <input
                required
                placeholder="Mã chủ đề (vd: beruf-arbeit)"
                value={newTopic.code}
                onChange={(e) => setNewTopic((p) => ({ ...p, code: e.target.value }))}
                className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold outline-none focus:border-[#da2527]"
              />
              <input
                required
                placeholder="Tên chủ đề (vd: Nghề nghiệp & Công việc)"
                value={newTopic.name}
                onChange={(e) => setNewTopic((p) => ({ ...p, name: e.target.value }))}
                className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold outline-none focus:border-[#da2527]"
              />
              <input
                type="number"
                min={1}
                max={999}
                placeholder="Thứ tự"
                value={newTopic.displayOrder}
                onChange={(e) => setNewTopic((p) => ({ ...p, displayOrder: e.target.value }))}
                className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold outline-none focus:border-[#da2527]"
              />
              <input
                placeholder="Mô tả"
                value={newTopic.description}
                onChange={(e) => setNewTopic((p) => ({ ...p, description: e.target.value }))}
                className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold outline-none focus:border-[#da2527]"
              />
              <button
                type="submit"
                disabled={busy}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#da2527] px-4 py-2 text-xs font-bold text-white hover:bg-[#b81e20]"
              >
                <Plus className="h-4 w-4" />
                <span>Thêm Chủ đề</span>
              </button>
            </form>
          )}

          <DataTable columns={topicColumns} rows={filteredTopics} rowKey={(r) => r.id} />

          {/* Topic Tagging on Exams */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-extrabold text-slate-900">
                  Gắn &amp; Lọc Chủ đề cho Đề thi ({filteredExamsForTopic.length} đề)
                </h2>
                <p className="text-xs text-slate-500">
                  Chủ đề đang gắn với đề thi sẽ được khóa xóa (<code className="font-mono">409 Conflict</code>) để bảo toàn cấu trúc phân loại.
                </p>
              </div>
            </div>

            {editingTopicExam && canManage && (
              <form
                onSubmit={handleSaveExamTags}
                className="rounded-2xl border border-rose-200 bg-rose-50/50 p-4 space-y-3"
              >
                <p className="text-xs font-extrabold text-slate-900">
                  Chọn chủ đề cho đề <code className="text-[#da2527]">{editingTopicExam.slug}</code>
                </p>
                <div className="flex flex-wrap gap-2">
                  {data.topics.map((topic) => {
                    const checked = selectedTopicIds.includes(topic.id);
                    return (
                      <label
                        key={topic.id}
                        className={`inline-flex cursor-pointer items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold ${
                          checked
                            ? 'border-[#da2527] bg-white text-[#da2527]'
                            : 'border-slate-200 bg-white text-slate-700'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) => {
                            setSelectedTopicIds((prev) =>
                              e.target.checked
                                ? [...prev, topic.id]
                                : prev.filter((x) => x !== topic.id),
                            );
                          }}
                        />
                        <span>{topic.name}</span>
                      </label>
                    );
                  })}
                </div>
                <div className="flex gap-2">
                  <button
                    type="submit"
                    disabled={busy}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[#da2527] px-3.5 py-2 text-xs font-bold text-white"
                  >
                    <Check className="h-3.5 w-3.5" />
                    <span>Lưu thẻ chủ đề</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditingTopicExam(null)}
                    className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold text-slate-700"
                  >
                    Hủy
                  </button>
                </div>
              </form>
            )}

            <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
              {filteredExamsForTopic.slice(0, 12).map((exam) => (
                <div
                  key={exam.id}
                  className="flex items-center justify-between gap-3 rounded-xl border border-slate-100 bg-slate-50/70 px-3.5 py-2.5 text-xs"
                >
                  <div className="min-w-0">
                    <p className="truncate font-bold text-slate-900">{exam.slug}</p>
                    <div className="mt-1 flex flex-wrap gap-1">
                      {exam.topicIds.length === 0 ? (
                        <span className="text-[11px] text-slate-400">Chưa gắn chủ đề</span>
                      ) : (
                        exam.topicIds.map((tid) => {
                          const t = data.topics.find((item) => item.id === tid);
                          return (
                            <StatusBadge
                              key={tid}
                              label={t?.name ?? tid.slice(0, 6)}
                              tone="info"
                            />
                          );
                        })
                      )}
                    </div>
                  </div>
                  {canManage && (
                    <button
                      type="button"
                      onClick={() => {
                        setEditingTopicExam(exam);
                        setSelectedTopicIds(exam.topicIds);
                      }}
                      className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 font-bold text-slate-700 hover:border-[#da2527] hover:text-[#da2527]"
                    >
                      <Tag className="h-3.5 w-3.5" />
                      <span>Gắn thẻ</span>
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 5: QUESTION TYPES */}
      {activeTab === 'question_types' && (
        <div className="space-y-4">
          <div className="rounded-2xl border border-sky-200 bg-sky-50/70 px-4 py-3 text-xs text-sky-950">
            <strong>Đồng bộ Grader &amp; Zod Contracts:</strong> Hệ thống chỉ chấp nhận các mã dạng câu hỏi đã có renderer + bộ chấm điểm thực tế:{' '}
            <code className="font-mono font-bold">{data.supportedQuestionTypeCodes.join(', ')}</code>.
          </div>

          {canManage && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void submitCreate(
                  '/api/v1/catalog/question-types',
                  {
                    code: newQuestionType.code,
                    name: newQuestionType.name,
                    scoringMethod: newQuestionType.scoringMethod,
                    description: newQuestionType.description || null,
                  },
                  `Đã khai báo dạng câu hỏi ${newQuestionType.code}.`,
                  () =>
                    setNewQuestionType((p) => ({
                      ...p,
                      name: '',
                      description: '',
                    })),
                );
              }}
              className="grid grid-cols-1 gap-3 rounded-2xl border border-slate-200 bg-white p-4 sm:grid-cols-5"
            >
              <input
                required
                placeholder="Mã dạng (vd: fill_in_blank)"
                value={newQuestionType.code}
                onChange={(e) => setNewQuestionType((p) => ({ ...p, code: e.target.value }))}
                className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold outline-none focus:border-[#da2527]"
              />
              <input
                required
                placeholder="Tên dạng câu hỏi"
                value={newQuestionType.name}
                onChange={(e) => setNewQuestionType((p) => ({ ...p, name: e.target.value }))}
                className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold outline-none focus:border-[#da2527]"
              />
              <select
                value={newQuestionType.scoringMethod}
                onChange={(e) => setNewQuestionType((p) => ({ ...p, scoringMethod: e.target.value }))}
                className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold outline-none focus:border-[#da2527]"
              >
                <option value="exact_match">exact_match</option>
                <option value="multiple_select">multiple_select</option>
                <option value="normalized_text">normalized_text</option>
              </select>
              <input
                placeholder="Mô tả"
                value={newQuestionType.description}
                onChange={(e) => setNewQuestionType((p) => ({ ...p, description: e.target.value }))}
                className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold outline-none focus:border-[#da2527]"
              />
              <button
                type="submit"
                disabled={busy}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#da2527] px-4 py-2 text-xs font-bold text-white hover:bg-[#b81e20]"
              >
                <Plus className="h-4 w-4" />
                <span>Lưu dạng câu hỏi</span>
              </button>
            </form>
          )}

          <DataTable columns={questionTypeColumns} rows={filteredQuestionTypes} rowKey={(r) => r.id} />
        </div>
      )}

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Xác nhận xóa mục danh mục"
        description={
          deleteTarget
            ? `Bạn chắc chắn muốn xóa "${deleteTarget.label}"? Nếu danh mục đang được đề thi hoặc phần thi tham chiếu, server sẽ từ chối với mã 409 Conflict.`
            : ''
        }
        confirmLabel="Xóa danh mục"
        tone="danger"
        busy={busy}
        onConfirm={() => void handleConfirmDelete()}
        onCancel={() => setDeleteTarget(null)}
      />

      <AuditHistoryDrawer
        open={auditOpen}
        title="Nhật ký thao tác Master Catalog"
        items={data.auditLogs.map((l) => ({
          id: l.id,
          action: l.action,
          actorEmail: l.actorEmail,
          actorRole: l.actorRole,
          createdAt: l.createdAt,
          targetType: l.targetType,
          targetId: l.targetId,
          summary: JSON.stringify(l.metadata),
        }))}
        onClose={() => setAuditOpen(false)}
      />
    </div>
  );
}
