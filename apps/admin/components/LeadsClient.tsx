'use client';

import {
  CheckCircle2,
  Clock3,
  Eye,
  RefreshCw,
  Search,
  Send,
  ShieldCheck,
} from 'lucide-react';
import { useState } from 'react';
import { hasPermission } from '../lib/permissions';
import { getRoleCapabilities, type AdminUser } from '../lib/roles';
import type { AdminAuditRecord } from '../lib/server/audit';
import type { AdminLeadItem } from '../lib/server/leads-service';

const TIER_BADGES: Record<AdminLeadItem['leadTier'], string> = {
  hot: 'bg-rose-50 text-[#da2527] ring-1 ring-rose-200',
  warm: 'bg-amber-50 text-amber-700 ring-1 ring-amber-200',
  nurture: 'bg-slate-100 text-slate-600 ring-1 ring-slate-200',
};

const AUDIENCE_LABELS: Record<AdminLeadItem['audienceType'], string> = {
  student_under18: 'Học sinh <18t',
  university: 'Sinh viên',
  worker: 'Người đi làm',
  parent: 'Phụ huynh',
};

const PROGRAM_OPTIONS = [
  'all',
  'Du học nghề Đức',
  'Chương trình §18b',
  'Lớp Cấp tốc',
  'Chứng chỉ B1/B2',
];

