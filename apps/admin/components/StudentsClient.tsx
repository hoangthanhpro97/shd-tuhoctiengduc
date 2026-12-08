'use client';

import {
  ArrowRight,
  GraduationCap,
  ShieldCheck,
  UserCheck,
  Users,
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
}: {
  initialData: ListStudentsResult;
  userRole: AnyAdminRole;
}) {
  const [data, setData] = useState<ListStudentsResult>(initialData);
  const [page, setPage] = useState(initialData.page);
  const [search, setSearch] = useState('');
  const [goalFilter, setGoalFilter] = useState('all');
  const [levelFilter, setLevelFilter] = useState('all');
  const [attemptsFilter, setAttemptsFilter] = useState<'all' | 'with_attempts' | 'no_attempts'>('all');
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
  }, [page, search, goalFilter, levelFilter, attemptsFilter, data.pageSize, reloadNonce]);

  function handleResetFilters() {
    setSearch('');
    setGoalFilter('all');
    setLevelFilter('all');
    setAttemptsFilter('all');
    setPage(1);
  }

  const columns: DataTableColumn<StudentListItem>[] = [
    {
      key: 'student',
      header: 'Học viên',
      render: (row) => (
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="font-mono text-xs font-extrabold text-[#da2527]">{row.studentCode}</span>
            <span className="font-bold text-slate-900">{row.displayName}</span>
            {row.isUnder18 && <StatusBadge label="<18 tuổi" tone="warning" />}
            {row.isAnonymized && <StatusBadge label="Đã ẩn danh" tone="neutral" />}
          </div>
          <p className="text-xs text-slate-500">
            {AGE_GROUP_LABELS[row.ageGroup]}
            {row.phoneVerifiedAt ? ' · Đã xác minh OTP' : ''}
          </p>
        </div>
      ),
    },
    {
      key: 'pii',
      header: 'Thông tin liên hệ (PII)',
      render: (row) =>
        row.piiPolicy === 'teacher_academic_only' ? (
          <div className="inline-flex items-center gap-1.5 rounded-lg bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-800">
            <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Ẩn theo quyền Giảng viên</span>
          </div>
        ) : (
          <div className="space-y-0.5 text-xs">
            <p className="font-mono font-bold text-slate-700">{row.phoneMasked ?? '—'}</p>
            <p className="text-slate-500">{row.email ?? 'Chưa có email'}</p>
          </div>
        ),
    },
    {
      key: 'goal',
      header: 'Mục tiêu & Trình độ',
      render: (row) => (
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="font-semibold text-slate-800">
              {row.learningGoalName ?? 'Chưa đặt mục tiêu'}
            </span>
            {row.targetLevelCode && (
              <StatusBadge label={`Mục tiêu ${row.targetLevelCode}`} tone="info" />
            )}
          </div>
          {row.examTimeline && (
            <p className="text-xs text-slate-500">Lịch thi dự kiến: {row.examTimeline}</p>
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
                <StatusBadge label={row.progressLabel} tone="success" />
                <span className="text-xs text-slate-500">
                  ({row.gradedCount}/{row.attemptsCount} lượt đã chấm)
                </span>
              </div>
              <p className="text-[11px] text-slate-500">{row.officialCefrStatus}</p>
            </>
          ) : (
            <div className="flex flex-wrap items-center gap-1.5">
              <StatusBadge label="Chưa có dữ liệu" tone="neutral" />
              <span className="text-xs text-slate-500">
                N/A · {row.attemptsCount} lượt
              </span>
            </div>
          )}
        </div>
      ),
    },
    {
      key: 'lastActive',
      header: 'Hoạt động gần nhất',
      render: (row) => (
        <span className="text-xs text-slate-600">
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
          className="inline-flex items-center gap-1 whitespace-nowrap rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 transition-colors hover:border-rose-200 hover:bg-rose-50 hover:text-[#da2527]"
        >
          <span>Hồ sơ</span>
          <ArrowRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        </Link>
      ),
    },
  ];

  const withAttemptsVisibleCount = data.items.filter((s) => s.attemptsCount > 0).length;

  return (
    <div className="space-y-5">
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge label="M07.01 · Quản lý Học viên" tone="danger" dot={true} />
              <StatusBadge label={policyMeta.label} tone={policyMeta.tone} />
            </div>
            <h1 className="text-xl font-black tracking-tight text-slate-900">
              Hồ sơ Học viên, Lịch sử học & Mục tiêu CEFR
            </h1>
            <p className="text-sm text-slate-600">{policyMeta.description}</p>
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-500">
                <Users className="h-3.5 w-3.5 text-[#da2527]" aria-hidden="true" />
                <span>Tổng hồ sơ</span>
              </div>
              <p className="mt-1 text-lg font-black text-slate-900">{data.total}</p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-500">
                <GraduationCap className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
                <span>Trang hiện tại</span>
              </div>
              <p className="mt-1 text-lg font-black text-slate-900">
                {data.page}/{data.totalPages}
              </p>
            </div>
            <div className="col-span-2 rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 sm:col-span-1">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-500">
                <UserCheck className="h-3.5 w-3.5 text-sky-600" aria-hidden="true" />
                <span>Có lượt thi (trang)</span>
              </div>
              <p className="mt-1 text-lg font-black text-slate-900">{withAttemptsVisibleCount}</p>
            </div>
          </div>
        </div>
      </section>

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
