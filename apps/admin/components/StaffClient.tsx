'use client';

import {
  History,
  KeyRound,
  Lock,
  Plus,
  RefreshCw,
  ShieldCheck,
  Unlock,
  UserX,
} from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { hasPermission } from '../lib/permissions';
import {
  STAFF_CANONICAL_ROLES,
  STAFF_ROLE_DEFINITIONS,
  type AdminUser,
  type StaffCanonicalRole,
} from '../lib/roles';
import type { AdminAuditRecord } from '../lib/server/audit';
import type { StaffAccountItem } from '../lib/server/staff-service';
import {
  AuditHistoryDrawer,
  ConfirmModal,
  DataTable,
  ErrorBanner,
  FilterBar,
  InitialsAvatar,
  MetricStrip,
  StatusBadge,
  type DataTableColumn,
  type StatusTone,
} from './ui';

const ROLE_TONES: Record<StaffCanonicalRole, StatusTone> = {
  admin: 'danger',
  teacher: 'info',
  advisor: 'success',
  dpo: 'warning',
  auditor: 'neutral',
};

export function StaffClient({
  initialItems,
  initialAuditLogs,
  currentUser,
}: {
  initialItems: StaffAccountItem[];
  initialAuditLogs: AdminAuditRecord[];
  currentUser: AdminUser;
}) {
  const [items, setItems] = useState<StaffAccountItem[]>(initialItems);
  const [auditLogs, setAuditLogs] = useState<AdminAuditRecord[]>(initialAuditLogs);
  const [query, setQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState<'all' | StaffCanonicalRole>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [createOpen, setCreateOpen] = useState(false);
  const [createEmail, setCreateEmail] = useState('');
  const [createFullName, setCreateFullName] = useState('');
  const [createRole, setCreateRole] = useState<StaffCanonicalRole>('teacher');
  const [createPassword, setCreatePassword] = useState('');
  const [creating, setCreating] = useState(false);

  const [editTarget, setEditTarget] = useState<StaffAccountItem | null>(null);
  const [editRole, setEditRole] = useState<StaffCanonicalRole>('teacher');
  const [editFullName, setEditFullName] = useState('');
  const [editPassword, setEditPassword] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);

  const [confirmState, setConfirmState] = useState<{
    type: 'toggleActive' | 'revokeSessions';
    staff: StaffAccountItem;
  } | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);
  const [auditOpen, setAuditOpen] = useState(false);

  const canManage = hasPermission(currentUser.role, 'staff:manage');

  const filtered = items.filter((item) => {
    if (roleFilter !== 'all' && item.role !== roleFilter) return false;
    if (statusFilter === 'active' && !item.isActive) return false;
    if (statusFilter === 'inactive' && item.isActive) return false;
    if (query.trim()) {
      const needle = query.trim().toLowerCase();
      return (
        item.email.toLowerCase().includes(needle) ||
        item.fullName.toLowerCase().includes(needle)
      );
    }
    return true;
  });

  async function refreshAll() {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetch('/api/v1/staff', { cache: 'no-store' });
      const data = (await res.json().catch(() => ({}))) as {
        items?: StaffAccountItem[];
        auditLogs?: AdminAuditRecord[];
        detail?: string;
      };
      if (!res.ok || !Array.isArray(data.items)) {
        setErrorMsg(data.detail ?? 'Không thể tải danh sách nhân sự.');
        return;
      }
      setItems(data.items);
      if (Array.isArray(data.auditLogs)) {
        setAuditLogs(data.auditLogs);
      }
    } catch {
      setErrorMsg('Lỗi kết nối khi tải danh sách nhân sự.');
    } finally {
      setLoading(false);
    }
  }

  async function handleCreateSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canManage || creating) return;
    setCreating(true);
    setErrorMsg(null);
    setNotice(null);
    try {
      const res = await fetch('/api/v1/staff', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          email: createEmail.trim(),
          fullName: createFullName.trim(),
          role: createRole,
          password: createPassword,
          isActive: true,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        item?: StaffAccountItem;
        detail?: string;
      };
      if (!res.ok || !data.item) {
        setErrorMsg(data.detail ?? 'Không thể tạo tài khoản nhân sự.');
        return;
      }
      setCreateOpen(false);
      setCreateEmail('');
      setCreateFullName('');
      setCreatePassword('');
      setNotice(`Đã tạo tài khoản ${data.item.email} (${data.item.role}) và ghi Audit Log.`);
      await refreshAll();
    } finally {
      setCreating(false);
    }
  }

  function openEditModal(staff: StaffAccountItem) {
    setEditTarget(staff);
    setEditRole(staff.role);
    setEditFullName(staff.fullName);
    setEditPassword('');
  }

  async function handleEditSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editTarget || !canManage || savingEdit) return;
    setSavingEdit(true);
    setErrorMsg(null);
    setNotice(null);
    try {
      const payload: Record<string, unknown> = {
        fullName: editFullName.trim(),
        role: editRole,
      };
      if (editPassword.trim()) {
        payload.newPassword = editPassword.trim();
      }
      const res = await fetch(`/api/v1/staff/${editTarget.id}`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = (await res.json().catch(() => ({}))) as {
        item?: StaffAccountItem;
        detail?: string;
      };
      if (!res.ok || !data.item) {
        setErrorMsg(data.detail ?? 'Không thể cập nhật tài khoản nhân sự.');
        return;
      }
      setNotice(`Đã cập nhật tài khoản ${data.item.email} (v${data.item.tokenVersion}).`);
      setEditTarget(null);
      await refreshAll();
    } finally {
      setSavingEdit(false);
    }
  }

  async function executeConfirmAction() {
    if (!confirmState || !canManage || confirmBusy) return;
    setConfirmBusy(true);
    setErrorMsg(null);
    setNotice(null);
    const { type, staff } = confirmState;
    try {
      if (type === 'toggleActive') {
        const res = await fetch(`/api/v1/staff/${staff.id}`, {
          method: 'PATCH',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ isActive: !staff.isActive }),
        });
        const data = (await res.json().catch(() => ({}))) as { detail?: string };
        if (!res.ok) {
          setErrorMsg(data.detail ?? 'Không thể thay đổi trạng thái nhân sự.');
          return;
        }
        setNotice(
          !staff.isActive
            ? `Đã mở khóa tài khoản ${staff.email}.`
            : `Đã khóa tài khoản ${staff.email} và thu hồi toàn bộ phiên hiện tại.`,
        );
      } else {
        const res = await fetch(`/api/v1/staff/${staff.id}/revoke`, {
          method: 'POST',
        });
        const data = (await res.json().catch(() => ({}))) as {
          tokenVersion?: number;
          detail?: string;
        };
        if (!res.ok) {
          setErrorMsg(data.detail ?? 'Không thể thu hồi phiên nhân sự.');
          return;
        }
        setNotice(
          `Đã thu hồi mọi phiên của ${staff.email} (mức phiên mới: v${data.tokenVersion ?? '?'}).`,
        );
      }
      setConfirmState(null);
      await refreshAll();
    } finally {
      setConfirmBusy(false);
    }
  }

  const columns: DataTableColumn<StaffAccountItem>[] = [
    {
      key: 'staff',
      header: 'Nhân sự',
      render: (row) => {
        const isCurrent =
          (currentUser.staffId && currentUser.staffId === row.id) ||
          currentUser.email.trim().toLowerCase() === row.email.trim().toLowerCase();
        return (
          <div className="flex items-center gap-3">
            <InitialsAvatar name={row.fullName} size="sm" />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-semibold text-[#111827]">{row.fullName}</span>
                {isCurrent && <StatusBadge label="Phiên hiện tại" tone="info" />}
              </div>
              <p className="mt-0.5 truncate font-mono text-xs text-[#6B7280]">{row.email}</p>
            </div>
          </div>
        );
      },
    },
    {
      key: 'role',
      header: 'Vai trò chuẩn',
      render: (row) => {
        const meta = STAFF_ROLE_DEFINITIONS[row.role];
        return (
          <div>
            <StatusBadge label={`${meta.label} (${row.role})`} tone={ROLE_TONES[row.role]} dot={true} />
          </div>
        );
      },
    },
    {
      key: 'status',
      header: 'Trạng thái',
      render: (row) => (
        <StatusBadge
          label={row.isActive ? 'Đang hoạt động' : 'Đã khóa'}
          tone={row.isActive ? 'success' : 'danger'}
          dot={true}
        />
      ),
    },
    {
      key: 'sessions',
      header: 'Phiên đăng nhập',
      render: (row) => (
        <div className="text-xs tabular-nums">
          <span className="font-medium text-[#111827]">{row.activeSessionCount} phiên mở</span>
          <p className="mt-0.5 text-[11px] text-[#6B7280]">Mức phiên v{row.tokenVersion}</p>
        </div>
      ),
    },
    {
      key: 'lastLogin',
      header: 'Đăng nhập gần nhất',
      render: (row) => (
        <span className="text-xs text-[#6B7280] tabular-nums">
          {row.lastLoginAt
            ? new Date(row.lastLoginAt).toLocaleString('vi-VN', {
                dateStyle: 'short',
                timeStyle: 'short',
              })
            : 'Chưa đăng nhập'}
        </span>
      ),
    },
    {
      key: 'actions',
      header: 'Thao tác',
      align: 'right',
      render: (row) => {
        if (!canManage) {
          return <span className="text-xs font-medium text-[#6B7280]">Chỉ đọc</span>;
        }
        return (
          <div className="flex flex-wrap justify-end gap-1.5">
            <button
              type="button"
              onClick={() => openEditModal(row)}
              className="inline-flex h-8 items-center gap-1 rounded-lg border border-[#E5E7EB] bg-white px-2.5 text-xs font-medium text-[#374151] hover:bg-[#FAFAFA] hover:text-[#111827] whitespace-nowrap"
            >
              <KeyRound className="h-3.5 w-3.5 text-[#6B7280]" aria-hidden="true" />
              <span>Sửa / Vai trò</span>
            </button>
            <button
              type="button"
              onClick={() => setConfirmState({ type: 'revokeSessions', staff: row })}
              className="inline-flex h-8 items-center gap-1 rounded-lg border border-[#E5E7EB] bg-white px-2.5 text-xs font-medium text-[#374151] hover:bg-[#FAFAFA] hover:text-[#111827] whitespace-nowrap"
            >
              <UserX className="h-3.5 w-3.5 text-[#6B7280]" aria-hidden="true" />
              <span>Thu hồi phiên</span>
            </button>
            <button
              type="button"
              onClick={() => setConfirmState({ type: 'toggleActive', staff: row })}
              className={`inline-flex h-8 items-center gap-1 rounded-lg border px-2.5 text-xs font-medium whitespace-nowrap ${
                row.isActive
                  ? 'border-[#E5E7EB] bg-white text-rose-700 hover:border-rose-200 hover:bg-rose-50/50'
                  : 'border-[#E5E7EB] bg-white text-emerald-700 hover:border-emerald-200 hover:bg-emerald-50/50'
              }`}
            >
              {row.isActive ? <Lock className="h-3.5 w-3.5" aria-hidden="true" /> : <Unlock className="h-3.5 w-3.5" aria-hidden="true" />}
              <span>{row.isActive ? 'Khóa' : 'Mở'}</span>
            </button>
          </div>
        );
      },
    },
  ];

  const activeCount = items.filter((i) => i.isActive).length;
  const openSessionsCount = items.reduce((sum, i) => sum + i.activeSessionCount, 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#E5E7EB] pb-5">
        <div>
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-2xl font-semibold tracking-tight text-[#111827]">
              Nhân sự, Vai trò &amp; Thu hồi Phiên
            </h1>
            <span className="rounded-md border border-[#E5E7EB] bg-[#FAFAFA] px-2.5 py-0.5 text-xs font-medium text-[#6B7280] tabular-nums">
              {items.length} tài khoản
            </span>
          </div>
          <p className="mt-1 text-sm text-[#6B7280]">
            Quản lý tài khoản nhân sự nội bộ, kiểm soát phiên đăng nhập và nhật ký thay đổi quyền.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setAuditOpen(true)}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#E5E7EB] bg-white px-3.5 text-sm font-medium text-[#374151] hover:bg-[#FAFAFA] hover:text-[#111827] whitespace-nowrap"
          >
            <History className="h-4 w-4 text-[#6B7280]" aria-hidden="true" />
            <span className="tabular-nums">Nhật ký ({auditLogs.length})</span>
          </button>
          <button
            type="button"
            disabled={loading}
            onClick={() => void refreshAll()}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#E5E7EB] bg-white px-3.5 text-sm font-medium text-[#374151] hover:bg-[#FAFAFA] hover:text-[#111827] whitespace-nowrap"
          >
            <RefreshCw className={`h-4 w-4 text-[#6B7280] ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
            <span>Tải lại</span>
          </button>
          {canManage && (
            <button
              type="button"
              onClick={() => setCreateOpen(true)}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#da2527] px-4 text-sm font-semibold text-white transition-colors hover:bg-[#b81e20] whitespace-nowrap"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>Thêm nhân sự</span>
            </button>
          )}
        </div>
      </div>

      <MetricStrip
        colsClass="grid-cols-1 sm:grid-cols-3"
        items={[
          { label: 'Tổng tài khoản nhân sự', value: items.length },
          { label: 'Đang hoạt động', value: activeCount, tone: 'success' },
          { label: 'Phiên đăng nhập đang mở', value: openSessionsCount },
        ]}
      />

      {errorMsg && (
        <ErrorBanner
          title="Không thể hoàn tất thao tác nhân sự"
          message={errorMsg}
          onDismiss={() => setErrorMsg(null)}
        />
      )}

      {notice && (
        <div className="flex items-center gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-bold text-emerald-800">
          <ShieldCheck className="h-4 w-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      <FilterBar
        searchValue={query}
        onSearchChange={setQuery}
        searchPlaceholder="Tìm theo email hoặc họ tên nhân sự..."
        filters={[
          {
            key: 'role',
            label: 'Lọc theo vai trò',
            value: roleFilter,
            options: [
              { value: 'all', label: 'Mọi vai trò' },
              ...STAFF_CANONICAL_ROLES.map((r) => ({
                value: r,
                label: `${STAFF_ROLE_DEFINITIONS[r].label} (${r})`,
              })),
            ],
            onChange: (v) => setRoleFilter(v as 'all' | StaffCanonicalRole),
          },
          {
            key: 'status',
            label: 'Lọc theo trạng thái',
            value: statusFilter,
            options: [
              { value: 'all', label: 'Mọi trạng thái' },
              { value: 'active', label: 'Đang hoạt động' },
              { value: 'inactive', label: 'Đã khóa' },
            ],
            onChange: (v) => setStatusFilter(v as 'all' | 'active' | 'inactive'),
          },
        ]}
        onReset={() => {
          setQuery('');
          setRoleFilter('all');
          setStatusFilter('all');
        }}
      />

      <DataTable
        columns={columns}
        rows={filtered}
        rowKey={(row) => row.id}
        loading={loading}
        emptyTitle="Không tìm thấy nhân sự phù hợp"
        emptyDescription="Thử xóa bộ lọc hiện tại hoặc tạo tài khoản nhân sự mới."
        caption="Danh sách nhân sự và phân quyền truy cập"
      />

      {/* Create Staff Modal */}
      {createOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="create-staff-title"
        >
          <form
            onSubmit={(e) => void handleCreateSubmit(e)}
            className="w-full max-w-md space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-xl"
          >
            <h2 id="create-staff-title" className="text-base font-extrabold text-slate-900">
              Thêm tài khoản nhân sự mới
            </h2>

            <label className="block text-xs font-bold text-slate-700">
              Email nhân sự
              <input
                type="email"
                required
                value={createEmail}
                onChange={(e) => setCreateEmail(e.target.value)}
                placeholder="nhanvien@shd.edu.vn"
                className="mt-1.5 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-900 outline-none focus:border-[#da2527]"
              />
            </label>

            <label className="block text-xs font-bold text-slate-700">
              Họ tên
              <input
                type="text"
                required
                minLength={2}
                value={createFullName}
                onChange={(e) => setCreateFullName(e.target.value)}
                placeholder="Nguyễn Văn A"
                className="mt-1.5 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-900 outline-none focus:border-[#da2527]"
              />
            </label>

            <label className="block text-xs font-semibold text-[#374151]">
              Vai trò phân quyền
              <select
                value={createRole}
                onChange={(e) => setCreateRole(e.target.value as StaffCanonicalRole)}
                className="mt-1.5 w-full rounded-lg border border-[#E5E7EB] bg-white px-3 py-2 text-sm font-medium text-[#111827] outline-none focus:border-[#da2527]"
              >
                {STAFF_CANONICAL_ROLES.map((r) => (
                  <option key={r} value={r}>
                    {STAFF_ROLE_DEFINITIONS[r].label} ({r})
                  </option>
                ))}
              </select>
            </label>

            <label className="block text-xs font-bold text-slate-700">
              Mật khẩu khởi tạo (tối thiểu 8 ký tự)
              <input
                type="password"
                required
                minLength={8}
                value={createPassword}
                onChange={(e) => setCreatePassword(e.target.value)}
                placeholder="••••••••"
                className="mt-1.5 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-900 outline-none focus:border-[#da2527]"
              />
            </label>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={creating}
                onClick={() => setCreateOpen(false)}
                className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-bold text-slate-700"
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={creating}
                className="rounded-xl bg-[#da2527] px-4 py-2 text-xs font-bold text-white hover:bg-[#b81e20] disabled:opacity-50"
              >
                {creating ? 'Đang tạo...' : 'Tạo nhân sự'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Edit Staff Modal */}
      {editTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="edit-staff-title"
        >
          <form
            onSubmit={(e) => void handleEditSubmit(e)}
            className="w-full max-w-md space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-xl"
          >
            <div>
              <h2 id="edit-staff-title" className="text-base font-extrabold text-slate-900">
                Cập nhật nhân sự &amp; Vai trò
              </h2>
              <p className="mt-0.5 font-mono text-xs text-slate-500">{editTarget.email}</p>
            </div>

            <label className="block text-xs font-bold text-slate-700">
              Họ tên
              <input
                type="text"
                required
                minLength={2}
                value={editFullName}
                onChange={(e) => setEditFullName(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-900 outline-none focus:border-[#da2527]"
              />
            </label>

            <label className="block text-xs font-bold text-slate-700">
              Vai trò
              <select
                value={editRole}
                onChange={(e) => setEditRole(e.target.value as StaffCanonicalRole)}
                className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-900 outline-none focus:border-[#da2527]"
              >
                {STAFF_CANONICAL_ROLES.map((r) => (
                  <option key={r} value={r}>
                    {STAFF_ROLE_DEFINITIONS[r].label} ({r})
                  </option>
                ))}
              </select>
            </label>

            <label className="block text-xs font-bold text-slate-700">
              Đặt lại mật khẩu mới (bỏ trống nếu giữ nguyên)
              <input
                type="password"
                minLength={8}
                value={editPassword}
                onChange={(e) => setEditPassword(e.target.value)}
                placeholder="Để trống nếu không đổi"
                className="mt-1.5 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-900 outline-none focus:border-[#da2527]"
              />
            </label>

            <p className="text-[11px] text-slate-500">
              Khi đổi vai trò hoặc đặt lại mật khẩu, toàn bộ phiên đang mở của tài khoản này sẽ tự động bị thu hồi.
            </p>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={savingEdit}
                onClick={() => setEditTarget(null)}
                className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-bold text-slate-700"
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={savingEdit}
                className="rounded-xl bg-[#da2527] px-4 py-2 text-xs font-bold text-white hover:bg-[#b81e20] disabled:opacity-50"
              >
                {savingEdit ? 'Đang lưu...' : 'Lưu thay đổi'}
              </button>
            </div>
          </form>
        </div>
      )}

      <ConfirmModal
        open={confirmState !== null}
        title={
          confirmState?.type === 'revokeSessions'
            ? `Thu hồi toàn bộ phiên của ${confirmState.staff.email}?`
            : confirmState?.staff.isActive
              ? `Khóa tài khoản ${confirmState.staff.email}?`
              : `Mở khóa tài khoản ${confirmState?.staff.email ?? ''}?`
        }
        description={
          confirmState?.type === 'revokeSessions'
            ? 'Thao tác này làm mới khóa phiên bảo mật và thu hồi toàn bộ phiên đang hoạt động. Yêu cầu kế tiếp sẽ bị từ chối với HTTP 401.'
            : confirmState?.staff.isActive
              ? 'Tài khoản bị khóa sẽ lập tức bị thu hồi phiên và không thể đăng nhập hay gọi API cho tới khi được mở khóa lại.'
              : 'Nhân sự sẽ có thể đăng nhập lại theo đúng vai trò đã cấp.'
        }
        confirmLabel={
          confirmState?.type === 'revokeSessions'
            ? 'Thu hồi phiên ngay'
            : confirmState?.staff.isActive
              ? 'Khóa tài khoản'
              : 'Mở khóa'
        }
        tone={confirmState?.staff.isActive === false ? 'primary' : 'danger'}
        busy={confirmBusy}
        onConfirm={() => void executeConfirmAction()}
        onCancel={() => setConfirmState(null)}
      />

      <AuditHistoryDrawer
        open={auditOpen}
        title="Nhật ký Quản trị Nhân sự & Xác thực"
        subtitle="Ghi nhận bất biến nhật ký đăng nhập, tạo/sửa vai trò và thu hồi phiên làm việc."
        items={auditLogs.map((log) => ({
          id: log.id,
          action: log.action,
          actorEmail: log.actorEmail,
          actorRole: log.actorRole,
          createdAt: log.createdAt,
          targetType: log.targetType,
          targetId: log.targetId,
          summary: JSON.stringify(log.metadata),
        }))}
        onClose={() => setAuditOpen(false)}
      />
    </div>
  );
}