export function LeadsClient({
  initialItems,
  initialAuditLogs,
  user,
}: {
  initialItems: AdminLeadItem[];
  initialAuditLogs: AdminAuditRecord[];
  user: AdminUser;
}) {
  const [items, setItems] = useState<AdminLeadItem[]>(initialItems);
  const [auditLogs, setAuditLogs] = useState<AdminAuditRecord[]>(initialAuditLogs);
  const [activeTab, setActiveTab] = useState<'leads' | 'audit'>('leads');
  const [query, setQuery] = useState('');
  const [program, setProgram] = useState('all');
  const [crmStatus, setCrmStatus] = useState('all');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const canViewDirect = getRoleCapabilities(user.role).canViewFullPhoneDirectly;
  const canRevealPhone = hasPermission(user.role, 'leads:reveal_phone');
  const canSyncCrm = hasPermission(user.role, 'leads:sync_crm');

  const filtered = items.filter((lead) => {
    if (program !== 'all' && lead.targetProgram !== program) return false;
    if (crmStatus !== 'all' && lead.crmSyncStatus !== crmStatus) return false;
    if (query.trim()) {
      const needle = query.trim().toLowerCase();
      return (
        lead.fullName.toLowerCase().includes(needle) ||
        (lead.email ?? '').toLowerCase().includes(needle) ||
        lead.examSlug.toLowerCase().includes(needle)
      );
    }
    return true;
  });

  async function refreshAll() {
    setBusyId('refresh');
    try {
      const res = await fetch('/api/v1/leads', { cache: 'no-store' });
      if (res.ok) {
        const data = (await res.json()) as {
          items: AdminLeadItem[];
          auditLogs: AdminAuditRecord[];
        };
        setItems(data.items);
        setAuditLogs(data.auditLogs);
      }
    } finally {
      setBusyId(null);
    }
  }

  async function revealPhone(id: string) {
    setBusyId(`reveal-${id}`);
    setNotice(null);
    try {
      const res = await fetch(`/api/v1/leads/${id}/reveal-phone`, { method: 'POST' });
      if (!res.ok) return;
      const payload = (await res.json()) as {
        phonePlain: string;
        auditLog: AdminAuditRecord;
      };
      setItems((prev) =>
        prev.map((item) => (item.id === id ? { ...item, phonePlain: payload.phonePlain } : item)),
      );
      setAuditLogs((prev) => [payload.auditLog, ...prev]);
      setNotice(`Đã mở khóa SĐT & ghi Audit Log [${payload.auditLog.action}]`);
    } finally {
      setBusyId(null);
    }
  }

  async function syncCrm(id: string) {
    setBusyId(`sync-${id}`);
    setNotice(null);
    try {
      const res = await fetch(`/api/v1/leads/${id}/sync-crm`, { method: 'POST' });
      if (!res.ok) return;
      const payload = (await res.json()) as {
        crmSyncStatus: 'synced';
        crmSyncedAt: string;
        auditLog: AdminAuditRecord;
      };
      setItems((prev) =>
        prev.map((item) =>
          item.id === id
            ? {
                ...item,
                crmSyncStatus: payload.crmSyncStatus,
                crmSyncedAt: payload.crmSyncedAt,
              }
            : item,
        ),
      );
      setAuditLogs((prev) => [payload.auditLog, ...prev]);
      setNotice('Đã đồng bộ hồ sơ sang One Center CRM và ghi nhận Audit Log.');
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-[#da2527]">
            Quản trị Lead &amp; One Center CRM
          </p>
          <h1 className="mt-1 text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">
            Khách hàng &amp; Nhật ký Audit PII
          </h1>
          <p className="mt-1 text-xs text-slate-500">
            {canViewDirect
              ? 'Vai trò Quản trị viên được xem trực tiếp SĐT và toàn bộ Nhật ký kiểm toán.'
              : 'Vai trò Tư vấn viên mặc định thấy SĐT che ẩn (090****123); mọi lượt bấm "Mở khóa SĐT" đều được ghi vết vào admin_audit_logs.'}
          </p>
        </div>

        <button
          type="button"
          onClick={() => void refreshAll()}
          disabled={busyId === 'refresh'}
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${busyId === 'refresh' ? 'animate-spin' : ''}`} />
          <span>Làm mới từ Neon DB</span>
        </button>
      </div>

      {notice && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-bold text-emerald-800">
          {notice}
        </div>
      )}

      {/* Top Navigation Tabs: Leads vs Audit Log */}
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 pb-3" role="tablist" aria-label="Chế độ xem Lead và Audit Log">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'leads'}
          onClick={() => setActiveTab('leads')}
          className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-extrabold transition-colors ${
            activeTab === 'leads'
              ? 'bg-[#da2527] text-white shadow-xs'
              : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
          }`}
        >
          <span>Danh sách hồ sơ ({items.length})</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'audit'}
          onClick={() => setActiveTab('audit')}
          className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-extrabold transition-colors ${
            activeTab === 'audit'
              ? 'bg-[#da2527] text-white shadow-xs'
              : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
          }`}
        >
          <ShieldCheck className="h-3.5 w-3.5" />
          <span>Nhật ký kiểm toán Audit Log</span>
          <span
            className={`rounded-full px-2 py-0.5 font-mono text-[11px] font-black ${
              activeTab === 'audit' ? 'bg-white/20 text-white' : 'bg-rose-50 text-[#da2527]'
            }`}
          >
            {auditLogs.length}
          </span>
        </button>
      </div>

      {activeTab === 'leads' ? (
        <>
          {/* Search & Filters */}
      <section className="grid grid-cols-1 gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs md:grid-cols-12">
        <div className="relative md:col-span-5">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Tìm theo tên học viên, email hoặc mã đề..."
            className="h-10 w-full rounded-xl border border-slate-200 pl-9 pr-3 text-sm outline-none focus:border-[#da2527]"
          />
        </div>

        <div className="md:col-span-4">
          <select
            aria-label="Lọc theo chương trình mục tiêu"
            value={program}
            onChange={(e) => setProgram(e.target.value)}
            className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm font-medium outline-none focus:border-[#da2527]"
          >
            {PROGRAM_OPTIONS.map((opt) => (
              <option key={opt} value={opt}>
                {opt === 'all' ? 'Tất cả mục tiêu chương trình' : opt}
              </option>
            ))}
          </select>
        </div>

        <div className="md:col-span-3">
          <select
            aria-label="Lọc trạng thái CRM"
            value={crmStatus}
            onChange={(e) => setCrmStatus(e.target.value)}
            className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm font-medium outline-none focus:border-[#da2527]"
          >
            <option value="all">Mọi trạng thái CRM</option>
            <option value="pending">Chờ đồng bộ CRM</option>
            <option value="synced">Đã đẩy One Center</option>
          </select>
        </div>
      </section>

      {/* Leads Table */}
      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3.5 text-xs font-bold text-slate-500">
          <span>
            Đang hiển thị <strong className="text-slate-900">{filtered.length}</strong> / {items.length} hồ sơ
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[960px] text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                <th className="px-4 py-3">Học viên &amp; Đối tượng</th>
                <th className="px-4 py-3">Số điện thoại (PII)</th>
                <th className="px-4 py-3">Mục tiêu &amp; Đề thi</th>
                <th className="px-4 py-3">Điểm L / H</th>
                <th className="px-4 py-3">Mức độ</th>
                <th className="px-4 py-3">One Center CRM</th>
                <th className="px-4 py-3 text-right">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((lead) => (
                <tr key={lead.id} className="hover:bg-slate-50/70">
                  <td className="px-4 py-3.5 align-top">
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-slate-900">{lead.fullName}</span>
                      {lead.source === 'live' && (
                        <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-bold text-emerald-800">
                          LIVE
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-500">{lead.email ?? 'Chưa khai báo email'}</p>
                    <div className="mt-1.5 flex flex-wrap gap-1.5">
                      <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-700">
                        {AUDIENCE_LABELS[lead.audienceType]}
                      </span>
                      {lead.audienceType === 'student_under18' && (
                        <span
                          className={`rounded-md px-2 py-0.5 text-[11px] font-bold ${
                            lead.guardianStatus === 'approved'
                              ? 'bg-emerald-50 text-emerald-700'
                              : 'bg-amber-50 text-amber-700'
                          }`}
                        >
                          {lead.guardianStatus === 'approved'
                            ? 'Phụ huynh đã duyệt'
                            : 'Chờ phụ huynh duyệt'}
                        </span>
                      )}
                    </div>
                  </td>

                  <td className="px-4 py-3.5 align-top">
                    {lead.phonePlain ? (
                      <span className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-50 px-2.5 py-1 font-mono text-xs font-bold text-emerald-800">
                        {lead.phonePlain}
                      </span>
                    ) : (
                      <div className="flex flex-col items-start gap-1.5">
                        <span className="font-mono text-xs font-bold text-slate-600">
                          {lead.phoneMasked}
                        </span>
                        {canRevealPhone && (
                          <button
                            type="button"
                            disabled={busyId === `reveal-${lead.id}`}
                            onClick={() => void revealPhone(lead.id)}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-bold text-slate-700 hover:border-[#da2527] hover:text-[#da2527]"
                          >
                            <Eye className="h-3 w-3" />
                            <span>Mở khóa SĐT</span>
                          </button>
                        )}
                      </div>
                    )}
                  </td>

                  <td className="px-4 py-3.5 align-top">
                    <p className="text-xs font-bold text-slate-900">{lead.targetProgram}</p>
                    <p className="mt-0.5 text-xs text-slate-500">{lead.examSlug}</p>
                  </td>

                  <td className="px-4 py-3.5 align-top font-mono text-xs font-bold text-slate-700">
                    L: {lead.lesenScore ?? '—'} · H: {lead.hoerenScore ?? '—'}
                  </td>

                  <td className="px-4 py-3.5 align-top">
                    <span
                      className={`inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-extrabold uppercase ${TIER_BADGES[lead.leadTier]}`}
                    >
                      {lead.leadTier}
                    </span>
                  </td>

                  <td className="px-4 py-3.5 align-top">
                    {lead.crmSyncStatus === 'synced' ? (
                      <div>
                        <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-700">
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          <span>Đã đồng bộ</span>
                        </span>
                        {lead.crmSyncedAt && (
                          <p className="mt-0.5 text-[11px] text-slate-400">
                            {new Date(lead.crmSyncedAt).toLocaleString('vi-VN')}
                          </p>
                        )}
                      </div>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-xs font-bold text-amber-700">
                        <Clock3 className="h-3.5 w-3.5" />
                        <span>Chờ đẩy CRM</span>
                      </span>
                    )}
                  </td>

                  <td className="px-4 py-3.5 text-right align-top">
                    {canSyncCrm ? (
                      <button
                        type="button"
                        disabled={lead.crmSyncStatus === 'synced' || busyId === `sync-${lead.id}`}
                        onClick={() => void syncCrm(lead.id)}
                        className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold transition-colors ${
                          lead.crmSyncStatus === 'synced'
                            ? 'cursor-default bg-slate-100 text-slate-400'
                            : 'bg-[#da2527] text-white hover:bg-[#b81e20]'
                        }`}
                      >
                        <Send className="h-3 w-3" />
                        <span>
                          {lead.crmSyncStatus === 'synced'
                            ? 'Đã đẩy'
                            : busyId === `sync-${lead.id}`
                              ? 'Đang đẩy...'
                              : 'Đẩy One Center CRM'}
                        </span>
                      </button>
                    ) : (
                      <span className="text-xs font-semibold text-slate-400">Chỉ đọc</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
        </>
      ) : (
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
        <div className="mb-4 flex items-center gap-2">
          <ShieldCheck className="h-5 w-5 text-[#da2527]" />
          <div>
            <h2 className="text-lg font-extrabold text-slate-900">
              Nhật ký kiểm toán (<code className="text-sm">admin_audit_logs</code>)
            </h2>
            <p className="text-xs text-slate-500">
              Ghi vết tức thì các thao tác mở khóa SĐT PII, đẩy Lead sang CRM và đổi cấu hình hệ thống.
            </p>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[700px] text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 font-bold uppercase tracking-wider text-slate-400">
                <th className="py-2.5 pr-4">Thời gian</th>
                <th className="py-2.5 pr-4">Người thực hiện</th>
                <th className="py-2.5 pr-4">Hành động</th>
                <th className="py-2.5 pr-4">Đối tượng</th>
                <th className="py-2.5">Chi tiết</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {auditLogs.map((log) => (
                <tr key={log.id} className="hover:bg-slate-50">
                  <td className="py-2.5 pr-4 whitespace-nowrap text-slate-500">
                    {new Date(log.createdAt).toLocaleString('vi-VN')}
                  </td>
                  <td className="py-2.5 pr-4">
                    <span className="font-bold text-slate-800">{log.actorEmail}</span>{' '}
                    <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-500">
                      {log.actorRole}
                    </span>
                  </td>
                  <td className="py-2.5 pr-4">
                    <span className="rounded-full bg-rose-50 px-2 py-0.5 font-mono text-[11px] font-bold text-[#da2527]">
                      {log.action}
                    </span>
                  </td>
                  <td className="py-2.5 pr-4 font-mono text-slate-600">
                    {log.targetType}:{log.targetId.slice(0, 12)}
                  </td>
                  <td className="py-2.5 font-mono text-slate-500">
                    {JSON.stringify(log.metadata)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
      )}
    </div>
  );
}
