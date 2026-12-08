'use client';

import {
  LIFECYCLE_GROUP_LABELS,
  LIFECYCLE_GROUP_VALUES,
  LIFECYCLE_TIER_VALUES,
  type LifecycleGroup,
  type LifecycleTier,
} from '@shd/contracts';
import {
  Activity,
  Ban,
  Eye,
  History,
  Layers,
  RefreshCw,
  Send,
  ShieldAlert,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { hasPermission } from '../lib/permissions';
import type { AdminUser } from '../lib/roles';
import type { AdminAuditRecord } from '../lib/server/audit';
import type {
  AdminLeadItem,
  LeadSignalsDetailResult,
  LeadsListResult,
} from '../lib/server/leads-service';
import {
  AuditHistoryDrawer,
  type AuditHistoryItem,
  ConfirmModal,
  DataTable,
  type DataTableColumn,
  EmptyState,
  ErrorBanner,
  FilterBar,
  LoadingSkeleton,
  StatusBadge,
  type StatusTone,
} from './ui';

const TIER_META: Record<LifecycleTier, { label: string; tone: StatusTone }> = {
  hot: { label: 'HOT', tone: 'danger' },
  warm: { label: 'WARM', tone: 'warning' },
  nurture: { label: 'NURTURE', tone: 'neutral' },
};

const CONSENT_META: Record<AdminLeadItem['marketingConsentStatus'], { label: string; tone: StatusTone }> = {
  granted: { label: 'Consent: Đã cấp', tone: 'success' },
  revoked: { label: 'Consent: Đã thu hồi', tone: 'danger' },
  not_granted: { label: 'Consent: Chưa cấp', tone: 'neutral' },
};

const GUARDIAN_META: Record<AdminLeadItem['guardianStatus'], { label: string; tone: StatusTone }> = {
  approved: { label: 'PH <18: Đã duyệt', tone: 'success' },
  pending: { label: 'PH <18: Chờ duyệt', tone: 'warning' },
  rejected: { label: 'PH <18: Từ chối', tone: 'danger' },
  expired: { label: 'PH <18: Hết hạn', tone: 'danger' },
  not_required: { label: 'Đủ 18 tuổi', tone: 'neutral' },
};

const CRM_META: Record<AdminLeadItem['crmSyncStatus'], { label: string; tone: StatusTone }> = {
  delivered: { label: 'CRM: Đã đồng bộ thật', tone: 'success' },
  queued: { label: 'CRM: Đang xếp hàng (Outbox)', tone: 'info' },
  pending: { label: 'CRM: Chờ đẩy', tone: 'warning' },
  not_configured: { label: 'CRM: Chưa kết nối thật', tone: 'neutral' },
  failed: { label: 'CRM: Đồng bộ lỗi', tone: 'danger' },
};

const AUDIENCE_LABELS: Record<AdminLeadItem['audienceType'], string> = {
  student_under18: 'Học sinh <18t',
  university: 'Sinh viên ĐH',
  worker: 'Người đi làm',
  parent: 'Phụ huynh',
};

function formatDateTime(value: string | null): string {
  if (!value) return '—';
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return '—';
  return parsed.toLocaleString('vi-VN', { dateStyle: 'short', timeStyle: 'short' });
}

export function LeadsClient({
  initialData,
  user,
}: {
  initialData: LeadsListResult;
  user: AdminUser;
}) {
  const [data, setData] = useState<LeadsListResult>(initialData);
  const [page, setPage] = useState(initialData.page);
  const [query, setQuery] = useState('');
  const [tierFilter, setTierFilter] = useState('all');
  const [groupFilter, setGroupFilter] = useState('all');
  const [consentFilter, setConsentFilter] = useState('all');
  const [guardianFilter, setGuardianFilter] = useState('all');
  const [crmFilter, setCrmFilter] = useState('all');
  const [sourceMode, setSourceMode] = useState<'live' | 'demo'>(initialData.sourceMode);

  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);
  const isFirstRender = useRef(true);

  const [auditOpen, setAuditOpen] = useState(false);

  // Signals drawer state (M08.04)
  const [signalsOpen, setSignalsOpen] = useState(false);
  const [signalsLoading, setSignalsLoading] = useState(false);
  const [signalsError, setSignalsError] = useState<string | null>(null);
  const [signalsData, setSignalsData] = useState<LeadSignalsDetailResult | null>(null);

  // Lifecycle modal state (M08.02 / M08.03)
  const [lifecycleTarget, setLifecycleTarget] = useState<AdminLeadItem | null>(null);
  const [nextTier, setNextTier] = useState<LifecycleTier>('warm');
  const [nextGroup, setNextGroup] = useState<LifecycleGroup>('unclassified');
  const [lifecycleReason, setLifecycleReason] = useState('');
  const [savingLifecycle, setSavingLifecycle] = useState(false);

  // Consent revoke modal state (M08.05)
  const [revokeTarget, setRevokeTarget] = useState<AdminLeadItem | null>(null);
  const [revoking, setRevoking] = useState(false);

  const canRevealPhone = hasPermission(user.role, 'leads:reveal_phone');
  const canSyncCrm = hasPermission(user.role, 'leads:sync_crm');
  const canManageLifecycle = hasPermission(user.role, 'leads:manage');
  const canRevokeConsent = hasPermission(user.role, 'leads:revoke_consent');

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
          source: sourceMode,
        });
        if (query.trim()) sp.set('q', query.trim());
        if (tierFilter !== 'all') sp.set('tier', tierFilter);
        if (groupFilter !== 'all') sp.set('lifecycleGroup', groupFilter);
        if (consentFilter !== 'all') sp.set('consentStatus', consentFilter);
        if (guardianFilter !== 'all') sp.set('guardianStatus', guardianFilter);
        if (crmFilter !== 'all') sp.set('crmStatus', crmFilter);

        const res = await fetch(`/api/v1/leads?${sp.toString()}`, {
          cache: 'no-store',
          signal: controller.signal,
        });
        if (!res.ok) {
          const payload = (await res.json().catch(() => null)) as { detail?: string } | null;
          throw new Error(payload?.detail ?? 'Không thể tải danh sách Lead.');
        }
        const next = (await res.json()) as LeadsListResult;
        setData(next);
      } catch (err) {
        if ((err as { name?: string })?.name === 'AbortError') return;
        setErrorMsg(err instanceof Error ? err.message : 'Lỗi kết nối máy chủ.');
      } finally {
        setLoading(false);
      }
    }, query.trim() ? 220 : 0);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [
    page,
    query,
    tierFilter,
    groupFilter,
    consentFilter,
    guardianFilter,
    crmFilter,
    sourceMode,
    data.pageSize,
    reloadNonce,
  ]);

  function resetFilters() {
    setQuery('');
    setTierFilter('all');
    setGroupFilter('all');
    setConsentFilter('all');
    setGuardianFilter('all');
    setCrmFilter('all');
    setPage(1);
  }

  async function handleRevealPhone(lead: AdminLeadItem) {
    setBusyId(`reveal-${lead.id}`);
    setErrorMsg(null);
    setNotice(null);
    try {
      const res = await fetch(`/api/v1/leads/${lead.id}/reveal-phone`, { method: 'POST' });
      const payload = (await res.json().catch(() => null)) as {
        detail?: string;
        phonePlain?: string;
        auditLog?: AdminAuditRecord;
      } | null;
      if (!res.ok || !payload?.phonePlain) {
        setErrorMsg(payload?.detail ?? 'Không thể mở khóa SĐT.');
        return;
      }
      setData((prev) => ({
        ...prev,
        items: prev.items.map((item) =>
          item.id === lead.id ? { ...item, phonePlain: payload.phonePlain ?? null } : item,
        ),
        auditLogs: payload.auditLog ? [payload.auditLog, ...prev.auditLogs] : prev.auditLogs,
      }));
      setNotice(`Đã mở khóa SĐT hồ sơ ${lead.studentCode} & ghi Audit Log.`);
    } finally {
      setBusyId(null);
    }
  }

  async function handleSyncCrm(lead: AdminLeadItem) {
    setBusyId(`sync-${lead.id}`);
    setErrorMsg(null);
    setNotice(null);
    try {
      const res = await fetch(`/api/v1/leads/${lead.id}/sync-crm`, { method: 'POST' });
      const payload = (await res.json().catch(() => null)) as {
        detail?: string;
        crmSyncStatus?: AdminLeadItem['crmSyncStatus'];
        auditLog?: AdminAuditRecord;
      } | null;
      if (!res.ok) {
        setErrorMsg(payload?.detail ?? 'Yêu cầu đồng bộ CRM bị chặn theo chính sách.');
        return;
      }
      setData((prev) => ({
        ...prev,
        items: prev.items.map((item) =>
          item.id === lead.id && payload?.crmSyncStatus
            ? { ...item, crmSyncStatus: payload.crmSyncStatus }
            : item,
        ),
        auditLogs: payload?.auditLog ? [payload.auditLog, ...prev.auditLogs] : prev.auditLogs,
      }));
      setNotice(payload?.detail ?? 'Đã kiểm tra điều kiện và ghi nhận hàng đợi CRM.');
    } finally {
      setBusyId(null);
    }
  }

  async function openSignalsDrawer(lead: AdminLeadItem) {
    if (lead.source === 'demo') {
      setErrorMsg('Hồ sơ Demo mẫu không có bảng lead_signals thật trên PostgreSQL.');
      return;
    }
    setSignalsOpen(true);
    setSignalsLoading(true);
    setSignalsError(null);
    setSignalsData(null);
    try {
      const res = await fetch(`/api/v1/leads/${lead.id}/signals`, { cache: 'no-store' });
      const payload = (await res.json().catch(() => null)) as
        | (LeadSignalsDetailResult & { detail?: string })
        | null;
      if (!res.ok || !payload) {
        throw new Error(payload?.detail ?? 'Không thể tải tín hiệu học thuật.');
      }
      setSignalsData(payload);
    } catch (err) {
      setSignalsError(err instanceof Error ? err.message : 'Lỗi tải tín hiệu học thuật.');
    } finally {
      setSignalsLoading(false);
    }
  }

  async function handleSaveLifecycle(event: React.FormEvent) {
    event.preventDefault();
    if (!lifecycleTarget) return;
    setSavingLifecycle(true);
    setErrorMsg(null);
    setNotice(null);
    try {
      const res = await fetch(`/api/v1/leads/${lifecycleTarget.id}/lifecycle`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          lifecycleTier: nextTier,
          lifecycleGroup: nextGroup,
          reason: lifecycleReason,
        }),
      });
      const payload = (await res.json().catch(() => null)) as {
        detail?: string;
        lifecycleTier?: LifecycleTier;
        lifecycleGroup?: LifecycleGroup;
        tierUpdatedAt?: string;
        auditLog?: AdminAuditRecord;
      } | null;
      if (!res.ok || !payload?.lifecycleTier || !payload?.lifecycleGroup) {
        setErrorMsg(payload?.detail ?? 'Không thể cập nhật phân tầng Lead.');
        return;
      }
      setData((prev) => ({
        ...prev,
        items: prev.items.map((item) =>
          item.id === lifecycleTarget.id
            ? {
                ...item,
                lifecycleTier: payload.lifecycleTier!,
                leadTier: payload.lifecycleTier!,
                lifecycleGroup: payload.lifecycleGroup!,
                lifecycleGroupLabel: LIFECYCLE_GROUP_LABELS[payload.lifecycleGroup!],
                tierUpdatedAt: payload.tierUpdatedAt ?? new Date().toISOString(),
              }
            : item,
        ),
        auditLogs: payload.auditLog ? [payload.auditLog, ...prev.auditLogs] : prev.auditLogs,
      }));
      setNotice(`Đã cập nhật vòng đời [${LIFECYCLE_GROUP_LABELS[payload.lifecycleGroup]}] & tier ${payload.lifecycleTier.toUpperCase()}.`);
      setLifecycleTarget(null);
      setLifecycleReason('');
    } finally {
      setSavingLifecycle(false);
    }
  }

  async function handleConfirmRevokeConsent(reason?: string) {
    if (!revokeTarget) return;
    setRevoking(true);
    setErrorMsg(null);
    setNotice(null);
    try {
      const res = await fetch(`/api/v1/leads/${revokeTarget.id}/consent/revoke`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ reason: reason ?? 'Thu hồi consent tiếp thị theo yêu cầu' }),
      });
      const payload = (await res.json().catch(() => null)) as {
        detail?: string;
        marketingOptOutAt?: string;
        auditLog?: AdminAuditRecord;
      } | null;
      if (!res.ok) {
        setErrorMsg(payload?.detail ?? 'Không thể thu hồi Consent tiếp thị.');
        return;
      }
      setData((prev) => ({
        ...prev,
        items: prev.items.map((item) =>
          item.id === revokeTarget.id
            ? {
                ...item,
                marketingConsentStatus: 'revoked',
                marketingOptOutAt: payload?.marketingOptOutAt ?? new Date().toISOString(),
                crmEligible: false,
                crmBlockReason: 'consent_missing_or_revoked',
              }
            : item,
        ),
        auditLogs: payload?.auditLog ? [payload.auditLog, ...prev.auditLogs] : prev.auditLogs,
      }));
      setNotice(`Đã thu hồi Consent tiếp thị của ${revokeTarget.studentCode} & chặn chuyển tiếp CRM.`);
      setRevokeTarget(null);
    } finally {
      setRevoking(false);
    }
  }

  const columns: DataTableColumn<AdminLeadItem>[] = [
    {
      key: 'lead',
      header: 'Học viên & Đối tượng',
      render: (lead) => (
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="font-mono text-xs font-extrabold text-[#da2527]">
              {lead.studentCode}
            </span>
            <span className="font-bold text-slate-900">{lead.fullName}</span>
            {lead.source === 'demo' && <StatusBadge label="DEMO MẪU" tone="warning" />}
          </div>
          <p className="text-xs text-slate-500">{lead.email ?? 'Chưa khai báo email'}</p>
          <p className="text-[11px] font-semibold text-slate-600">
            {AUDIENCE_LABELS[lead.audienceType]}
            {lead.expectedGraduationYear ? ` · Tốt nghiệp ${lead.expectedGraduationYear}` : ''}
            {lead.hasRelativesInGermany === true ? ' · Có thân nhân Đức' : ''}
          </p>
        </div>
      ),
    },
    {
      key: 'lifecycle',
      header: 'Vòng đời & Phân tầng',
      render: (lead) => {
        const tierMeta = TIER_META[lead.lifecycleTier];
        return (
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-1.5">
              <StatusBadge label={tierMeta.label} tone={tierMeta.tone} dot={true} />
              <StatusBadge
                label={lead.lifecycleGroupLabel}
                tone={lead.lifecycleGroup === 'unclassified' ? 'neutral' : 'info'}
              />
            </div>
            <p className="text-xs text-slate-500">
              {lead.targetProgram} · {lead.examSlug}
              {lead.examVersionNumber ? ` (v${lead.examVersionNumber})` : ''} · L:{lead.lesenScore ?? '—'}/H:{lead.hoerenScore ?? '—'}
            </p>
          </div>
        );
      },
    },
    {
      key: 'pii',
      header: 'SĐT (Che ẩn mặc định)',
      render: (lead) =>
        lead.phonePlain ? (
          <span className="inline-flex rounded-lg bg-emerald-50 px-2.5 py-1 font-mono text-xs font-bold text-emerald-800">
            {lead.phonePlain}
          </span>
        ) : (
          <div className="flex flex-col items-start gap-1.5">
            <span className="font-mono text-xs font-bold text-slate-700">{lead.phoneMasked}</span>
            {canRevealPhone && (
              <button
                type="button"
                disabled={busyId === `reveal-${lead.id}`}
                onClick={() => void handleRevealPhone(lead)}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-bold text-slate-700 hover:border-[#da2527] hover:text-[#da2527]"
              >
                <Eye className="h-3 w-3" aria-hidden="true" />
                <span>Mở khóa SĐT</span>
              </button>
            )}
          </div>
        ),
    },
    {
      key: 'compliance',
      header: 'Consent & Phụ huynh <18',
      render: (lead) => {
        const consentMeta = CONSENT_META[lead.marketingConsentStatus];
        const guardianMeta = GUARDIAN_META[lead.guardianStatus];
        const crmMeta = CRM_META[lead.crmSyncStatus];
        return (
          <div className="flex flex-col items-start gap-1">
            <StatusBadge label={consentMeta.label} tone={consentMeta.tone} />
            {lead.educationConsentStatus === 'granted' && lead.marketingConsentStatus !== 'granted' && (
              <StatusBadge label="Đã cấp shd_education (chỉ học tập)" tone="neutral" />
            )}
            <StatusBadge label={guardianMeta.label} tone={guardianMeta.tone} />
            {!lead.crmEligible && lead.source === 'live' && (
              <StatusBadge label="Chưa đủ ĐK chuyển CRM" tone="danger" />
            )}
            <StatusBadge label={crmMeta.label} tone={crmMeta.tone} />
          </div>
        );
      },
    },
    {
      key: 'actions',
      header: 'Thao tác M08',
      align: 'right',
      render: (lead) => (
        <div className="flex flex-wrap justify-end gap-1.5">
          {lead.source === 'live' && (
            <button
              type="button"
              onClick={() => void openSignalsDrawer(lead)}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-bold text-slate-700 hover:border-sky-200 hover:bg-sky-50 hover:text-sky-700"
            >
              <Activity className="h-3 w-3" aria-hidden="true" />
              <span>Tín hiệu</span>
            </button>
          )}

          {canManageLifecycle && lead.source === 'live' && (
            <button
              type="button"
              onClick={() => {
                setLifecycleTarget(lead);
                setNextTier(lead.lifecycleTier);
                setNextGroup(lead.lifecycleGroup);
                setLifecycleReason('');
              }}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-bold text-slate-700 hover:border-amber-200 hover:bg-amber-50 hover:text-amber-800"
            >
              <Layers className="h-3 w-3" aria-hidden="true" />
              <span>Phân tầng</span>
            </button>
          )}

          {canRevokeConsent && lead.source === 'live' && lead.marketingConsentStatus !== 'revoked' && (
            <button
              type="button"
              onClick={() => setRevokeTarget(lead)}
              className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-[11px] font-bold text-[#da2527] hover:bg-rose-100"
            >
              <Ban className="h-3 w-3" aria-hidden="true" />
              <span>Thu hồi Consent</span>
            </button>
          )}

          {canSyncCrm && lead.source === 'live' && (
            <button
              type="button"
              disabled={busyId === `sync-${lead.id}`}
              onClick={() => void handleSyncCrm(lead)}
              className="inline-flex items-center gap-1 rounded-lg bg-[#da2527] px-2.5 py-1.5 text-[11px] font-bold text-white hover:bg-rose-700 disabled:opacity-60"
            >
              <Send className="h-3 w-3" aria-hidden="true" />
              <span>{busyId === `sync-${lead.id}` ? 'Đang kiểm...' : 'Đẩy CRM'}</span>
            </button>
          )}
        </div>
      ),
    },
  ];

  const auditItems: AuditHistoryItem[] = data.auditLogs.map((log) => ({
    id: log.id,
    action: log.action,
    actorEmail: log.actorEmail,
    actorRole: log.actorRole,
    createdAt: log.createdAt,
    targetType: log.targetType,
    targetId: log.targetId,
    summary: JSON.stringify(log.metadata),
  }));

  return (
    <div className="space-y-5">
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge label='M08 · Lead Lifecycle "Không Bỏ Sót"' tone="danger" dot={true} />
              <StatusBadge
                label={
                  sourceMode === 'demo'
                    ? 'Nguồn Demo tách biệt (admin_demo_leads)'
                    : 'Dữ liệu thật PostgreSQL (0 demo trộn)'
                }
                tone={sourceMode === 'demo' ? 'warning' : 'success'}
              />
            </div>
            <h1 className="text-xl font-black tracking-tight text-slate-900">
              Phễu Lead, 5 Nhóm Vòng Đời, Tín Hiệu &amp; Consent
            </h1>
            <p className="text-xs text-slate-600">
              Phân trang trực tiếp trên PostgreSQL, giới hạn mở khóa tối đa 10 SĐT / 5 phút, kiểm tra chặn
              Consent &amp; Phụ huynh &lt;18 trước mọi thao tác chuyển tiếp CRM.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {data.demoAvailable && (
              <button
                type="button"
                onClick={() => {
                  setSourceMode((m) => (m === 'live' ? 'demo' : 'live'));
                  setPage(1);
                }}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-100"
              >
                <ShieldAlert className="h-3.5 w-3.5 text-amber-600" aria-hidden="true" />
                <span>{sourceMode === 'demo' ? 'Quay về Lead thật' : 'Xem dữ liệu Demo tách riêng'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setAuditOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700 hover:border-rose-200 hover:bg-rose-50 hover:text-[#da2527]"
            >
              <History className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Audit Log ({auditItems.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setReloadNonce((n) => n + 1)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
              <span>Làm mới</span>
            </button>
          </div>
        </div>
      </section>

      {errorMsg && <ErrorBanner message={errorMsg} onRetry={() => setReloadNonce((n) => n + 1)} />}
      {notice && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-bold text-emerald-800">
          {notice}
        </div>
      )}

      <FilterBar
        searchValue={query}
        onSearchChange={(val) => {
          setQuery(val);
          setPage(1);
        }}
        searchPlaceholder="Tìm tên, email, mã HV-... hoặc slug đề..."
        filters={[
          {
            key: 'tier',
            label: 'Phân tầng',
            value: tierFilter,
            onChange: (v) => {
              setTierFilter(v);
              setPage(1);
            },
            options: [
              { value: 'all', label: 'Tất cả phân tầng' },
              { value: 'hot', label: 'Hot (Khẩn cấp)' },
              { value: 'warm', label: 'Warm (Tiềm năng)' },
              { value: 'nurture', label: 'Nurture (Ươm mầm)' },
            ],
          },
          {
            key: 'lifecycleGroup',
            label: 'Nhóm vòng đời',
            value: groupFilter,
            onChange: (v) => {
              setGroupFilter(v);
              setPage(1);
            },
            options: [
              { value: 'all', label: 'Tất cả 5 nhóm vòng đời' },
              ...LIFECYCLE_GROUP_VALUES.map((code) => ({
                value: code,
                label: LIFECYCLE_GROUP_LABELS[code],
              })),
            ],
          },
          {
            key: 'consentStatus',
            label: 'Consent tiếp thị',
            value: consentFilter,
            onChange: (v) => {
              setConsentFilter(v);
              setPage(1);
            },
            options: [
              { value: 'all', label: 'Tất cả Consent' },
              { value: 'granted', label: 'Đã cấp (granted)' },
              { value: 'revoked', label: 'Đã thu hồi (revoked)' },
              { value: 'not_granted', label: 'Chưa cấp' },
            ],
          },
          {
            key: 'guardianStatus',
            label: 'Phụ huynh <18',
            value: guardianFilter,
            onChange: (v) => {
              setGuardianFilter(v);
              setPage(1);
            },
            options: [
              { value: 'all', label: 'Mọi trạng thái <18' },
              { value: 'approved', label: 'Phụ huynh đã duyệt' },
              { value: 'pending', label: 'Chờ phụ huynh duyệt' },
              { value: 'rejected', label: 'Từ chối / Hết hạn' },
              { value: 'not_required', label: 'Đủ 18 tuổi' },
            ],
          },
          {
            key: 'crmStatus',
            label: 'Trạng thái CRM',
            value: crmFilter,
            onChange: (v) => {
              setCrmFilter(v);
              setPage(1);
            },
            options: [
              { value: 'all', label: 'Tất cả trạng thái CRM' },
              { value: 'not_configured', label: 'Chưa kết nối CRM thật' },
              { value: 'pending', label: 'Chờ đẩy CRM' },
              { value: 'queued', label: 'Đang xếp hàng (Outbox)' },
              { value: 'delivered', label: 'Đã đồng bộ thật' },
              { value: 'failed', label: 'Đồng bộ lỗi' },
              { value: 'blocked', label: 'Bị chặn Consent/PH' },
            ],
          },
        ]}
        onReset={resetFilters}
      />

      <DataTable
        columns={columns}
        rows={data.items}
        rowKey={(row) => row.id}
        loading={loading}
        error={null}
        emptyTitle="Không có hồ sơ Lead phù hợp"
        emptyDescription="Thử thay đổi bộ lọc vòng đời, phân tầng hoặc từ khóa tìm kiếm."
        pagination={{
          page: data.page,
          pageSize: data.pageSize,
          total: data.total,
          onPageChange: (nextPage) => setPage(nextPage),
        }}
        caption="Danh sách Lead phân trang từ PostgreSQL"
      />

      {lifecycleTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4" role="dialog" aria-modal="true">
          <div className="fixed inset-0 bg-slate-900/40" onClick={() => setLifecycleTarget(null)} />
          <form
            onSubmit={(e) => void handleSaveLifecycle(e)}
            className="relative z-10 w-full max-w-md space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-extrabold text-slate-900">
                Điều chỉnh Phân tầng &amp; Vòng đời ({lifecycleTarget.studentCode})
              </h2>
              <button type="button" onClick={() => setLifecycleTarget(null)} className="text-slate-400">
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
            <label className="block space-y-1 text-xs font-bold text-slate-700">
              <span>Phân tầng ưu tiên</span>
              <select
                value={nextTier}
                onChange={(e) => setNextTier(e.target.value as LifecycleTier)}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              >
                {LIFECYCLE_TIER_VALUES.map((t) => (
                  <option key={t} value={t}>
                    {t.toUpperCase()}
                  </option>
                ))}
              </select>
            </label>
            <label className="block space-y-1 text-xs font-bold text-slate-700">
              <span>Nhóm vòng đời</span>
              <select
                value={nextGroup}
                onChange={(e) => setNextGroup(e.target.value as LifecycleGroup)}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              >
                {LIFECYCLE_GROUP_VALUES.map((g) => (
                  <option key={g} value={g}>
                    {LIFECYCLE_GROUP_LABELS[g]}
                  </option>
                ))}
              </select>
            </label>
            <label className="block space-y-1 text-xs font-bold text-slate-700">
              <span>Lý do điều chỉnh (ghi vào lead_signals &amp; audit log)</span>
              <textarea
                required
                rows={3}
                value={lifecycleReason}
                onChange={(e) => setLifecycleReason(e.target.value)}
                placeholder="VD: Đã đặt lịch Test 1-1 qua Zalo..."
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </label>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setLifecycleTarget(null)}
                className="rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-bold text-slate-600"
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={savingLifecycle}
                className="rounded-xl bg-[#da2527] px-4 py-2 text-xs font-bold text-white"
              >
                {savingLifecycle ? 'Đang lưu...' : 'Lưu thay đổi'}
              </button>
            </div>
          </form>
        </div>
      )}

      <ConfirmModal
        open={Boolean(revokeTarget)}
        title="Thu hồi Consent tiếp thị (Luật 91/2025/QH15)"
        description={
          revokeTarget
            ? `Ghi bản ghi revoked cho hồ sơ ${revokeTarget.studentCode} và chặn ngay mọi chuyển tiếp sang CRM.`
            : ''
        }
        confirmLabel="Xác nhận thu hồi Consent"
        tone="danger"
        requireReason={true}
        reasonPlaceholder="Nhập lý do thu hồi (VD: Học viên yêu cầu ngừng liên hệ tiếp thị)..."
        busy={revoking}
        onConfirm={(reason) => void handleConfirmRevokeConsent(reason)}
        onCancel={() => setRevokeTarget(null)}
      />

      {signalsOpen && (
        <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true">
          <div className="fixed inset-0 bg-slate-900/40" onClick={() => setSignalsOpen(false)} />
          <aside className="relative z-10 flex h-full w-full max-w-xl flex-col border-l border-slate-200 bg-white shadow-2xl">
            <div className="flex items-start justify-between border-b border-slate-200 px-5 py-4">
              <div>
                <h2 className="text-sm font-extrabold text-slate-900">
                  M08.04 · Tín hiệu Học thuật (lead_signals)
                </h2>
                <p className="text-xs text-slate-500">
                  Tổng hợp điểm theo phiên bản đề thi &amp; lỗi sai tiêu biểu (không xuất answer_keys).
                </p>
              </div>
              <button type="button" onClick={() => setSignalsOpen(false)} aria-label="Đóng">
                <X className="h-4 w-4 text-slate-500" aria-hidden="true" />
              </button>
            </div>

            <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4 text-xs">
              {signalsLoading ? (
                <LoadingSkeleton lines={6} />
              ) : signalsError ? (
                <ErrorBanner message={signalsError} />
              ) : !signalsData ? (
                <EmptyState title="Chưa có dữ liệu tín hiệu" />
              ) : (
                <>
                  <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono font-extrabold text-[#da2527]">
                        {signalsData.studentCode}
                      </span>
                      <span className="font-bold text-slate-900">{signalsData.displayName}</span>
                      <StatusBadge
                        label={signalsData.lifecycleTier.toUpperCase()}
                        tone={TIER_META[signalsData.lifecycleTier].tone}
                      />
                    </div>
                    <p className="mt-1 text-slate-600">{signalsData.lifecycleGroupLabel}</p>
                  </div>

                  <div>
                    <h3 className="mb-2 font-extrabold uppercase tracking-wider text-slate-500">
                      Tín hiệu ghi nhận ({signalsData.signals.length})
                    </h3>
                    {signalsData.signals.length === 0 ? (
                      <p className="text-slate-500">Chưa có dòng lead_signals bổ sung.</p>
                    ) : (
                      <ul className="space-y-2">
                        {signalsData.signals.map((sig) => (
                          <li key={sig.id} className="rounded-xl border border-slate-200 p-3">
                            <div className="flex items-center justify-between gap-2">
                              <StatusBadge label={sig.signalType} tone="info" />
                              <span className="text-slate-400">{formatDateTime(sig.capturedAt)}</span>
                            </div>
                            <p className="mt-1 font-mono text-[11px] text-slate-600">
                              Trọng số: {sig.signalWeight} · {JSON.stringify(sig.metadata)}
                            </p>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>

                  {signalsData.latestExam && (
                    <div className="space-y-2">
                      <h3 className="font-extrabold uppercase tracking-wider text-slate-500">
                        Kết quả đề gắn kèm (v{signalsData.latestExam.versionNumber})
                      </h3>
                      <div className="rounded-xl border border-slate-200 p-3">
                        <p className="font-bold text-slate-900">{signalsData.latestExam.examTitle}</p>
                        <p className="mt-1 text-slate-600">
                          Tổng điểm:{' '}
                          <strong>
                            {signalsData.latestExam.totalScore ?? '—'}/
                            {signalsData.latestExam.maxPossibleScore ?? '—'}
                          </strong>{' '}
                          ({signalsData.latestExam.percentage ?? '—'}% ·{' '}
                          {signalsData.latestExam.examOutcomeLabel})
                        </p>
                        <p className="mt-0.5 text-[11px] text-slate-500">
                          {signalsData.latestExam.officialCefrStatus}
                          {signalsData.latestExam.weakSkills.length > 0
                            ? ` · Kỹ năng yếu: ${signalsData.latestExam.weakSkills.join(', ')}`
                            : ''}
                        </p>
                        {signalsData.latestExam.sectionScores.length > 0 && (
                          <div className="mt-2 grid gap-2 sm:grid-cols-2">
                            {signalsData.latestExam.sectionScores.map((sec, idx) => (
                              <div key={idx} className="rounded-lg bg-slate-50 px-2.5 py-1.5">
                                <strong>
                                  {sec.skillCode} · {sec.sectionTitle}:
                                </strong>{' '}
                                {sec.score}/{sec.maxScore} ({sec.cefrCode})
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>
          </aside>
        </div>
      )}

      <AuditHistoryDrawer
        open={auditOpen}
        title="Nhật ký Kiểm toán Lead & PII"
        items={auditItems}
        onClose={() => setAuditOpen(false)}
      />
    </div>
  );
}
