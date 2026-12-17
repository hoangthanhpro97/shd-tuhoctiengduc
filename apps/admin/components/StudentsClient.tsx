'use client';

import {
  ArrowRight,
  ShieldCheck,
} from 'lucide-react';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import type { AnyAdminRole } from '../lib/roles';
import type {
  ListStudentsResult,
  StudentListItem,
  StudentPiiPolicy,
} from '../lib/server/students-service';
import {
  DataTable,
  type DataTableColumn,
  FilterBar,
  InitialsAvatar,
  MetricStrip,
  StatusBadge,
  type StatusTone,
} from './ui';

const PII_POLICY_META: Record<
  StudentPiiPolicy,
  { label: string; description: string; tone: StatusTone }
> = {
  teacher_academic_only: {
    label: 'Chế độ Giảng viên · Ẩn PII tuyệt đối',
    description: 'Chỉ hiển thị mã học viên, tên rút gọn, mục tiêu và kết quả học thuật. Không trả SĐT hay Email.',
    tone: 'warning',
  },
  auditor_masked_readonly: {
    label: 'Chế độ Kiểm toán · Chỉ đọc che ẩn PII',
    description: 'Mọi SĐT, Email và tên được che ẩn mặc định ở tầng API.',
    tone: 'info',
  },
  advisor_masked: {
    label: 'Chế độ Tư vấn · Che ẩn PII mặc định',
    description: 'Hiển thị SĐT che ẩn (090****123), không giải mã hàng loạt ở danh sách Học viên.',
    tone: 'info',
  },
  dpo_oversight_masked: {
    label: 'Chế độ DPO · Che ẩn SĐT mặc định',
    description: 'SĐT được che ẩn theo chính sách tối thiểu hóa PII.',
    tone: 'neutral',
  },
  admin_masked_default: {
    label: 'Chế độ Quản trị · Che ẩn SĐT mặc định',
    description: 'Không giải mã SĐT hàng loạt trên API danh sách; hỗ trợ cập nhật mục tiêu học tập.',
    tone: 'success',
  },
};

const AGE_GROUP_LABELS: Record<StudentListItem['ageGroup'], string> = {
  student_under18: 'Học sinh <18t',
  university: 'Sinh viên',
  worker: 'Người đi làm',
  parent: 'Phụ huynh',
};

function formatDateTime(value: string | null): string {
  if (!value) return '—';
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return '—';
  return parsed.toLocaleString('vi-VN', {
    dateStyle: 'short',
    timeStyle: 'short',
  });
}

export function StudentsClient({
  initialData,
  userRole: _userRole,
  initialFilters,
}: {
  initialData: ListStudentsResult;
  userRole: AnyAdminRole;
  initialFilters?: {
    q?: string;
    goal?: string;
    level?: string;
    hasAttempts?: 'all' | 'with_attempts' | 'no_attempts';
    minScore?: number;
    goalScope?: 'all' | 'ausbildung_18b';
    pqlSegment?: string;
  };
}) {
  const [data, setData] = useState<ListStudentsResult>(initialData);
  const [page, setPage] = useState(initialData.page);
  const [search, setSearch] = useState(initialFilters?.q ?? '');
  const [goalFilter, setGoalFilter] = useState(initialFilters?.goal ?? 'all');
  const [levelFilter, setLevelFilter] = useState(initialFilters?.level ?? 'all');
  const [attemptsFilter, setAttemptsFilter] = useState<'all' | 'with_attempts' | 'no_attempts'>(
    initialFilters?.hasAttempts ?? 'all',
  );
  const [minScoreFilter, setMinScoreFilter] = useState<number | null>(
    initialFilters?.minScore ?? null,
  );
  const [goalScopeFilter, setGoalScopeFilter] = useState<'all' | 'ausbildung_18b'>(
    initialFilters?.goalScope ?? 'all',
  );
  const [pqlSegmentFilter, setPqlSegmentFilter] = useState<string>(
    initialFilters?.pqlSegment ?? 'all',
  );
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);
  const isFirstRender = useRef(true);

  const policyMeta = PII_POLICY_META[data.piiPolicy];

  useEffect(() => {
    if (isFirstRender.current) {
      isFirstRender.current = false;
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setLoading(true);
      setErrorMsg(null);
      try {
        const sp = new URLSearchParams({
          page: String(page),
          pageSize: String(data.pageSize),
        });
        if (search.trim()) sp.set('q', search.trim());
        if (goalFilter !== 'all') sp.set('goal', goalFilter);
        if (levelFilter !== 'all') sp.set('level', levelFilter);
        if (attemptsFilter !== 'all') sp.set('hasAttempts', attemptsFilter);
        if (minScoreFilter !== null && minScoreFilter > 0) sp.set('minScore', String(minScoreFilter));
        if (goalScopeFilter !== 'all') sp.set('goalScope', goalScopeFilter);
        if (pqlSegmentFilter !== 'all') sp.set('pqlSegment', pqlSegmentFilter);

        if (typeof window !== 'undefined') {
          const url = new URL(window.location.href);
          const syncKeys = [
            ['q', search.trim()],
            ['goal', goalFilter !== 'all' ? goalFilter : ''],
            ['level', levelFilter !== 'all' ? levelFilter : ''],
            ['hasAttempts', attemptsFilter !== 'all' ? attemptsFilter : ''],
            ['minScore', minScoreFilter !== null && minScoreFilter > 0 ? String(minScoreFilter) : ''],
            ['goalScope', goalScopeFilter !== 'all' ? goalScopeFilter : ''],
            ['pqlSegment', pqlSegmentFilter !== 'all' ? pqlSegmentFilter : ''],
          ] as const;
          for (const [key, val] of syncKeys) {
            if (val) url.searchParams.set(key, val);
            else url.searchParams.delete(key);
          }
          window.history.replaceState(null, '', url.toString());
        }

        const res = await fetch(`/api/v1/students?${sp.toString()}`, {
          cache: 'no-store',
          signal: controller.signal,
        });
        if (!res.ok) {
          const errPayload = (await res.json().catch(() => null)) as { detail?: string } | null;
          throw new Error(errPayload?.detail ?? 'Không thể tải danh sách học viên.');
        }
        const nextData = (await res.json()) as ListStudentsResult;
        setData(nextData);
      } catch (err) {
        if ((err as { name?: string })?.name === 'AbortError') return;
        setErrorMsg(err instanceof Error ? err.message : 'Lỗi kết nối máy chủ.');
      } finally {
        setLoading(false);
      }
    }, search.trim() ? 220 : 0);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [
    page,
    search,
    goalFilter,
    levelFilter,
    attemptsFilter,
    minScoreFilter,
    goalScopeFilter,
    pqlSegmentFilter,
    data.pageSize,
    reloadNonce,
  ]);

  function handleResetFilters() {
    setSearch('');
    setGoalFilter('all');
    setLevelFilter('all');
    setAttemptsFilter('all');
    setMinScoreFilter(null);
    setGoalScopeFilter('all');
    setPqlSegmentFilter('all');
    setPage(1);
  }

  const columns: DataTableColumn<StudentListItem>[] = [
    {
      key: 'student',
      header: 'Học viên',
      render: (row) => (
        <div className="flex items-start gap-3">
          <InitialsAvatar name={row.displayName} size="sm" />
          <div className="min-w-0 space-y-0.5">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="font-semibold text-[#111827]">{row.displayName}</span>
              <span className="font-mono text-xs font-medium text-[#6B7280] tabular-nums">
                {row.studentCode}
              </span>
              {row.isUnder18 && <StatusBadge label="<18 tuổi" tone="warning" />}
              {row.isAnonymized && <StatusBadge label="Đã ẩn danh" tone="neutral" />}
            </div>
            <p className="text-xs text-[#6B7280]">
              {AGE_GROUP_LABELS[row.ageGroup]}
              {row.phoneVerifiedAt ? ' · Đã xác minh OTP' : ''}
            </p>
          </div>
        </div>
      ),
    },
    {
      key: 'pii',
      header: 'Thông tin liên hệ (PII)',
      render: (row) =>
        row.piiPolicy === 'teacher_academic_only' ? (
          <div className="inline-flex items-center gap-1.5 rounded-md border border-amber-200 bg-amber-50/60 px-2.5 py-1 text-xs font-medium text-amber-800">
            <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Ẩn theo quyền Giảng viên</span>
          </div>
        ) : (
          <div className="space-y-0.5 text-xs">
            <p className="font-mono font-medium text-[#111827] tabular-nums">{row.phoneMasked ?? '—'}</p>
            <p className="text-[#6B7280]">{row.email ?? 'Chưa có email'}</p>
          </div>
        ),
    },
    {
      key: 'goal',
      header: 'Mục tiêu & Trình độ',
      render: (row) => (
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="font-medium text-[#111827]">
              {row.learningGoalName ?? 'Chưa đặt mục tiêu'}
            </span>
            {row.targetLevelCode && (
              <StatusBadge label={`Mục tiêu ${row.targetLevelCode}`} tone="info" />
            )}
          </div>
          {row.examTimeline && (
            <p className="text-xs text-[#6B7280]">Lịch thi dự kiến: {row.examTimeline}</p>
          )}
        </div>
      ),
    },
    {
      key: 'progress',
      header: 'Bài thi & Tiến độ thực',
      render: (row) => (
        <div className="space-y-1">
          {row.hasVerifiedScoreData ? (
            <>
              <div className="flex flex-wrap items-center gap-1.5">
                <StatusBadge label={row.progressLabel} tone="success" dot={true} />
                <span className="text-xs text-[#6B7280] tabular-nums">
                  ({row.gradedCount}/{row.attemptsCount} lượt đã chấm)
                </span>
              </div>
              <p className="text-[11px] text-[#6B7280]">{row.officialCefrStatus}</p>
            </>
          ) : (
            <div className="flex flex-wrap items-center gap-1.5">
              <StatusBadge label="Chưa có dữ liệu" tone="neutral" dot={true} />
              <span className="text-xs text-[#6B7280] tabular-nums">
                N/A · {row.attemptsCount} lượt
              </span>
            </div>
          )}
          {row.pqlSegmentLabel && (
            <div className="flex flex-wrap items-center gap-1 pt-0.5">
              <StatusBadge label={row.pqlSegmentLabel} tone="info" />
              {row.profileRichnessPercent !== undefined && (
                <span className="text-[11px] font-medium text-[#6B7280] tabular-nums">
                  Hồ sơ {row.profileRichnessPercent}%
                </span>
              )}
            </div>
          )}
        </div>
      ),
    },
    {
      key: 'lastActive',
      header: 'Hoạt động gần nhất',
      render: (row) => (
        <span className="text-xs text-[#6B7280] tabular-nums">
          {formatDateTime(row.lastAttemptAt ?? row.createdAt)}
        </span>
      ),
    },
    {
      key: 'actions',
      header: 'Chi tiết',
      align: 'right',
      className: 'whitespace-nowrap',
      render: (row) => (
        <Link
          href={`/students/${row.id}`}
          className="inline-flex h-8 items-center gap-1 whitespace-nowrap rounded-lg border border-[#E5E7EB] bg-white px-3 text-xs font-medium text-[#374151] transition-colors hover:bg-[#FAFAFA] hover:text-[#111827]"
        >
          <span>Hồ sơ</span>
          <ArrowRight className="h-3.5 w-3.5 shrink-0 text-[#6B7280]" aria-hidden="true" />
        </Link>
      ),
    },
  ];

  const withAttemptsVisibleCount = data.items.filter((s) => s.attemptsCount > 0).length;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#E5E7EB] pb-5">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl font-semibold tracking-tight text-[#111827]">
              Danh bạ Học viên &amp; Mục tiêu CEFR
            </h1>
            <span className="rounded-md border border-[#E5E7EB] bg-[#FAFAFA] px-2.5 py-0.5 text-xs font-medium text-[#6B7280] tabular-nums">
              {data.total} học viên
            </span>
            <StatusBadge label={policyMeta.label} tone={policyMeta.tone} dot={true} />
          </div>
          <p className="mt-1 text-sm text-[#6B7280]">{policyMeta.description}</p>
        </div>
      </div>

      <MetricStrip
        colsClass="grid-cols-1 sm:grid-cols-3"
        items={[
          { label: 'Tổng hồ sơ học viên', value: data.total },
          { label: 'Trang hiện tại', value: `${data.page}/${data.totalPages}` },
          { label: 'Có lượt thi (trang hiện tại)', value: withAttemptsVisibleCount },
        ]}
      />

      <FilterBar
        searchValue={search}
        onSearchChange={(val) => {
          setSearch(val);
          setPage(1);
        }}
        searchPlaceholder="Tìm tên, mã HV-..., mục tiêu hoặc trình độ..."
        filters={[
          {
            key: 'goal',
            label: 'Mục tiêu học',
            value: goalFilter,
            onChange: (val) => {
              setGoalFilter(val);
              setPage(1);
            },
            options: [
              { value: 'all', label: 'Tất cả mục tiêu' },
              ...data.goalOptions.map((g) => ({ value: g.code, label: g.name })),
            ],
          },
          {
            key: 'level',
            label: 'Trình độ CEFR',
            value: levelFilter,
            onChange: (val) => {
              setLevelFilter(val);
              setPage(1);
            },
            options: [
              { value: 'all', label: 'Tất cả trình độ' },
              ...data.levelOptions.map((lv) => ({ value: lv.code, label: `${lv.code} · ${lv.name}` })),
            ],
          },
          {
            key: 'hasAttempts',
            label: 'Trạng thái bài thi',
            value: attemptsFilter,
            onChange: (val) => {
              setAttemptsFilter(val as 'all' | 'with_attempts' | 'no_attempts');
              setPage(1);
            },
            options: [
              { value: 'all', label: 'Tất cả lượt thi' },
              { value: 'with_attempts', label: 'Đã có bài thi' },
              { value: 'no_attempts', label: 'Chưa làm bài thi' },
            ],
          },
          {
            key: 'potential',
            label: 'Tiềm năng chương trình',
            value:
              goalScopeFilter === 'ausbildung_18b' && minScoreFilter === 65
                ? 'ausbildung_18b_65'
                : goalScopeFilter === 'ausbildung_18b'
                  ? 'ausbildung_18b'
                  : minScoreFilter === 65
                    ? 'score_65'
                    : 'all',
            onChange: (val) => {
              if (val === 'ausbildung_18b_65') {
                setGoalScopeFilter('ausbildung_18b');
                setMinScoreFilter(65);
              } else if (val === 'ausbildung_18b') {
                setGoalScopeFilter('ausbildung_18b');
                setMinScoreFilter(null);
              } else if (val === 'score_65') {
                setGoalScopeFilter('all');
                setMinScoreFilter(65);
              } else {
                setGoalScopeFilter('all');
                setMinScoreFilter(null);
              }
              setPage(1);
            },
            options: [
              { value: 'all', label: 'Mọi mức tiềm năng' },
              { value: 'ausbildung_18b_65', label: 'Tiềm năng Ausbildung / §18b (≥65%)' },
              { value: 'ausbildung_18b', label: 'Mục tiêu Ausbildung / §18b' },
              { value: 'score_65', label: 'Điểm thi ≥65%' },
            ],
          },
          {
            key: 'pqlSegment',
            label: 'Nhóm hành vi PQL',
            value: pqlSegmentFilter,
            onChange: (val) => {
              setPqlSegmentFilter(val);
              setPage(1);
            },
            options: [
              { value: 'all', label: 'Mọi phân nhóm PQL' },
              { value: 'b1_ready_ausbildung_18b', label: 'Đạt >=65% B1 · Du học nghề/§18b' },
              { value: 'skill_gap_intensive', label: 'Lệch kỹ năng · Cấp tốc' },
              { value: 'urgent_sprint_prep', label: 'Học cấp tốc sát thi' },
              { value: 'dropoff_teacher_guided', label: 'Rời bỏ · Cần GV kèm' },
            ],
          },
        ]}
        onReset={handleResetFilters}
      />

      <DataTable
        columns={columns}
        rows={data.items}
        rowKey={(row) => row.id}
        loading={loading}
        error={errorMsg}
        onRetry={() => setReloadNonce((n) => n + 1)}
        emptyTitle="Chưa có hồ sơ học viên phù hợp"
        emptyDescription="Thử thay đổi từ khóa tìm kiếm hoặc bộ lọc mục tiêu/trình độ."
        pagination={{
          page: data.page,
          pageSize: data.pageSize,
          total: data.total,
          onPageChange: (nextPage) => setPage(nextPage),
        }}
        caption="Danh sách hồ sơ học viên phân trang từ hệ thống"
      />
    </div>
  );
}
